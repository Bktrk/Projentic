use std::collections::HashMap;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use projentic_markdown::parse_outline;
use projentic_model::{is_extras_file_name, parse_extras, Outline, OutlineExtras};

use crate::atomic::{parent_directory, write_atomically};

/// How long the watcher waits before it trusts a quiet file.
#[derive(Debug, Clone, Copy)]
pub struct WatchConfig {
    /// Quiet period after the last relevant filesystem event.
    pub debounce: Duration,
    /// Second read must match the first for this long before the file counts
    /// as settled. A writer that is still appending fails this check.
    pub stability: Duration,
}

impl Default for WatchConfig {
    fn default() -> Self {
        Self {
            debounce: Duration::from_millis(400),
            stability: Duration::from_millis(150),
        }
    }
}

/// A parseable outline whose bytes stopped changing.
#[derive(Debug, Clone, PartialEq)]
pub struct SettledOutline {
    pub path: PathBuf,
    pub outline: Outline,
    pub source: String,
}

/// A parseable sidecar (`*.projentic.json`, or the older `*.bpp.json`) whose bytes stopped changing.
#[derive(Debug, Clone, PartialEq)]
pub struct SettledExtras {
    pub path: PathBuf,
    pub extras: OutlineExtras,
    pub source: String,
}

/// Remembers hashes the app itself is about to write, so those settles do not
/// reload the editor. Keyed by a process-local fingerprint of the exact bytes.
struct OwnWriteGate {
    pending: Mutex<HashMap<u64, usize>>,
}

impl OwnWriteGate {
    fn new() -> Self {
        Self {
            pending: Mutex::new(HashMap::new()),
        }
    }

    fn expect(&self, bytes: &[u8]) {
        let mut pending = self
            .pending
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        *pending.entry(fingerprint(bytes)).or_insert(0) += 1;
    }

    fn cancel(&self, bytes: &[u8]) {
        let mut pending = self
            .pending
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        let hash = fingerprint(bytes);
        if let Some(count) = pending.get_mut(&hash) {
            *count = count.saturating_sub(1);
            if *count == 0 {
                pending.remove(&hash);
            }
        }
    }

    fn consume_if_expected(&self, bytes: &[u8]) -> bool {
        let mut pending = self
            .pending
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        let hash = fingerprint(bytes);
        match pending.get_mut(&hash) {
            Some(count) if *count > 0 => {
                *count -= 1;
                if *count == 0 {
                    pending.remove(&hash);
                }
                true
            }
            _ => false,
        }
    }
}

/// Watches one outline file. Dropping the handle stops the thread.
pub struct OutlineWatch {
    path: PathBuf,
    gate: Arc<OwnWriteGate>,
    stop: Arc<AtomicBool>,
    join: Option<JoinHandle<()>>,
    _watcher: RecommendedWatcher,
}

impl OutlineWatch {
    pub fn start(
        path: impl Into<PathBuf>,
        config: WatchConfig,
    ) -> io::Result<(Self, Receiver<SettledOutline>)> {
        Self::start_with(path, config, |path, source| {
            let outline = parse_outline(&source).ok()?;
            Some(SettledOutline {
                path,
                outline,
                source,
            })
        })
    }

    /// Watch a sidecar. Emits only after the JSON parses as [`OutlineExtras`].
    pub fn start_extras(
        path: impl Into<PathBuf>,
        config: WatchConfig,
    ) -> io::Result<(Self, Receiver<SettledExtras>)> {
        Self::start_with(path, config, |path, source| {
            let extras = parse_extras(&source).ok()?;
            Some(SettledExtras {
                path,
                extras,
                source,
            })
        })
    }

