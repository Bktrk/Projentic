//! Thin Tauri shell. File IO, parsing, and the watcher live in the workspace
//! crates. The webview only renders and sends edits back.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use bpp_markdown::{parse_outline, serialize_outline};
use bpp_model::Outline;
use bpp_store::{write_atomically, OutlineWatch, SettledOutline, WatchConfig};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

struct Session {
    watch: Option<OutlineWatch>,
    emit_thread: Option<JoinHandle<()>>,
    path: Option<String>,
}

pub struct AppState {
    session: Mutex<Session>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            session: Mutex::new(Session {
                watch: None,
                emit_thread: None,
                path: None,
            }),
        }
    }
}

impl AppState {
    fn install_watch(&self, app: &AppHandle, path: &str) -> Result<(), String> {
        let (watch, receiver) = OutlineWatch::start(PathBuf::from(path), WatchConfig::default())
            .map_err(|error| error.to_string())?;
        let handle = app.clone();
        let event_path = path.to_string();
        let emit_thread = thread::spawn(move || emit_settled(handle, receiver, event_path));

        let mut session = self
            .session
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        let previous_watch = session.watch.take();
        let previous_thread = session.emit_thread.take();
        session.watch = Some(watch);
        session.emit_thread = Some(emit_thread);
        session.path = Some(path.to_string());
        drop(session);

        drop(previous_watch);
        if let Some(join) = previous_thread {
            let _ = join.join();
        }
        Ok(())
    }
}

fn emit_settled(handle: AppHandle, receiver: Receiver<SettledOutline>, path: String) {
    loop {
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(settled) => {
                let _ = handle.emit(
                    "project-settled",
                    SettledPayload {
                        path: path.clone(),
                        outline: settled.outline,
                    },
                );
            }
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExampleFile {
    file_name: String,
    path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceSnapshot {
    examples: Vec<ExampleFile>,
    suggested_path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenedOutline {
    path: String,
    outline: Outline,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SettledPayload {
    path: String,
    outline: Outline,
}

#[tauri::command]
fn workspace_snapshot() -> WorkspaceSnapshot {
    let Some(directory) = examples_directory() else {
        return WorkspaceSnapshot {
            examples: Vec::new(),
            suggested_path: None,
        };
    };
    let mut examples = Vec::new();
    if let Ok(entries) = fs::read_dir(&directory) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|ext| ext.to_str()) != Some("md") {
                continue;
            }
            let Some(file_name) = path.file_name().and_then(|name| name.to_str()) else {
                continue;
            };
            examples.push(ExampleFile {
                file_name: file_name.to_string(),
                path: path.display().to_string(),
            });
        }
    }
    examples.sort_by(|left, right| left.file_name.cmp(&right.file_name));
    let suggested_path = examples
        .iter()
        .find(|example| example.file_name == "engine-direction.md")
        .or(examples.first())
        .map(|example| example.path.clone());
    WorkspaceSnapshot {
        examples,
        suggested_path,
    }
}

#[tauri::command]
fn open_outline(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<OpenedOutline, String> {
    let source =
        fs::read_to_string(&path).map_err(|error| format!("could not read {path}: {error}"))?;
    let outline = parse_outline(&source).map_err(|error| error.to_string())?;
    state.install_watch(&app, &path)?;
    Ok(OpenedOutline { path, outline })
}

#[tauri::command]
fn save_outline(state: State<'_, AppState>, path: String, outline: Outline) -> Result<(), String> {
    let text = serialize_outline(&outline);
    let session = state
        .session
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    if session.path.as_deref() == Some(path.as_str()) {
        if let Some(watch) = session.watch.as_ref() {
            return watch.save(&text).map_err(|error| error.to_string());
        }
    }
    write_atomically(Path::new(&path), text.as_bytes()).map_err(|error| error.to_string())
}

fn examples_directory() -> Option<PathBuf> {
    if let Ok(from_env) = std::env::var("BPP_EXAMPLES") {
        let path = PathBuf::from(from_env);
        if path.is_dir() {
            return Some(path);
        }
    }
    let mut starts = Vec::new();
    if let Ok(current) = std::env::current_dir() {
        starts.push(current);
    }
    if let Ok(executable) = std::env::current_exe() {
        if let Some(parent) = executable.parent() {
            starts.push(parent.to_path_buf());
        }
    }
    for start in starts {
        let mut directory = start;
        for _ in 0..8 {
            let candidate = directory.join("examples");
            if candidate.join("engine-direction.md").is_file()
                || candidate.join("bpproj.md").is_file()
            {
                return Some(candidate);
            }
            if !directory.pop() {
                break;
            }
        }
    }
    None
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            workspace_snapshot,
            open_outline,
            save_outline
        ])
        .run(tauri::generate_context!())
        .expect("BPP failed to start");
}
