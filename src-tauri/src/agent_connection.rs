//! Connection to a Grok Bot webhook. The config (URL and sender key) lives in
//! the user's config dir, never in the repo or the workspace json. The key is
//! never returned to the UI and never logged.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::blocking::Client;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const TIMEOUT: Duration = Duration::from_secs(8);
const FILE_NAME: &str = "agent-connection.json";

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ConnectionConfig {
    pub name: String,
    pub webhook_url: String,
    pub sender_key: String,
}

impl std::fmt::Debug for ConnectionConfig {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ConnectionConfig")
            .field("name", &self.name)
            .field("sender_key", &"<hidden>")
            .finish_non_exhaustive()
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ConnectionStatus {
    pub connected: bool,
    pub name: Option<String>,
    pub webhook_host: Option<String>,
}

pub fn config_path() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))
        .unwrap_or_else(|| PathBuf::from(".config"));
    base.join("projentic").join(FILE_NAME)
}

pub fn load(path: &Path) -> Option<ConnectionConfig> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

/// Temp file with mode 0600 from the start, then rename over the target.
pub fn save(path: &Path, config: &ConnectionConfig) -> Result<(), String> {
    let directory = path.parent().ok_or_else(|| "bad config path".to_string())?;
    fs::create_dir_all(directory)
        .map_err(|error| format!("could not create config dir: {error}"))?;
    let temp = directory.join(format!(".{FILE_NAME}.{}.tmp", std::process::id()));
    let body = serde_json::to_vec_pretty(config).map_err(|error| error.to_string())?;
    let written = (|| {
        let mut options = fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temp)?;
        file.write_all(&body)?;
        file.sync_all()?;
        fs::rename(&temp, path)
    })();
    written.map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("could not save connection: {error}")
    })
}

pub fn delete(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("could not remove connection: {error}")),
    }
}

