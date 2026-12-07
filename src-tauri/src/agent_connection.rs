//! Connections to Grok Bot webhooks (one per bot). The list lives in the user's
//! config dir, never in the repo or the workspace json. Keys are never
//! returned to the UI and never logged. Each connection owns one chat md in
//! the data dir (see `agent_chat`).

use std::collections::hash_map::RandomState;
use std::fs;
use std::hash::{BuildHasher, Hasher};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use projentic_model::ProjectMode;
use reqwest::blocking::Client;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use crate::agent_chat::{self, ChatEntry, ChatRole};

const TIMEOUT: Duration = Duration::from_secs(8);
const FILE_NAME: &str = "agent-connections.json";
const LEGACY_FILE_NAME: &str = "agent-connection.json";

/// Serializes read-modify-write cycles on the connections file.
static CONFIG_LOCK: Mutex<()> = Mutex::new(());
static COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ConnectionConfig {
    pub id: String,
    pub name: String,
    pub webhook_url: String,
    pub sender_key: String,
    pub chat_file: String,
}

impl std::fmt::Debug for ConnectionConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ConnectionConfig")
            .field("id", &self.id)
            .field("name", &self.name)
            .field("sender_key", &"<hidden>")
            .finish_non_exhaustive()
    }
}

#[derive(Serialize, Deserialize, Default)]
struct ConnectionsFile {
    connections: Vec<ConnectionConfig>,
}

#[derive(Deserialize)]
struct LegacyConfig {
    name: String,
    webhook_url: String,
    sender_key: String,
}

/// What the UI sees. Never the key.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentConnectionInfo {
    pub id: String,
    pub name: String,
    pub webhook_host: String,
    pub chat_path: String,
}

/// A validated, not yet saved connection.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Draft {
    pub name: String,
    pub webhook_url: String,
    pub sender_key: String,
}

#[derive(Debug, Clone)]
pub struct Paths {
    pub connections: PathBuf,
    pub legacy: PathBuf,
    pub chats: PathBuf,
}

fn absolute_env(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
}

fn home_dir(sub: &str) -> PathBuf {
    std::env::var_os("HOME")
        .map(|home| PathBuf::from(home).join(sub))
        .unwrap_or_else(|| PathBuf::from(sub))
}

impl Paths {
    pub fn from_env() -> Self {
        let config = absolute_env("XDG_CONFIG_HOME")
            .unwrap_or_else(|| home_dir(".config"))
            .join("projentic");
        let data = absolute_env("XDG_DATA_HOME")
            .unwrap_or_else(|| home_dir(".local/share"))
            .join("projentic");
        Self {
            connections: config.join(FILE_NAME),
            legacy: config.join(LEGACY_FILE_NAME),
            chats: data.join("chats"),
        }
    }

    pub fn chat_path(&self, config: &ConnectionConfig) -> PathBuf {
        let name = Path::new(&config.chat_file)
            .file_name()
            .map_or_else(|| "agent.md".into(), ToOwned::to_owned);
        self.chats.join(name)
    }
}

/// Temp file in the same dir, fsync, then rename over the target.
pub fn write_atomic(path: &Path, body: &[u8], mode: Option<u32>) -> Result<(), String> {
    let directory = path.parent().ok_or_else(|| "bad file path".to_string())?;
    fs::create_dir_all(directory).map_err(|error| format!("could not create folder: {error}"))?;
    let label = path.file_name().map_or_else(
        || "file".to_string(),
        |name| name.to_string_lossy().into_owned(),
    );
    let temp = directory.join(format!(
        ".{label}.{}.{}.tmp",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let written = (|| {
        let mut options = fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        if let Some(mode) = mode {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(mode);
        }
        #[cfg(not(unix))]
        let _ = mode;
        let mut file = options.open(&temp)?;
        file.write_all(body)?;
        file.sync_all()?;
        fs::rename(&temp, path)
    })();
    written.map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("could not save {label}: {error}")
    })
}

fn random_hex() -> String {
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u128(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_nanos()),
    );
    hasher.write_u64(COUNTER.fetch_add(1, Ordering::Relaxed));
    format!("{:08x}", hasher.finish() & 0xffff_ffff)
}

pub fn new_message_id() -> String {
    format!("m_{}", random_hex())
}

