//! Thin Tauri shell. File IO, parsing, and the watcher live in the workspace
//! crates. The webview only renders and sends edits back.

mod agent_chat;
mod agent_connection;
mod fps;
mod reports;
mod workspace;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use projentic_markdown::{parse_outline, serialize_outline};
use projentic_model::{
    apply_extras, extract_extras, extras_path, parse_extras, resolve_extras_path, serialize_extras,
    Outline,
};
use projentic_store::{
    write_atomically, DirectoryWatch, OutlineWatch, SettledExtras, SettledOutline, WatchConfig,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

struct Session {
    watch: Option<OutlineWatch>,
    extras_watch: Option<OutlineWatch>,
    directory_watch: Option<DirectoryWatch>,
    emit_thread: Option<JoinHandle<()>>,
    extras_thread: Option<JoinHandle<()>>,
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
                extras_watch: None,
                directory_watch: None,
                emit_thread: None,
                extras_thread: None,
                path: None,
            }),
        }
    }
}

impl AppState {
    fn install_watch(&self, app: &AppHandle, path: &str) -> Result<(), String> {
        let (watch, receiver) = OutlineWatch::start(PathBuf::from(path), WatchConfig::default())
            .map_err(|error| error.to_string())?;
        let extras_file = resolve_extras_path(Path::new(path));
        let (extras_watch, extras_receiver) =
            OutlineWatch::start_extras(&extras_file, WatchConfig::default())
                .map_err(|error| error.to_string())?;
        let handle = app.clone();
        let event_path = path.to_string();
        let emit_thread = thread::spawn(move || emit_outline(handle, receiver, event_path));
        let handle = app.clone();
        let event_path = path.to_string();
        let extras_thread = thread::spawn(move || emit_extras(handle, extras_receiver, event_path));

        let mut session = self
            .session
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        let previous_watch = session.watch.take();
        let previous_extras = session.extras_watch.take();
        let previous_thread = session.emit_thread.take();
        let previous_extras_thread = session.extras_thread.take();
        session.watch = Some(watch);
        session.extras_watch = Some(extras_watch);
        session.emit_thread = Some(emit_thread);
        session.extras_thread = Some(extras_thread);
        session.path = Some(path.to_string());
        drop(session);

        drop(previous_watch);
        drop(previous_extras);
        if let Some(join) = previous_thread {
            let _ = join.join();
        }
        if let Some(join) = previous_extras_thread {
            let _ = join.join();
        }
        Ok(())
    }
}

