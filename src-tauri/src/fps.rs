//! Terminal-toggled FPS overlay flag. `bpp fps on|off|toggle` writes a small
//! file under the XDG config dir and exits; the running app watches it.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use bpp_store::write_atomically;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

const FLAG_NAME: &str = "fps";

pub fn flag_path() -> PathBuf {
    config_dir().join(FLAG_NAME)
}

fn config_dir() -> PathBuf {
    if let Some(xdg) = std::env::var_os("XDG_CONFIG_HOME") {
        if !xdg.is_empty() {
            return PathBuf::from(xdg).join("projentic");
        }
    }
    let home = std::env::var_os("HOME").unwrap_or_else(|| ".".into());
    PathBuf::from(home).join(".config").join("projentic")
}

pub fn enabled() -> bool {
    read_enabled(&flag_path())
}

fn read_enabled(path: &Path) -> bool {
    fs::read_to_string(path)
        .map(|text| text.trim().eq_ignore_ascii_case("on"))
        .unwrap_or(false)
}

/// Handle `bpp fps on|off|toggle`. Prints the new state and returns without
/// starting Tauri.
pub fn run_cli(mode: Option<&str>) -> Result<(), String> {
    let next = match mode {
        Some("on") => true,
        Some("off") => false,
        Some("toggle") => !enabled(),
        _ => {
            return Err("usage: bpp fps on|off|toggle".into());
        }
    };
    write_flag(next)?;
    println!("{}", if next { "on" } else { "off" });
    Ok(())
}

fn write_flag(on: bool) -> Result<(), String> {
    let path = flag_path();
    let state = if on { "on\n" } else { "off\n" };
    write_atomically(&path, state.as_bytes()).map_err(|error| error.to_string())
}

pub fn start_watch(app: &AppHandle) {
    let path = flag_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let handle = app.clone();
    thread::spawn(move || {
        if watch_with_notify(&handle, &path).is_err() {
            poll_flag(&handle, &path);
        }
    });
}

fn watch_with_notify(handle: &AppHandle, path: &Path) -> io::Result<()> {
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let (sender, receiver) = mpsc::channel::<Result<Event, notify::Error>>();
    let mut watcher = RecommendedWatcher::new(sender, notify::Config::default())
        .map_err(|error| io::Error::new(io::ErrorKind::Other, error))?;
    watcher
        .watch(parent, RecursiveMode::NonRecursive)
        .map_err(|error| io::Error::new(io::ErrorKind::Other, error))?;
    let _watcher = watcher;
    loop {
        match receiver.recv() {
            Ok(Ok(event)) => {
                if !event_hits_flag(&event, path) {
                    continue;
                }
                thread::sleep(Duration::from_millis(40));
                while receiver.try_recv().is_ok() {}
                let _ = handle.emit("fps-overlay", read_enabled(path));
            }
            Ok(Err(_)) => continue,
            Err(_) => break,
        }
    }
    Ok(())
}

fn event_hits_flag(event: &Event, path: &Path) -> bool {
    let Some(name) = path.file_name() else {
        return false;
    };
    event.paths.iter().any(|event_path| {
        event_path == path
            || event_path.file_name().is_some_and(|n| n == name)
            || event_path
                .file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("fps.tmp-"))
    })
}

fn poll_flag(handle: &AppHandle, path: &Path) {
    let mut last = None;
    loop {
        let on = read_enabled(path);
        if last != Some(on) {
            last = Some(on);
            let _ = handle.emit("fps-overlay", on);
        }
        thread::sleep(Duration::from_millis(250));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    static LOCK: Mutex<()> = Mutex::new(());

    fn with_temp_config(body: impl FnOnce()) {
        let _guard = LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        let dir = std::env::temp_dir().join(format!(
            "projentic-fps-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        std::env::set_var("XDG_CONFIG_HOME", &dir);
        body();
        std::env::remove_var("XDG_CONFIG_HOME");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cli_on_off_toggle_round_trip() {
        with_temp_config(|| {
            assert!(!enabled());
            run_cli(Some("on")).unwrap();
            assert!(enabled());
            run_cli(Some("off")).unwrap();
            assert!(!enabled());
            run_cli(Some("toggle")).unwrap();
            assert!(enabled());
            run_cli(Some("toggle")).unwrap();
            assert!(!enabled());
        });
    }

    #[test]
    fn cli_rejects_unknown_mode() {
        let err = run_cli(Some("maybe")).unwrap_err();
        assert!(err.contains("usage"));
    }
}