/// Lowercase ascii slug of the name, for the chat file.
pub fn slugify(name: &str) -> String {
    let mut slug = String::new();
    for character in name.trim().chars() {
        if character.is_ascii_alphanumeric() {
            slug.push(character.to_ascii_lowercase());
        } else if !slug.ends_with('-') && !slug.is_empty() {
            slug.push('-');
        }
    }
    let slug: String = slug.trim_end_matches('-').chars().take(40).collect();
    let slug = slug.trim_end_matches('-');
    if slug.is_empty() { "agent" } else { slug }.to_string()
}

/// `org.md`, then `org-2.md`, and so on. Skips names held by another
/// connection or already on disk (a disconnected bot's kept chat).
pub fn unique_chat_file(name: &str, existing: &[ConnectionConfig], chats: &Path) -> String {
    let slug = slugify(name);
    let mut attempt = 1;
    loop {
        let candidate = if attempt == 1 {
            format!("{slug}.md")
        } else {
            format!("{slug}-{attempt}.md")
        };
        let taken = existing.iter().any(|config| config.chat_file == candidate)
            || chats.join(&candidate).exists();
        if !taken {
            return candidate;
        }
        attempt += 1;
    }
}

fn save_all(paths: &Paths, connections: &[ConnectionConfig]) -> Result<(), String> {
    let file = ConnectionsFile {
        connections: connections.to_vec(),
    };
    let body = serde_json::to_vec_pretty(&file).map_err(|error| error.to_string())?;
    write_atomic(&paths.connections, &body, Some(0o600))
}

/// Loads the list. A missing file is an empty list. On first load the old
/// single `agent-connection.json` is moved into the list and removed.
pub fn load_all(paths: &Paths) -> Result<Vec<ConnectionConfig>, String> {
    let _guard = CONFIG_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    load_locked(paths)
}

fn load_locked(paths: &Paths) -> Result<Vec<ConnectionConfig>, String> {
    match fs::read_to_string(&paths.connections) {
        Ok(text) => {
            let file: ConnectionsFile = serde_json::from_str(&text)
                .map_err(|_| "The saved connections file is unreadable.".to_string())?;
            if paths.legacy.exists() {
                let _ = fs::remove_file(&paths.legacy);
            }
            return Ok(file.connections);
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("could not read connections: {error}")),
    }
    let Some(legacy) = fs::read_to_string(&paths.legacy)
        .ok()
        .and_then(|text| serde_json::from_str::<LegacyConfig>(&text).ok())
    else {
        return Ok(Vec::new());
    };
    let config = ConnectionConfig {
        id: format!("c_{}", random_hex()),
        chat_file: unique_chat_file(&legacy.name, &[], &paths.chats),
        name: legacy.name,
        webhook_url: legacy.webhook_url,
        sender_key: legacy.sender_key,
    };
    let connections = vec![config];
    save_all(paths, &connections)?;
    let _ = fs::remove_file(&paths.legacy);
    Ok(connections)
}

fn info(paths: &Paths, config: &ConnectionConfig) -> AgentConnectionInfo {
    AgentConnectionInfo {
        id: config.id.clone(),
        name: config.name.clone(),
        webhook_host: Url::parse(&config.webhook_url)
            .ok()
            .and_then(|url| url.host_str().map(str::to_string))
            .unwrap_or_default(),
        chat_path: paths.chat_path(config).display().to_string(),
    }
}

pub fn list(paths: &Paths) -> Vec<AgentConnectionInfo> {
    load_all(paths)
        .unwrap_or_default()
        .iter()
        .map(|config| info(paths, config))
        .collect()
}

fn find(paths: &Paths, id: &str) -> Result<ConnectionConfig, String> {
    load_all(paths)?
        .into_iter()
        .find(|config| config.id == id)
        .ok_or_else(|| "That agent isn't connected.".to_string())
}

pub fn validate_webhook_url(raw: &str) -> Result<Url, String> {
    let url =
        Url::parse(raw.trim()).map_err(|_| "That webhook URL doesn't look right.".to_string())?;
    if url.scheme() != "https" || url.host_str().is_none() {
        return Err("The webhook URL must start with https://".to_string());
    }
    Ok(url)
}

pub fn validate_connection(
    name: &str,
    webhook_url: &str,
    sender_key: &str,
) -> Result<Draft, String> {
    let url = validate_webhook_url(webhook_url)?;
    let sender_key = sender_key.trim();
    if sender_key.is_empty() {
        return Err("Paste the sender key.".to_string());
    }
    let name = name.trim();
    Ok(Draft {
        name: if name.is_empty() { "Org" } else { name }.to_string(),
        webhook_url: url.to_string(),
        sender_key: sender_key.to_string(),
    })
}