pub fn status(path: &Path) -> ConnectionStatus {
    match load(path) {
        Some(config) => ConnectionStatus {
            connected: true,
            webhook_host: Url::parse(&config.webhook_url)
                .ok()
                .and_then(|url| url.host_str().map(str::to_string)),
            name: Some(config.name),
        },
        None => ConnectionStatus {
            connected: false,
            name: None,
            webhook_host: None,
        },
    }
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
) -> Result<ConnectionConfig, String> {
    let url = validate_webhook_url(webhook_url)?;
    let sender_key = sender_key.trim();
    if sender_key.is_empty() {
        return Err("Paste the sender key.".to_string());
    }
    let name = name.trim();
    Ok(ConnectionConfig {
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

/// Empty fields are left out of the body.
pub fn build_body(
    action: &str,
    job_id: &str,
    project: &str,
    agent: &str,
    instruction: &str,
    sent_at: &str,
) -> Value {
    let mut body = serde_json::Map::new();
    body.insert("action".into(), json!(action));
    for (key, value) in [
        ("job_id", job_id),
        ("project", project),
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

pub fn connect(
    path: &Path,
    name: &str,
    webhook_url: &str,
    sender_key: &str,
) -> Result<ConnectionStatus, String> {
    let config = validate_connection(name, webhook_url, sender_key)?;
    let body = build_body("ping", "", "", &config.name, "", &now_iso());
    post(&config.webhook_url, &config.sender_key, &body)?;
    save(path, &config)?;
    Ok(status(path))
}

pub fn send_job(
    path: &Path,
    job_id: &str,
    project: &str,
    agent: &str,
    instruction: &str,
) -> Result<(), String> {
    let config = load(path).ok_or_else(|| "No agent is connected.".to_string())?;
    let body = build_body("run_job", job_id, project, agent, instruction, &now_iso());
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
pub fn agent_connection_status() -> ConnectionStatus {
    status(&config_path())
}

#[tauri::command]
pub async fn agent_connect(
    name: String,
    webhook_url: String,
    sender_key: String,
) -> Result<ConnectionStatus, String> {
    blocking(move || connect(&config_path(), &name, &webhook_url, &sender_key)).await
}

#[tauri::command]
pub fn agent_disconnect() -> Result<(), String> {
    delete(&config_path())
}

#[tauri::command]
pub async fn agent_send_job(
    job_id: String,
    project: String,
    agent: String,
    instruction: String,
) -> Result<(), String> {
    blocking(move || send_job(&config_path(), &job_id, &project, &agent, &instruction)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    fn temp_dir(label: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("projentic-agent-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sample() -> ConnectionConfig {
        ConnectionConfig {
            name: "Org".into(),
            webhook_url: "https://hooks.example.com/abc".into(),
            sender_key: "secret-key".into(),
        }
    }

    /// Serves one request with `status_line`, returns the raw request text.
    fn mock_server(status_line: &'static str) -> (String, thread::JoinHandle<String>) {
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
            let reply =
                format!("HTTP/1.1 {status_line}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            stream.write_all(reply.as_bytes()).unwrap();
            String::from_utf8_lossy(&raw).to_string()
        });
        (url, handle)
    }

    #[test]
    fn config_round_trips_and_is_private() {
        let dir = temp_dir("roundtrip");
        let path = dir.join("nested").join(FILE_NAME);
        assert!(load(&path).is_none());
        save(&path, &sample()).unwrap();
        assert_eq!(load(&path), Some(sample()));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }
        let leftovers = fs::read_dir(path.parent().unwrap()).unwrap().count();
        assert_eq!(leftovers, 1);
        delete(&path).unwrap();
        assert!(load(&path).is_none());
        delete(&path).unwrap();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn status_hides_the_key() {
        let dir = temp_dir("status");
        let path = dir.join(FILE_NAME);
        assert!(!status(&path).connected);
        save(&path, &sample()).unwrap();
        let shown = status(&path);
        assert_eq!(shown.name.as_deref(), Some("Org"));
        assert_eq!(shown.webhook_host.as_deref(), Some("hooks.example.com"));
        assert!(!serde_json::to_string(&shown)
            .unwrap()
            .contains("secret-key"));
        assert!(!format!("{:?}", sample()).contains("secret-key"));
        let _ = fs::remove_dir_all(&dir);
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
        let ping = build_body("ping", "", "", "Org", "", "2026-12-06T00:00:00Z");
        assert_eq!(
            ping,
            json!({"action": "ping", "agent": "Org", "sent_at": "2026-12-06T00:00:00Z"})
        );
        let job = build_body("run_job", "j1", "P", "Org", "do it", "t");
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
            "Org",
            "hello",
            "2026-12-06T00:00:00Z",
        );
        post(&url, "k3y", &body).unwrap();
        let raw = handle.join().unwrap();
        let lower = raw.to_ascii_lowercase();
        assert!(raw.starts_with("POST /hook "));
        assert!(lower.contains("authorization: bearer k3y\r\n"));
        assert!(lower.contains("x-automation-key: k3y\r\n"));
        assert!(lower.contains("content-type: application/json\r\n"));
        let sent: Value = serde_json::from_str(raw.split("\r\n\r\n").nth(1).unwrap()).unwrap();
        assert_eq!(sent, body);
    }

    #[test]
    fn post_maps_auth_failures_without_leaking_the_key() {
        for line in ["401 Unauthorized", "403 Forbidden"] {
            let (url, handle) = mock_server(line);
            let error = post(&url, "k3y", &json!({"action": "ping"})).unwrap_err();
            handle.join().unwrap();
            assert!(error.contains("sender key"), "{error}");
            assert!(!error.contains("k3y"));
        }
        let (url, handle) = mock_server("500 Internal Server Error");
        let error = post(&url, "k3y", &json!({})).unwrap_err();
        handle.join().unwrap();
        assert!(error.contains("500"));
    }

    #[test]
    fn connect_saves_only_after_a_good_ping() {
        // https is required, so a local http mock must be refused before any request.
        let dir = temp_dir("connect");
        let path = dir.join(FILE_NAME);
        let (url, handle) = mock_server("200 OK");
        assert!(connect(&path, "Org", &url, "k").is_err());
        assert!(load(&path).is_none());
        drop(handle);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn send_job_needs_a_connection() {
        let dir = temp_dir("sendjob");
        let error = send_job(&dir.join(FILE_NAME), "j", "p", "a", "i").unwrap_err();
        assert!(error.contains("No agent"));
        let _ = fs::remove_dir_all(&dir);
    }
}