    fn start_with<T: Send + 'static>(
        path: impl Into<PathBuf>,
        config: WatchConfig,
        accept: impl Fn(PathBuf, String) -> Option<T> + Send + 'static,
    ) -> io::Result<(Self, Receiver<T>)> {
        let path = path.into();
        let parent = parent_directory(&path);
        if !parent.exists() {
            return Err(io::Error::new(
                ErrorKind::NotFound,
                format!("watch directory does not exist: {}", parent.display()),
            ));
        }

        let (notify_sender, notify_receiver) = mpsc::channel::<Result<Event, notify::Error>>();
        let mut watcher = RecommendedWatcher::new(notify_sender, notify::Config::default())
            .map_err(notify_to_io)?;
        watcher
            .watch(&parent, RecursiveMode::NonRecursive)
            .map_err(notify_to_io)?;

        let (settled_sender, settled_receiver) = mpsc::channel();
        let gate = Arc::new(OwnWriteGate::new());
        let gate_for_thread = Arc::clone(&gate);
        let stop = Arc::new(AtomicBool::new(false));
        let stop_for_thread = Arc::clone(&stop);
        let watched_path = path.clone();

        let join = thread::spawn(move || {
            watch_loop(
                watched_path,
                config,
                notify_receiver,
                settled_sender,
                gate_for_thread,
                stop_for_thread,
                accept,
            );
        });

        Ok((
            Self {
                path,
                gate,
                stop,
                join: Some(join),
                _watcher: watcher,
            },
            settled_receiver,
        ))
    }

    /// Record the bytes, then publish them atomically. The matching settle is
    /// consumed and not forwarded to the receiver.
    pub fn save(&self, text: &str) -> io::Result<()> {
        let bytes = text.as_bytes();
        self.gate.expect(bytes);
        if let Err(error) = write_atomically(&self.path, bytes) {
            self.gate.cancel(bytes);
            return Err(error);
        }
        Ok(())
    }

    pub fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for OutlineWatch {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}