/// ISO 8601 UTC, second precision.
pub fn iso_utc(unix_seconds: u64) -> String {
    let days = (unix_seconds / 86_400) as i64;
    let rest = unix_seconds % 86_400;
    // Civil-from-days (Howard Hinnant).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rest / 3_600,
        rest % 3_600 / 60,
        rest % 60
    )
}

fn now_iso() -> String {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs());
    iso_utc(seconds)
}

/// The one place a mode is attached. Both `send_message` and `send_job` run
/// their text through this, so a bot always knows whether it may edit.
pub fn with_mode_header(project: &str, mode: ProjectMode, text: &str) -> String {
    let file = Path::new(project)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(project);
    let rule = match mode {
        ProjectMode::Review => "review. read and report only, don't create or edit files or code",
        ProjectMode::Build => "build. you may create and edit files for this project",
    };
    format!("[Project: {file} · Mode: {rule}]\n{text}")
}

/// Empty fields are left out of the body.
pub fn build_body(
    action: &str,
    job_id: &str,
    project: &str,
    mode: &str,
    agent: &str,
    instruction: &str,
    sent_at: &str,
) -> Value {
    let mut body = serde_json::Map::new();
    body.insert("action".into(), json!(action));
    for (key, value) in [
        ("job_id", job_id),
        ("project", project),
        ("mode", mode),
        ("agent", agent),
        ("instruction", instruction),
    ] {
        if !value.trim().is_empty() {
            body.insert(key.into(), json!(value));
        }
    }
    body.insert("sent_at".into(), json!(sent_at));
    Value::Object(body)
}

pub fn build_message_body(
    agent: &str,
    entry: &ChatEntry,
    chat_path: &Path,
    sent_at: &str,
    text: &str,
    context: Option<(&str, ProjectMode)>,
) -> Value {
    let mut body = json!({
        "action": "message",
        "agent": agent,
        "message_id": entry.id,
        "text": text,
        "chat_path": chat_path.display().to_string(),
        "sent_at": sent_at,
    });
    if let (Some((project, mode)), Some(object)) = (context, body.as_object_mut()) {
        object.insert("project".into(), json!(project));
        object.insert("mode".into(), json!(mode.as_str()));
    }
    body
}

/// One try, 8s timeout. Error text never contains the key or the URL.
pub fn post(url: &str, key: &str, body: &Value) -> Result<(), String> {
    let client = Client::builder()
        .timeout(TIMEOUT)
        .build()
        .map_err(|_| "Could not start the network client.".to_string())?;
    let response = client
        .post(url)
        .header("Content-Type", "application/json")
        .header("Authorization", format!("Bearer {key}"))
        .header("X-Automation-Key", key)
        .body(body.to_string())
        .send()
        .map_err(|error| {
            if error.is_timeout() {
                "Timed out after 8 seconds. Check the webhook URL.".to_string()
            } else if error.is_connect() {
                "Could not reach the webhook. Check the URL and your connection.".to_string()
            } else {
                "The request failed before the webhook answered.".to_string()
            }
        })?;
    let code = response.status();
    if code.is_success() {
        return Ok(());
    }
    Err(match code.as_u16() {
        401 | 403 => {
            "The webhook rejected the sender key. Check that you copied it right.".to_string()
        }
        404 => "The webhook URL wasn't found. Check that you copied the whole URL.".to_string(),
        429 => "The webhook is rate limited right now. Try again in a moment.".to_string(),
        other => format!("The webhook answered with an error (HTTP {other})."),
    })
}

/// Pings first; the connection is saved (and its chat file started) only if
/// the webhook answers 2xx. Does not require https, `connect` does.
pub fn register(paths: &Paths, draft: &Draft) -> Result<AgentConnectionInfo, String> {
    let body = build_body("ping", "", "", "", &draft.name, "", &now_iso());
    post(&draft.webhook_url, &draft.sender_key, &body)?;
    let _guard = CONFIG_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    let mut connections = load_locked(paths)?;
    let mut id = format!("c_{}", random_hex());
    while connections.iter().any(|config| config.id == id) {
        id = format!("c_{}", random_hex());
    }
    let config = ConnectionConfig {
        id,
        chat_file: unique_chat_file(&draft.name, &connections, &paths.chats),
        name: draft.name.clone(),
        webhook_url: draft.webhook_url.clone(),
        sender_key: draft.sender_key.clone(),
    };
    connections.push(config.clone());
    save_all(paths, &connections)?;
    let _ = agent_chat::ensure_chat_file(&paths.chat_path(&config), &config.name);
    Ok(info(paths, &config))
}

