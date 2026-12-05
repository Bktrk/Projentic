use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::thread;
use std::time::{Duration, Instant};

use bpp_markdown::parse_outline;
use bpp_store::{write_atomically, OutlineWatch, WatchConfig};

static DIRECTORY_COUNTER: AtomicU64 = AtomicU64::new(1);

struct TemporaryDirectory {
    path: PathBuf,
}

impl TemporaryDirectory {
    fn new() -> Self {
        let ticket = DIRECTORY_COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "bpp-store-{}-{}-{ticket}",
            std::process::id(),
            Instant::now().elapsed().as_nanos()
        ));
        fs::create_dir_all(&path).unwrap();
        Self { path }
    }

    fn join(&self, name: &str) -> PathBuf {
        self.path.join(name)
    }
}

impl Drop for TemporaryDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

fn fast_config() -> WatchConfig {
    WatchConfig {
        debounce: Duration::from_millis(180),
        stability: Duration::from_millis(60),
    }
}

fn outline_named(name: &str, detail: &str) -> String {
    format!(
        "# {name}\n\n_Format: bpmanager-outline v2_\n\n## Build `g_main`\n\n### {detail} `active` `t_one`\n\n{detail} body.\n\nDepends: t_two\n\n### Second step `active` `t_two`\n\nDone when the first step exists.\n"
    )
}

#[test]
fn atomic_write_replaces_the_file_and_leaves_no_temporary() {
    let directory = TemporaryDirectory::new();
    let path = directory.join("project.md");
    let first = outline_named("One", "First");
    let second = outline_named("Two", "Second");
    write_atomically(&path, first.as_bytes()).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), first);

    write_atomically(&path, second.as_bytes()).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), second);

    let leftovers: Vec<_> = fs::read_dir(&directory.path)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .filter(|name| name.contains(".tmp-"))
        .collect();
    assert!(leftovers.is_empty(), "{leftovers:?}");
}

#[test]
fn readers_see_only_complete_documents_during_atomic_replace() {
    let directory = TemporaryDirectory::new();
    let path = directory.join("project.md");
    let old_body = "A".repeat(256 * 1024);
    let new_body = "B".repeat(256 * 1024);
    write_atomically(&path, old_body.as_bytes()).unwrap();

    let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let stop_reader = std::sync::Arc::clone(&stop);
    let read_path = path.clone();
    let old_for_reader = old_body.clone();
    let new_for_reader = new_body.clone();
    let reader = thread::spawn(move || {
        let mut saw_new = false;
        while !stop_reader.load(Ordering::Relaxed) {
            match fs::read(&read_path) {
                Ok(bytes) => {
                    let intact =
                        bytes == old_for_reader.as_bytes() || bytes == new_for_reader.as_bytes();
                    assert!(intact, "torn read, length {}", bytes.len());
                    if bytes == new_for_reader.as_bytes() {
                        saw_new = true;
                    }
                }
                Err(_) => {}
            }
        }
        saw_new
    });

    for _ in 0..40 {
        write_atomically(&path, new_body.as_bytes()).unwrap();
        write_atomically(&path, old_body.as_bytes()).unwrap();
    }
    write_atomically(&path, new_body.as_bytes()).unwrap();
    thread::sleep(Duration::from_millis(30));
    stop.store(true, Ordering::Relaxed);
    assert!(
        reader.join().unwrap(),
        "reader never observed the new document"
    );
    assert_eq!(fs::read(&path).unwrap(), new_body.as_bytes());
}

#[test]
fn chunked_external_write_emits_one_settled_outline() {
    let directory = TemporaryDirectory::new();
    let path = directory.join("project.md");
    let initial = outline_named("Stub", "Stub step");
    fs::write(&path, &initial).unwrap();

    let (watch, receiver) = OutlineWatch::start(&path, fast_config()).unwrap();
    // Let the watcher thread reach its receive loop before the chunks land.
    thread::sleep(Duration::from_millis(40));

    let final_text = outline_named("Chunked", "Paint the mesh after the file settles");
    let mut file = OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(&path)
        .unwrap();
    let bytes = final_text.as_bytes();
    let mut start = 0;
    let piece = bytes.len() / 8;
    for index in 0..8 {
        let mut end = if index == 7 {
            bytes.len()
        } else {
            start + piece
        };
        while end < bytes.len() && !final_text.is_char_boundary(end) {
            end += 1;
        }
        file.write_all(&bytes[start..end]).unwrap();
        file.sync_all().unwrap();
        start = end;
        thread::sleep(Duration::from_millis(25));
    }
    drop(file);

    let settled = receiver
        .recv_timeout(Duration::from_secs(3))
        .expect("one settled event");
    assert_eq!(settled.source, final_text);
    assert_eq!(settled.outline.project_name, "Chunked");
    assert!(settled
        .outline
        .task("t_one")
        .unwrap()
        .name
        .contains("settles"));
    match receiver.recv_timeout(Duration::from_millis(500)) {
        Err(RecvTimeoutError::Timeout) => {}
        Ok(extra) => panic!("extra settle: {}", extra.source),
        Err(error) => panic!("watcher closed: {error}"),
    }
    drop(watch);
}

#[test]
fn own_save_does_not_reload_and_a_later_external_write_does() {
    let directory = TemporaryDirectory::new();
    let path = directory.join("project.md");
    let original = outline_named("Original", "Keep");
    fs::write(&path, &original).unwrap();
    let (watch, receiver) = OutlineWatch::start(&path, fast_config()).unwrap();
    thread::sleep(Duration::from_millis(40));

    let saved = outline_named("Saved by the app", "Editor save");
    watch.save(&saved).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), saved);
    match receiver.recv_timeout(Duration::from_millis(700)) {
        Err(RecvTimeoutError::Timeout) => {}
        Ok(event) => panic!("own save echoed: {}", event.outline.project_name),
        Err(error) => panic!("watcher closed: {error}"),
    }

    let external = outline_named("External agent", "Grok edit");
    // A single non-atomic write of a finished document, the way a tool might
    // publish a completed edit. It must still settle exactly once.
    fs::write(&path, &external).unwrap();
    let settled = receiver
        .recv_timeout(Duration::from_secs(3))
        .expect("external edit");
    assert_eq!(settled.source, external);
    assert_eq!(settled.outline.project_name, "External agent");
    assert!(parse_outline(&settled.source).is_ok());
    match receiver.recv_timeout(Duration::from_millis(500)) {
        Err(RecvTimeoutError::Timeout) => {}
        Ok(extra) => panic!("second external settle: {}", extra.source),
        Err(error) => panic!("watcher closed: {error}"),
    }
    drop(watch);
}

#[test]
fn unparsable_bytes_do_not_settle_until_the_outline_is_whole() {
    let directory = TemporaryDirectory::new();
    let path = directory.join("project.md");
    fs::write(&path, outline_named("Start", "Start")).unwrap();
    let (_watch, receiver) = OutlineWatch::start(&path, fast_config()).unwrap();
    thread::sleep(Duration::from_millis(40));

    fs::write(&path, b"this is not an outline yet").unwrap();
    match receiver.recv_timeout(Duration::from_millis(700)) {
        Err(RecvTimeoutError::Timeout) => {}
        Ok(event) => panic!("garbage settled: {}", event.source),
        Err(error) => panic!("watcher closed: {error}"),
    }

    let repaired = outline_named("Repaired", "Whole again");
    fs::write(&path, &repaired).unwrap();
    let settled = receiver
        .recv_timeout(Duration::from_secs(3))
        .expect("repaired outline");
    assert_eq!(settled.source, repaired);
}