fn emit_outline(handle: AppHandle, receiver: Receiver<SettledOutline>, path: String) {
    loop {
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(_) => emit_merged(&handle, &path),
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn emit_extras(handle: AppHandle, receiver: Receiver<SettledExtras>, path: String) {
    loop {
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(_) => emit_merged(&handle, &path),
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
}

fn emit_merged(handle: &AppHandle, path: &str) {
    if let Ok(outline) = read_merged(path) {
        let _ = handle.emit(
            "project-settled",
            SettledPayload {
                path: path.to_string(),
                outline,
            },
        );
    }
}

fn read_merged(path: &str) -> Result<Outline, String> {
    let source =
        fs::read_to_string(path).map_err(|error| format!("could not read {path}: {error}"))?;
    let mut outline = parse_outline(&source).map_err(|error| error.to_string())?;
    let sidecar = resolve_extras_path(Path::new(path));
    if sidecar.is_file() {
        if let Ok(text) = fs::read_to_string(&sidecar) {
            if let Ok(extras) = parse_extras(&text) {
                apply_extras(&mut outline, &extras);
            }
        }
    }
    Ok(outline)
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
    let outline = read_merged(&path)?;
    state.install_watch(&app, &path)?;
    Ok(OpenedOutline { path, outline })
}

#[tauri::command]
fn save_outline(state: State<'_, AppState>, path: String, outline: Outline) -> Result<(), String> {
    let text = serialize_outline(&outline);
    let extras_text = serialize_extras(&extract_extras(&outline));
    let sidecar = extras_path(Path::new(&path));
    let session = state
        .session
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    if session.path.as_deref() == Some(path.as_str()) {
        if let Some(watch) = session.watch.as_ref() {
            watch.save(&text).map_err(|error| error.to_string())?;
            if let Some(extras_watch) = session.extras_watch.as_ref() {
                return extras_watch
                    .save(&extras_text)
                    .map_err(|error| error.to_string());
            }
            return write_atomically(&sidecar, extras_text.as_bytes())
                .map_err(|error| error.to_string());
        }
    }
    write_atomically(Path::new(&path), text.as_bytes()).map_err(|error| error.to_string())?;
    write_atomically(&sidecar, extras_text.as_bytes()).map_err(|error| error.to_string())
}

pub(crate) fn examples_directory() -> Option<PathBuf> {
    if let Ok(from_env) = workspace::env_or_legacy("PROJENTIC_EXAMPLES", "BPP_EXAMPLES") {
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
                || candidate.join("projentic.md").is_file()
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

#[tauri::command]
fn load_workspace() -> Result<Option<String>, String> {
    workspace::load_workspace_payload()
}

#[tauri::command(async)]
fn save_workspace(state: State<'_, AppState>, payload: String) -> Result<(), String> {
    let session = state
        .session
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    let written = if let Some(watch) = session.directory_watch.as_ref() {
        let written = workspace::save_workspace_payload(
            &payload,
            &mut |bytes| watch.expect(bytes),
            &mut |bytes| watch.cancel(bytes),
        )?;
        for path in &written {
            watch.watch_path(path);
        }
        written
    } else {
        workspace::save_workspace_payload(&payload, &mut |_| {}, &mut |_| {})?
    };
    let _ = written;
    Ok(())
}

#[tauri::command]
fn workspace_directory() -> String {
    workspace::workspace_directory().display().to_string()
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|error| format!("could not read {path}: {error}"))
}

/// Name the old UI uses when a disk change is merged back in.
#[tauri::command]
fn read_text_path(path: String) -> Result<String, String> {
    read_text_file(path)
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    let file = PathBuf::from(&path);
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    write_atomically(&file, content.as_bytes()).map_err(|error| error.to_string())
}

fn file_path_string(file: tauri_plugin_dialog::FilePath) -> Result<String, String> {
    file.into_path()
        .map(|path| path.display().to_string())
        .map_err(|error| error.to_string())
}

fn paths_from_env(name: &str) -> Option<Vec<String>> {
    let value = std::env::var(name).ok()?;
    let paths: Vec<String> = value
        .split('\n')
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
        .collect();
    if paths.is_empty() {
        None
    } else {
        Some(paths)
    }
}

#[tauri::command]
async fn pick_open_files(app: tauri::AppHandle, multiple: bool) -> Result<Vec<String>, String> {
    if let Some(paths) =
        paths_from_env("PROJENTIC_PICK_OPEN").or_else(|| paths_from_env("BPP_PICK_OPEN"))
    {
        return Ok(if multiple {
            paths
        } else {
            paths.into_iter().take(1).collect()
        });
    }
    use tauri_plugin_dialog::DialogExt;
    let (sender, receiver) = std::sync::mpsc::channel();
    let dialog = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "txt"]);
    if multiple {
        dialog.pick_files(move |picked| {
            let _ = sender.send(picked.unwrap_or_default());
        });
    } else {
        dialog.pick_file(move |picked| {
            let _ = sender.send(picked.into_iter().collect());
        });
    }
    let picked = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    picked.into_iter().map(file_path_string).collect()
}

#[tauri::command]
async fn pick_save_path(
    app: tauri::AppHandle,
    suggested_name: String,
) -> Result<Option<String>, String> {
    if let Some(path) = paths_from_env("PROJENTIC_PICK_SAVE")
        .or_else(|| paths_from_env("BPP_PICK_SAVE"))
        .and_then(|paths| paths.into_iter().next())
    {
        return Ok(Some(path));
    }
    use tauri_plugin_dialog::DialogExt;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .add_filter("Markdown", &["md"])
        .set_file_name(&suggested_name)
        .save_file(move |picked| {
            let _ = sender.send(picked);
        });
    let picked = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    picked.map(file_path_string).transpose()
}

#[tauri::command]
fn fps_overlay_enabled() -> bool {
    fps::enabled()
}

pub fn run_fps_cli(mode: Option<&str>) -> Result<(), String> {
    fps::run_cli(mode)
}

/// One-time copy of WebKit/app data so a renamed bundle id does not drop settings.
fn xdg_home(env: &str, fallback: &[&str]) -> PathBuf {
    if let Ok(value) = std::env::var(env) {
        if !value.trim().is_empty() {
            return PathBuf::from(value);
        }
    }
    let mut path = PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    for part in fallback {
        path.push(part);
    }
    path
}

fn copy_dir_if_needed(from: &Path, to: &Path) {
    if to.exists() || !from.is_dir() {
        return;
    }
    let _ = copy_dir_all(from, to);
}

fn copy_dir_all(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let src = entry.path();
        let dest = to.join(entry.file_name());
        if src.is_dir() {
            copy_dir_all(&src, &dest)?;
        } else {
            fs::copy(&src, &dest)?;
        }
    }
    Ok(())
}

fn migrate_legacy_app_dirs() {
    let data = xdg_home("XDG_DATA_HOME", &[".local", "share"]);
    copy_dir_if_needed(
        &data.join("com.bktrk.bpp"),
        &data.join("com.bktrk.projentic"),
    );
    let config = xdg_home("XDG_CONFIG_HOME", &[".config"]);
    copy_dir_if_needed(
        &config.join("com.bktrk.bpp"),
        &config.join("com.bktrk.projentic"),
    );
    let cache = xdg_home("XDG_CACHE_HOME", &[".cache"]);
    copy_dir_if_needed(
        &cache.join("com.bktrk.bpp"),
        &cache.join("com.bktrk.projentic"),
    );
}

pub fn run() {
    migrate_legacy_app_dirs();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .manage(reports::ReportsWatch::default())
        .setup(|app| {
            let directory = workspace::workspace_directory();
            let _ = fs::create_dir_all(directory.join("projects"));
            if let Ok((watch, receiver)) = DirectoryWatch::start(&directory, WatchConfig::default())
            {
                for path in workspace::bound_source_paths() {
                    watch.watch_path(&path);
                }
                let handle = app.handle().clone();
                thread::spawn(move || {
                    while let Ok(path) = receiver.recv() {
                        let _ = handle.emit("workspace-settled", path.display().to_string());
                    }
                });
                let state = app.state::<AppState>();
                let mut session = state
                    .session
                    .lock()
                    .unwrap_or_else(|poison| poison.into_inner());
                session.directory_watch = Some(watch);
            }
            agent_chat::start_watch(app.handle());
            fps::start_watch(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            workspace_snapshot,
            open_outline,
            save_outline,
            load_workspace,
            save_workspace,
            workspace_directory,
            pick_open_files,
            pick_save_path,
            read_text_file,
            read_text_path,
            write_text_file,
            fps_overlay_enabled,
            agent_connection::agent_connections_list,
            agent_connection::agent_connect,
            agent_connection::agent_disconnect,
            agent_connection::agent_chat_read,
            agent_connection::agent_send_message,
            agent_connection::agent_send_job,
            agent_connection::agent_compress_chat,
            reports::reports_read,
            reports::reports_add,
            reports::reports_mark_sent,
            reports::reports_watch
        ])
        .run(tauri::generate_context!())
        .expect("Projentic failed to start");
}