pub fn connect(
    paths: &Paths,
    name: &str,
    webhook_url: &str,
    sender_key: &str,
) -> Result<AgentConnectionInfo, String> {
    register(paths, &validate_connection(name, webhook_url, sender_key)?)
}

/// Removes the connection. Its chat file stays.
pub fn disconnect(paths: &Paths, id: &str) -> Result<(), String> {
    let _guard = CONFIG_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    let mut connections = load_locked(paths)?;
    let before = connections.len();
    connections.retain(|config| config.id != id);
    if connections.len() == before {
        return Ok(());
    }
    save_all(paths, &connections)
}

pub fn read_chat(paths: &Paths, id: &str) -> Result<Vec<ChatEntry>, String> {
    let config = find(paths, id)?;
    agent_chat::read_chat(&paths.chat_path(&config))
}

/// Writes the user entry to the chat md first, then posts the webhook. If
/// the post fails the entry stays and the error is returned.
/// The chat md keeps only the typed text. The mode header is added to the
/// webhook text. With no project md there is nothing to attach.
pub fn send_message(
    paths: &Paths,
    id: &str,
    text: &str,
    project: &str,
    mode: ProjectMode,
) -> Result<ChatEntry, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("Type a message first.".to_string());
    }
    let config = find(paths, id)?;
    let sent_at = now_iso();
    let entry = ChatEntry {
        id: new_message_id(),
        role: ChatRole::User,
        at: sent_at.clone(),
        text: text.to_string(),
    };
    let chat_path = paths.chat_path(&config);
    agent_chat::append_entry(&chat_path, &config.name, &entry)?;
    let project = project.trim();
    let context = (!project.is_empty()).then_some((project, mode));
    let outgoing = match context {
        Some((project, mode)) => with_mode_header(project, mode, &entry.text),
        None => entry.text.clone(),
    };
    let body = build_message_body(
        &config.name,
        &entry,
        &chat_path,
        &sent_at,
        &outgoing,
        context,
    );
    post(&config.webhook_url, &config.sender_key, &body)
        .map_err(|error| format!("Saved to the chat, but not delivered. {error}"))?;
    Ok(entry)
}

pub fn send_job(
    paths: &Paths,
    id: &str,
    job_id: &str,
    project: &str,
    mode: ProjectMode,
    instruction: &str,
) -> Result<(), String> {
    let config = find(paths, id)?;
    let body = build_body(
        "run_job",
        job_id,
        project,
        mode.as_str(),
        &config.name,
        &with_mode_header(project, mode, instruction),
        &now_iso(),
    );
    post(&config.webhook_url, &config.sender_key, &body)
}

pub const COMPRESS_MAX_WORDS: u32 = 150;

pub fn build_compress_body(
    chat_path: &Path,
    connection_id: &str,
    sent_at: &str,
    max_words: u32,
) -> Value {
    json!({
        "action": "compress",
        "chat_path": chat_path.display().to_string(),
        "connection_id": connection_id,
        "sent_at": sent_at,
        "max_words": max_words,
    })
}