fn watch_loop<T: Send>(
    path: PathBuf,
    config: WatchConfig,
    notify_receiver: Receiver<Result<Event, notify::Error>>,
    settled_sender: mpsc::Sender<T>,
    gate: Arc<OwnWriteGate>,
    stop: Arc<AtomicBool>,
    accept: impl Fn(PathBuf, String) -> Option<T>,
) {
    let initial = fs::read(&path).unwrap_or_default();
    let mut last_fingerprint = fingerprint(&initial);
    let mut deadline: Option<Instant> = None;

    while !stop.load(Ordering::Relaxed) {
        let timeout = match deadline {
            Some(when) => when.saturating_duration_since(Instant::now()),
            None => Duration::from_millis(200),
        };
        match notify_receiver.recv_timeout(timeout) {
            Ok(Ok(event)) => {
                if event_is_relevant(&event, &path) {
                    deadline = Some(Instant::now() + config.debounce);
                }
            }
            Ok(Err(_)) => {}
            Err(RecvTimeoutError::Timeout) => {
                if stop.load(Ordering::Relaxed) {
                    break;
                }
                let Some(when) = deadline else {
                    continue;
                };
                if Instant::now() < when {
                    continue;
                }
                deadline = None;
                match try_settle(&path, config.stability, &stop) {
                    SettleRead::Stopped => break,
                    SettleRead::Unstable => {
                        deadline = Some(Instant::now() + config.debounce);
                    }
                    SettleRead::Stable(bytes) => {
                        if gate.consume_if_expected(&bytes) {
                            last_fingerprint = fingerprint(&bytes);
                            continue;
                        }
                        let hash = fingerprint(&bytes);
                        if hash == last_fingerprint {
                            continue;
                        }
                        let Ok(source) = String::from_utf8(bytes) else {
                            continue;
                        };
                        let Some(settled) = accept(path.clone(), source) else {
                            continue;
                        };
                        last_fingerprint = hash;
                        if settled_sender.send(settled).is_err() {
                            break;
                        }
                    }
                }
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

enum SettleRead {
    Stable(Vec<u8>),
    Unstable,
    Stopped,
}

fn try_settle(path: &Path, stability: Duration, stop: &AtomicBool) -> SettleRead {
    let Ok(first) = fs::read(path) else {
        return SettleRead::Unstable;
    };
    if !interruptible_sleep(stability, stop) {
        return SettleRead::Stopped;
    }
    let Ok(second) = fs::read(path) else {
        return SettleRead::Unstable;
    };
    if first == second {
        SettleRead::Stable(second)
    } else {
        SettleRead::Unstable
    }
}

fn interruptible_sleep(duration: Duration, stop: &AtomicBool) -> bool {
    let step = Duration::from_millis(20);
    let mut slept = Duration::ZERO;
    while slept < duration {
        if stop.load(Ordering::Relaxed) {
            return false;
        }
        let slice = step.min(duration - slept);
        thread::sleep(slice);
        slept += slice;
    }
    !stop.load(Ordering::Relaxed)
}

fn event_is_relevant(event: &Event, target: &Path) -> bool {
    if !is_content_event(event.kind) {
        return false;
    }
    let Some(target_name) = target.file_name().and_then(|name| name.to_str()) else {
        return false;
    };
    let temporary_prefix = format!("{target_name}.tmp");
    event.paths.iter().any(|event_path| {
        if event_path == target {
            return true;
        }
        event_path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name == target_name || name.starts_with(&temporary_prefix))
    })
}

fn is_content_event(kind: EventKind) -> bool {
    !matches!(
        kind,
        EventKind::Access(_) | EventKind::Modify(notify::event::ModifyKind::Metadata(_))
    )
}

fn fingerprint(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn notify_to_io(error: notify::Error) -> io::Error {
    io::Error::other(error)
}

/// Watches the workspace tree, plus any extra parent directories that hold a
/// bound outline. Emits a path only after the file settles and parses.
/// Bytes passed to [`DirectoryWatch::expect`] are the app's own saves.
pub struct DirectoryWatch {
    gate: Arc<OwnWriteGate>,
    stop: Arc<AtomicBool>,
    join: Option<JoinHandle<()>>,
    watcher: Mutex<RecommendedWatcher>,
}

impl DirectoryWatch {
    pub fn start(
        directory: impl Into<PathBuf>,
        config: WatchConfig,
    ) -> io::Result<(Self, Receiver<PathBuf>)> {
        let directory = directory.into();
        fs::create_dir_all(&directory)?;
        let (notify_sender, notify_receiver) = mpsc::channel::<Result<Event, notify::Error>>();
        let mut watcher = RecommendedWatcher::new(notify_sender, notify::Config::default())
            .map_err(notify_to_io)?;
        watcher
            .watch(&directory, RecursiveMode::Recursive)
            .map_err(notify_to_io)?;

        let (settled_sender, settled_receiver) = mpsc::channel();
        let gate = Arc::new(OwnWriteGate::new());
        let gate_for_thread = Arc::clone(&gate);
        let stop = Arc::new(AtomicBool::new(false));
        let stop_for_thread = Arc::clone(&stop);
        let join = thread::spawn(move || {
            directory_loop(
                directory,
                config,
                notify_receiver,
                settled_sender,
                gate_for_thread,
                stop_for_thread,
            );
        });
        Ok((
            Self {
                gate,
                stop,
                join: Some(join),
                watcher: Mutex::new(watcher),
            },
            settled_receiver,
        ))
    }

    pub fn expect(&self, bytes: &[u8]) {
        self.gate.expect(bytes);
    }

    pub fn cancel(&self, bytes: &[u8]) {
        self.gate.cancel(bytes);
    }

    /// Watch the parent of a bound outline that lives outside the workspace tree.
    pub fn watch_path(&self, path: &Path) {
        let parent = parent_directory(path);
        let Ok(mut watcher) = self.watcher.lock() else {
            return;
        };
        let _ = watcher.watch(&parent, RecursiveMode::NonRecursive);
    }
}

impl Drop for DirectoryWatch {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}

fn directory_loop(
    directory: PathBuf,
    config: WatchConfig,
    notify_receiver: Receiver<Result<Event, notify::Error>>,
    settled_sender: mpsc::Sender<PathBuf>,
    gate: Arc<OwnWriteGate>,
    stop: Arc<AtomicBool>,
) {
    let mut last_fingerprint: HashMap<PathBuf, u64> = HashMap::new();
    seed_fingerprints(&directory, &mut last_fingerprint);
    let mut deadlines: HashMap<PathBuf, Instant> = HashMap::new();

    while !stop.load(Ordering::Relaxed) {
        let timeout = deadlines
            .values()
            .map(|when| when.saturating_duration_since(Instant::now()))
            .min()
            .unwrap_or(Duration::from_millis(200));
        match notify_receiver.recv_timeout(timeout) {
            Ok(Ok(event)) => {
                if !is_content_event(event.kind) {
                    continue;
                }
                for path in event.paths {
                    if let Some(target) = settle_target(&path) {
                        deadlines.insert(target, Instant::now() + config.debounce);
                    }
                }
            }
            Ok(Err(_)) => {}
            Err(RecvTimeoutError::Timeout) => {
                if stop.load(Ordering::Relaxed) {
                    break;
                }
                let now = Instant::now();
                let due: Vec<PathBuf> = deadlines
                    .iter()
                    .filter(|(_, when)| **when <= now)
                    .map(|(path, _)| path.clone())
                    .collect();
                for path in due {
                    deadlines.remove(&path);
                    match try_settle(&path, config.stability, &stop) {
                        SettleRead::Stopped => return,
                        SettleRead::Unstable => {
                            deadlines.insert(path, Instant::now() + config.debounce);
                        }
                        SettleRead::Stable(bytes) => {
                            if gate.consume_if_expected(&bytes) {
                                last_fingerprint.insert(path, fingerprint(&bytes));
                                continue;
                            }
                            let hash = fingerprint(&bytes);
                            if last_fingerprint.get(&path) == Some(&hash) {
                                continue;
                            }
                            if !acceptable(&path, &bytes) {
                                continue;
                            }
                            last_fingerprint.insert(path.clone(), hash);
                            if settled_sender.send(path).is_err() {
                                return;
                            }
                        }
                    }
                }
            }
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn seed_fingerprints(directory: &Path, fingerprints: &mut HashMap<PathBuf, u64>) {
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            seed_fingerprints(&path, fingerprints);
            continue;
        }
        if !is_workspace_file(&path) {
            continue;
        }
        if let Ok(bytes) = fs::read(&path) {
            fingerprints.insert(path, fingerprint(&bytes));
        }
    }
}

fn settle_target(path: &Path) -> Option<PathBuf> {
    let name = path.file_name()?.to_str()?;
    if let Some(index) = name.find(".tmp") {
        let real = &name[..index];
        if is_workspace_name(real) {
            return Some(path.with_file_name(real));
        }
        return None;
    }
    if is_workspace_name(name) {
        Some(path.to_path_buf())
    } else {
        None
    }
}

fn is_workspace_file(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(is_workspace_name)
}

fn is_workspace_name(name: &str) -> bool {
    name == "projentic-workspace.json"
        || name == "bpp-workspace.json"
        || name.ends_with(".md")
        || is_extras_file_name(name)
}

fn acceptable(path: &Path, bytes: &[u8]) -> bool {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return false;
    };
    let Ok(text) = std::str::from_utf8(bytes) else {
        return false;
    };
    if is_extras_file_name(name) {
        return parse_extras(text).is_ok();
    }
    if name == "projentic-workspace.json" || name == "bpp-workspace.json" {
        return !text.trim().is_empty();
    }
    if name.ends_with(".md") {
        return parse_outline(text).is_ok();
    }
    false
}