/// Asks the bot to rewrite the chat as a short summary. Does not write the
/// chat md; the bot does that and the existing watcher picks it up.
pub fn compress_chat(paths: &Paths, id: &str) -> Result<(), String> {
    let config = find(paths, id)?;
    let chat_path = paths.chat_path(&config);
    let body = build_compress_body(&chat_path, &config.id, &now_iso(), COMPRESS_MAX_WORDS);
    post(&config.webhook_url, &config.sender_key, &body)
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn agent_connections_list() -> Vec<AgentConnectionInfo> {
    list(&Paths::from_env())
}

#[tauri::command]
pub async fn agent_connect(
    app: AppHandle,
    name: String,
    webhook_url: String,
    sender_key: String,
) -> Result<AgentConnectionInfo, String> {
    let info =
        blocking(move || connect(&Paths::from_env(), &name, &webhook_url, &sender_key)).await?;
    let _ = app.emit("agent-connections-changed", ());
    Ok(info)
}

#[tauri::command]
pub fn agent_disconnect(app: AppHandle, id: String) -> Result<(), String> {
    disconnect(&Paths::from_env(), &id)?;
    let _ = app.emit("agent-connections-changed", ());
    Ok(())
}

#[tauri::command]
pub fn agent_chat_read(id: String) -> Result<Vec<ChatEntry>, String> {
    read_chat(&Paths::from_env(), &id)
}

#[tauri::command]
pub async fn agent_send_message(
    app: AppHandle,
    id: String,
    text: String,
    project: String,
    mode: ProjectMode,
) -> Result<ChatEntry, String> {
    let event_id = id.clone();
    let result =
        blocking(move || send_message(&Paths::from_env(), &id, &text, &project, mode)).await;
    // The entry is on disk even when the post failed, so refresh either way.
    agent_chat::emit_changed(&app, &event_id);
    result
}

#[tauri::command]
pub async fn agent_send_job(
    id: String,
    job_id: String,
    project: String,
    mode: ProjectMode,
    instruction: String,
) -> Result<(), String> {
    blocking(move || {
        send_job(
            &Paths::from_env(),
            &id,
            &job_id,
            &project,
            mode,
            &instruction,
        )
    })
    .await
}

#[tauri::command]
pub async fn agent_compress_chat(id: String) -> Result<(), String> {
    blocking(move || compress_chat(&Paths::from_env(), &id)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    fn temp_paths(label: &str) -> Paths {
        let dir =
            std::env::temp_dir().join(format!("projentic-agent-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Paths {
            connections: dir.join("config").join(FILE_NAME),
            legacy: dir.join("config").join(LEGACY_FILE_NAME),
            chats: dir.join("data").join("chats"),
        }
    }

    fn root(paths: &Paths) -> PathBuf {
        paths
            .connections
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .to_path_buf()
    }

    fn config(id: &str, name: &str, url: &str, chat_file: &str) -> ConnectionConfig {
        ConnectionConfig {
            id: id.into(),
            name: name.into(),
            webhook_url: url.into(),
            sender_key: "secret-key".into(),
            chat_file: chat_file.into(),
        }
    }

    fn draft(url: &str) -> Draft {
        Draft {
            name: "Org".into(),
            webhook_url: url.into(),
            sender_key: "secret-key".into(),
        }
    }

    /// Serves one request with `status_line`. Runs `inspect` once the whole
    /// request has arrived, before answering. Returns the raw request text
    /// and whatever `inspect` returned.
    fn mock_server_inspecting<T: Send + 'static>(
        status_line: &'static str,
        inspect: impl FnOnce() -> T + Send + 'static,
    ) -> (String, thread::JoinHandle<(String, T)>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/hook", listener.local_addr().unwrap());
        let handle = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut raw = Vec::new();
            let mut buf = [0u8; 4096];
            loop {
                let n = stream.read(&mut buf).unwrap();
                raw.extend_from_slice(&buf[..n]);
                let text = String::from_utf8_lossy(&raw).to_string();
                if let Some(split) = text.find("\r\n\r\n") {
                    let length = text[..split]
                        .lines()
                        .find_map(|line| {
                            line.to_ascii_lowercase()
                                .strip_prefix("content-length:")
                                .map(|v| v.trim().parse::<usize>().unwrap())
                        })
                        .unwrap_or(0);
                    if raw.len() >= split + 4 + length {
                        break;
                    }
                }
                if n == 0 {
                    break;
                }
            }
            let seen = inspect();
            let reply =
                format!("HTTP/1.1 {status_line}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            stream.write_all(reply.as_bytes()).unwrap();
            (String::from_utf8_lossy(&raw).to_string(), seen)
        });
        (url, handle)
    }

    fn mock_server(status_line: &'static str) -> (String, thread::JoinHandle<(String, ())>) {
        mock_server_inspecting(status_line, || ())
    }

    fn body_of(raw: &str) -> Value {
        serde_json::from_str(raw.split("\r\n\r\n").nth(1).unwrap()).unwrap()
    }

    #[test]
    fn list_hides_the_key_and_starts_empty() {
        let paths = temp_paths("list");
        assert!(list(&paths).is_empty());
        save_all(
            &paths,
            &[config(
                "c_00000001",
                "Org",
                "https://hooks.example.com/abc",
                "org.md",
            )],
        )
        .unwrap();
        let shown = list(&paths);
        assert_eq!(shown.len(), 1);
        assert_eq!(shown[0].webhook_host, "hooks.example.com");
        assert_eq!(
            shown[0].chat_path,
            paths.chats.join("org.md").display().to_string()
        );
        let json = serde_json::to_string(&shown).unwrap();
        assert!(!json.contains("secret-key"));
        assert!(json.contains("webhookHost") && json.contains("chatPath"));
        assert!(!format!("{:?}", shown).contains("secret-key"));
        assert!(!format!("{:?}", load_all(&paths).unwrap()).contains("secret-key"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&paths.connections)
                .unwrap()
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(mode, 0o600);
        }
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn migrates_the_old_single_connection_once() {
        let paths = temp_paths("migrate");
        fs::create_dir_all(paths.legacy.parent().unwrap()).unwrap();
        fs::write(
            &paths.legacy,
            r#"{"name":"My Org Bot","webhook_url":"https://hooks.example.com/abc","sender_key":"secret-key"}"#,
        )
        .unwrap();
        let first = load_all(&paths).unwrap();
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].name, "My Org Bot");
        assert_eq!(first[0].sender_key, "secret-key");
        assert_eq!(first[0].chat_file, "my-org-bot.md");
        assert!(first[0].id.starts_with("c_") && first[0].id.len() == 10);
        assert!(!paths.legacy.exists());
        assert!(paths.connections.exists());
        assert_eq!(load_all(&paths).unwrap(), first);
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn chat_files_are_unique_and_safe() {
        assert_eq!(slugify("  Org Bot! "), "org-bot");
        assert_eq!(slugify("../../etc"), "etc");
        assert_eq!(slugify("🤖"), "agent");
        let paths = temp_paths("slugs");
        let mut existing = Vec::new();
        for expected in ["org.md", "org-2.md", "org-3.md"] {
            let file = unique_chat_file("Org", &existing, &paths.chats);
            assert_eq!(file, expected);
            existing.push(config("c", "Org", "https://a.com", &file));
        }
        // A kept chat from a disconnected bot is not reused.
        fs::create_dir_all(&paths.chats).unwrap();
        fs::write(paths.chats.join("other.md"), "").unwrap();
        assert_eq!(unique_chat_file("Other", &[], &paths.chats), "other-2.md");
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn connect_requires_https_before_any_request() {
        let paths = temp_paths("https");
        let (url, handle) = mock_server("200 OK");
        assert!(connect(&paths, "Org", &url, "k").is_err());
        assert!(load_all(&paths).unwrap().is_empty());
        assert!(!paths.connections.exists());
        drop(handle);
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn register_appends_only_when_the_ping_succeeds() {
        let paths = temp_paths("register");
        let (url, handle) = mock_server("500 Internal Server Error");
        assert!(register(&paths, &draft(&url)).is_err());
        handle.join().unwrap();
        assert!(load_all(&paths).unwrap().is_empty());
        assert!(!paths.chats.exists());

        let (url, handle) = mock_server("200 OK");
        let first = register(&paths, &draft(&url)).unwrap();
        let (raw, ()) = handle.join().unwrap();
        let ping = body_of(&raw);
        assert_eq!(ping["action"], "ping");
        assert_eq!(ping["agent"], "Org");
        assert!(first.id.starts_with("c_"));
        assert_eq!(
            first.chat_path,
            paths.chats.join("org.md").display().to_string()
        );
        assert!(paths.chats.join("org.md").exists());

        let (url, handle) = mock_server("204 No Content");
        let second = register(&paths, &draft(&url)).unwrap();
        handle.join().unwrap();
        assert_ne!(first.id, second.id);
        assert!(second.chat_path.ends_with("org-2.md"));
        let names: Vec<_> = list(&paths).into_iter().map(|c| c.id).collect();
        assert_eq!(names, [first.id.clone(), second.id]);

        disconnect(&paths, &first.id).unwrap();
        assert_eq!(list(&paths).len(), 1);
        assert!(paths.chats.join("org.md").exists());
        disconnect(&paths, &first.id).unwrap();
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn send_message_writes_the_entry_before_the_post() {
        let paths = temp_paths("send");
        let chat = paths.chats.join("org.md");
        let seen_chat = chat.clone();
        let (url, handle) = mock_server_inspecting("200 OK", move || {
            fs::read_to_string(seen_chat).unwrap_or_default()
        });
        save_all(&paths, &[config("c_00000001", "Org", &url, "org.md")]).unwrap();
        let sent = send_message(
            &paths,
            "c_00000001",
            "  hello\nthere  ",
            "/home/u/notes/plan.md",
            ProjectMode::Review,
        )
        .unwrap();
        let (raw, on_disk_at_post_time) = handle.join().unwrap();
        assert!(on_disk_at_post_time.contains(&sent.id));
        assert!(on_disk_at_post_time.contains("hello\nthere"));
        let body = body_of(&raw);
        assert_eq!(body["action"], "message");
        assert_eq!(body["agent"], "Org");
        assert_eq!(body["message_id"], sent.id.as_str());
        assert_eq!(
            body["text"],
            "[Project: plan.md · Mode: review. read and report only, don't create or edit files or code]\nhello\nthere"
        );
        assert_eq!(body["mode"], "review");
        assert_eq!(body["project"], "/home/u/notes/plan.md");
        assert!(on_disk_at_post_time.contains("hello\nthere"));
        assert!(!on_disk_at_post_time.contains("[Project:"));
        assert!(!on_disk_at_post_time.contains("Mode: review"));
        assert_eq!(body["chat_path"], chat.display().to_string());
        assert_eq!(body["sent_at"], sent.at.as_str());
        assert!(raw.contains("secret-key"));
        assert_eq!(sent.role, ChatRole::User);
        assert_eq!(read_chat(&paths, "c_00000001").unwrap(), vec![sent]);
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn send_message_keeps_the_entry_when_the_post_fails() {
        let paths = temp_paths("sendfail");
        let (url, handle) = mock_server("500 Internal Server Error");
        save_all(&paths, &[config("c_00000001", "Org", &url, "org.md")]).unwrap();
        let error =
            send_message(&paths, "c_00000001", "keep me", "", ProjectMode::Review).unwrap_err();
        handle.join().unwrap();
        assert!(error.contains("not delivered"));
        assert!(!error.contains("secret-key"));
        let kept = read_chat(&paths, "c_00000001").unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].text, "keep me");
        assert!(send_message(&paths, "c_00000001", "   ", "", ProjectMode::Review).is_err());
        assert!(send_message(&paths, "c_missing", "hi", "", ProjectMode::Review).is_err());
        assert_eq!(read_chat(&paths, "c_00000001").unwrap().len(), 1);
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn send_job_goes_to_the_chosen_connection() {
        let paths = temp_paths("sendjob");
        assert!(send_job(&paths, "c_1", "j", "p", ProjectMode::Review, "i")
            .unwrap_err()
            .contains("isn't connected"));
        let (url, handle) = mock_server("200 OK");
        save_all(&paths, &[config("c_00000001", "Org", &url, "org.md")]).unwrap();
        send_job(
            &paths,
            "c_00000001",
            "j1",
            "/x/Proj.md",
            ProjectMode::Build,
            "do it",
        )
        .unwrap();
        let body = body_of(&handle.join().unwrap().0);
        assert_eq!(body["action"], "run_job");
        assert_eq!(body["agent"], "Org");
        assert_eq!(body["job_id"], "j1");
        assert_eq!(
            body["instruction"],
            "[Project: Proj.md · Mode: build. you may create and edit files for this project]\ndo it"
        );
        assert_eq!(body["mode"], "build");
        assert_eq!(body["project"], "/x/Proj.md");
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn mode_header_is_one_first_line() {
        assert_eq!(
            with_mode_header("/a/b/plan.md", ProjectMode::Review, "hi"),
            "[Project: plan.md · Mode: review. read and report only, don't create or edit files or code]\nhi"
        );
        assert_eq!(
            with_mode_header("plan.md", ProjectMode::Build, "hi"),
            "[Project: plan.md · Mode: build. you may create and edit files for this project]\nhi"
        );
    }

    #[test]
    fn message_without_a_project_is_sent_plain() {
        let paths = temp_paths("noproject");
        let (url, handle) = mock_server("200 OK");
        save_all(&paths, &[config("c_00000001", "Org", &url, "org.md")]).unwrap();
        send_message(&paths, "c_00000001", "hey", "  ", ProjectMode::Build).unwrap();
        let body = body_of(&handle.join().unwrap().0);
        assert_eq!(body["text"], "hey");
        assert!(body.get("mode").is_none() && body.get("project").is_none());
        let _ = fs::remove_dir_all(root(&paths));
    }

    #[test]
    fn validates_url_and_key() {
        assert!(validate_webhook_url("https://hooks.example.com/x?y=1").is_ok());
        assert!(validate_webhook_url("http://hooks.example.com/x").is_err());
        assert!(validate_webhook_url("not a url").is_err());
        assert!(validate_webhook_url("ftp://x.com").is_err());
        assert!(validate_connection("Org", "https://a.com/x", "   ").is_err());
        let ok = validate_connection("  ", "https://a.com/x", "  key \n").unwrap();
        assert_eq!(ok.sender_key, "key");
        assert_eq!(ok.name, "Org");
    }

    #[test]
    fn formats_iso_utc() {
        assert_eq!(iso_utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(iso_utc(1_709_164_800), "2024-02-29T00:00:00Z");
        assert_eq!(iso_utc(1_796_598_245), "2026-12-06T23:04:05Z");
    }

    #[test]
    fn body_omits_empty_fields() {
        let ping = build_body("ping", "", "", "", "Org", "", "2026-12-06T00:00:00Z");
        assert_eq!(
            ping,
            json!({"action": "ping", "agent": "Org", "sent_at": "2026-12-06T00:00:00Z"})
        );
        let job = build_body("run_job", "j1", "P", "build", "Org", "do it", "t");
        assert_eq!(job["mode"], "build");
        assert_eq!(job["job_id"], "j1");
        assert_eq!(job["instruction"], "do it");
    }

    #[test]
    fn post_sends_headers_and_body_and_accepts_2xx() {
        let (url, handle) = mock_server("200 OK");
        let body = build_body(
            "run_job",
            "j1",
            "Proj",
            "review",
            "Org",
            "do it",
            "2026-12-06T00:00:00Z",
        );
        post(&url, "secret-key", &body).unwrap();
        let raw = handle.join().unwrap().0.to_ascii_lowercase();
        assert!(raw.starts_with("post /hook"));
        assert!(raw.contains("authorization: bearer secret-key"));
        assert!(raw.contains("x-automation-key: secret-key"));
        assert!(raw.contains("content-type: application/json"));
        assert!(raw.contains("\"job_id\":\"j1\""));
    }

    #[test]
    fn post_errors_are_readable_and_never_leak_the_key() {
        for (status, needle) in [
            ("401 Unauthorized", "sender key"),
            ("404 Not Found", "wasn't found"),
            ("429 Too Many Requests", "rate limited"),
            ("500 Internal Server Error", "HTTP 500"),
        ] {
            let (url, handle) = mock_server(status);
            let error = post(&url, "secret-key", &json!({})).unwrap_err();
            handle.join().unwrap();
            assert!(error.contains(needle), "{error}");
            assert!(!error.contains("secret-key"));
            assert!(!error.contains(&url));
        }
    }

    #[test]
    fn compress_body_has_the_expected_shape() {
        let body = build_compress_body(
            Path::new("/tmp/chats/org.md"),
            "c_00000001",
            "2026-12-07T04:00:00Z",
            COMPRESS_MAX_WORDS,
        );
        assert_eq!(body["action"], "compress");
        assert_eq!(body["chat_path"], "/tmp/chats/org.md");
        assert_eq!(body["connection_id"], "c_00000001");
        assert_eq!(body["sent_at"], "2026-12-07T04:00:00Z");
        assert_eq!(body["max_words"], 150);
        assert!(body["max_words"].is_number());
        assert_eq!(body.as_object().map(|o| o.len()), Some(5));
    }

    #[test]
    fn compress_chat_posts_and_does_not_write_the_file() {
        let paths = temp_paths("compress");
        let (url, handle) = mock_server("200 OK");
        save_all(&paths, &[config("c_00000001", "Org", &url, "org.md")]).unwrap();
        let chat = paths.chat_path(&config("c_00000001", "Org", &url, "org.md"));
        assert!(!chat.exists());
        compress_chat(&paths, "c_00000001").unwrap();
        let body = body_of(&handle.join().unwrap().0);
        assert_eq!(body["action"], "compress");
        assert_eq!(body["connection_id"], "c_00000001");
        assert_eq!(body["max_words"], 150);
        assert_eq!(body["chat_path"], chat.display().to_string());
        assert!(body["sent_at"].as_str().unwrap().ends_with('Z'));
        assert!(!chat.exists());
        let _ = fs::remove_dir_all(root(&paths));
    }
}
