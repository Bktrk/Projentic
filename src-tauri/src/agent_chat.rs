//! Chat md for one bot connection (projentic-chat v1). Parsing never fails:
//! garbled sections are skipped. Writers rewrite the whole file atomically.
//! The watcher tells the UI when a chat file changes, whoever wrote it.

use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::Path;
use std::sync::mpsc;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::agent_connection::{load_all, write_atomic, Paths};

const FORMAT_LINE: &str = "_Format: projentic-chat v1_";
const HEADING: &str = "### ";
const DEBOUNCE: Duration = Duration::from_millis(150);

/// Serializes the app's own read-modify-write cycles on chat files.
static CHAT_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    User,
    Bot,
}

impl ChatRole {
    fn as_str(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Bot => "bot",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEntry {
    pub id: String,
    pub role: ChatRole,
    pub at: String,
    pub text: String,
}

/// A line that is `### ` after any number of leading backslashes.
fn needs_escape_level(line: &str) -> bool {
    line.trim_start_matches('\\').starts_with(HEADING)
}

fn escape_line(line: &str) -> String {
    if needs_escape_level(line) {
        format!("\\{line}")
    } else {
        line.to_string()
    }
}

fn unescape_line(line: &str) -> &str {
    if line.starts_with('\\') && needs_escape_level(line) {
        &line[1..]
    } else {
        line
    }
}

pub fn serialize_chat(name: &str, entries: &[ChatEntry]) -> String {
    let title = name.replace(['\r', '\n'], " ");
    let mut out = format!("# Chat with {}\n{FORMAT_LINE}\n", title.trim());
    for entry in entries {
        out.push_str(&format!(
            "\n{HEADING}{} · {} `{}`\n\n",
            entry.role.as_str(),
            entry.at,
            entry.id
        ));
        for line in entry.text.replace("\r\n", "\n").split('\n') {
            out.push_str(&escape_line(line));
            out.push('\n');
        }
    }
    out
}

fn valid_timestamp(at: &str) -> bool {
    let bytes = at.as_bytes();
    bytes.len() == 20
        && bytes.iter().enumerate().all(|(index, byte)| match index {
            4 | 7 => *byte == b'-',
            10 => *byte == b'T',
            13 | 16 => *byte == b':',
            19 => *byte == b'Z',
            _ => byte.is_ascii_digit(),
        })
}

fn valid_id(id: &str) -> bool {
    id.strip_prefix("m_")
        .is_some_and(|hex| hex.len() >= 8 && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

fn parse_heading(line: &str) -> Option<Heading> {
    let rest = line.strip_prefix(HEADING)?;
    let (role, tail) = rest.split_once(" · ")?;
    let role = match role {
        "user" => ChatRole::User,
        "bot" => ChatRole::Bot,
        _ => return None,
    };
    let (at, id_part) = tail.split_once(' ')?;
    let id = id_part.trim().strip_prefix('`')?.strip_suffix('`')?;
    if !valid_timestamp(at) || !valid_id(id) {
        return None;
    }
    Some((role, at.to_string(), id.to_string()))
}

type Heading = (ChatRole, String, String);
type Section<'a> = Option<(Option<Heading>, Vec<&'a str>)>;

fn body_text(lines: &[&str]) -> String {
    let blank = |line: &&str| line.trim().is_empty();
    let start = lines
        .iter()
        .position(|line| !blank(line))
        .unwrap_or(lines.len());
    let end = lines
        .iter()
        .rposition(|line| !blank(line))
        .map_or(start, |last| last + 1);
    lines[start..end]
        .iter()
        .map(|line| unescape_line(line))
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn parse_chat(text: &str) -> Vec<ChatEntry> {
    let mut entries = Vec::new();
    let mut section: Section = None;
    let mut flush = |section: Section| {
        if let Some((Some((role, at, id)), lines)) = section {
            entries.push(ChatEntry {
                id,
                role,
                at,
                text: body_text(&lines),
            });
        }
    };
    for line in text.lines() {
        if line.starts_with(HEADING) {
            flush(section.take());
            section = Some((parse_heading(line), Vec::new()));
        } else if let Some((_, lines)) = section.as_mut() {
            lines.push(line);
        }
    }
    flush(section.take());
    entries
}

/// A missing file is an empty chat.
pub fn read_chat(path: &Path) -> Result<Vec<ChatEntry>, String> {
    match fs::read(path) {
        Ok(bytes) => Ok(parse_chat(&String::from_utf8_lossy(&bytes))),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(format!("could not read the chat: {error}")),
    }
}

/// Adds the header-only file if there is none yet, so a bot can append to it.
pub fn ensure_chat_file(path: &Path, name: &str) -> Result<(), String> {
    let _guard = CHAT_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    if path.exists() {
        return Ok(());
    }
    write_atomic(path, serialize_chat(name, &[]).as_bytes(), None)
}

/// Reads the whole chat, adds the entry, writes the whole file back atomically.
pub fn append_entry(path: &Path, name: &str, entry: &ChatEntry) -> Result<(), String> {
    let _guard = CHAT_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    let mut entries = read_chat(path)?;
    entries.push(entry.clone());
    write_atomic(path, serialize_chat(name, &entries).as_bytes(), None)
}

pub fn emit_changed(app: &AppHandle, id: &str) {
    let _ = app.emit("agent-chat-changed", json!({ "id": id }));
}

/// Calls `on_change` with the file name once a chat md has been quiet for
/// `debounce`. Temp files from atomic writes are ignored. Keep the returned
/// watcher alive; dropping it stops the thread.
pub fn watch_chats(
    directory: &Path,
    debounce: Duration,
    on_change: impl Fn(&str) + Send + 'static,
) -> io::Result<RecommendedWatcher> {
    fs::create_dir_all(directory)?;
    let (sender, receiver) = mpsc::channel();
    let mut watcher =
        RecommendedWatcher::new(sender, notify::Config::default()).map_err(io::Error::other)?;
    watcher
        .watch(directory, RecursiveMode::NonRecursive)
        .map_err(io::Error::other)?;
    thread::spawn(move || {
        let mut pending: HashMap<String, Instant> = HashMap::new();
        loop {
            let wait = pending
                .values()
                .min()
                .map_or(Duration::from_secs(3600), |due| {
                    due.saturating_duration_since(Instant::now())
                });
            match receiver.recv_timeout(wait) {
                Ok(Ok(event)) if !matches!(event.kind, EventKind::Access(_)) => {
                    for path in event.paths {
                        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
                            continue;
                        };
                        if name.ends_with(".md") && !name.starts_with('.') {
                            pending.insert(name.to_string(), Instant::now() + debounce);
                        }
                    }
                }
                Ok(_) | Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
            let now = Instant::now();
            let due: Vec<String> = pending
                .iter()
                .filter(|(_, at)| **at <= now)
                .map(|(name, _)| name.clone())
                .collect();
            for name in due {
                pending.remove(&name);
                on_change(&name);
            }
        }
    });
    Ok(watcher)
}

struct ChatWatch(#[allow(dead_code)] Mutex<RecommendedWatcher>);

/// Emits `agent-chat-changed { id }` when a connection's chat md changes.
pub fn start_watch(app: &AppHandle) {
    let paths = Paths::from_env();
    let handle = app.clone();
    let started = watch_chats(&paths.chats.clone(), DEBOUNCE, move |file| {
        let Ok(connections) = load_all(&paths) else {
            return;
        };
        if let Some(config) = connections.iter().find(|config| config.chat_file == file) {
            emit_changed(&handle, &config.id);
        }
    });
    if let Ok(watcher) = started {
        app.manage(ChatWatch(Mutex::new(watcher)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn entry(id: &str, role: ChatRole, text: &str) -> ChatEntry {
        ChatEntry {
            id: id.into(),
            role,
            at: "2026-12-07T01:40:00Z".into(),
            text: text.into(),
        }
    }

    fn temp_dir(label: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("projentic-chat-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn chat_round_trips_multiline_and_escaped_headings() {
        let entries = vec![
            entry("m_1a2b3c4d", ChatRole::User, "hello there"),
            entry(
                "m_9f8e7d6c",
                ChatRole::Bot,
                "hi berk\nmulti-line text is fine\n\n  indented, after a blank line",
            ),
            entry(
                "m_00000001",
                ChatRole::User,
                "### not a heading\n\\### already a backslash\nmiddle ### fine\n###nospace",
            ),
        ];
        let text = serialize_chat("Org", &entries);
        assert!(text.starts_with("# Chat with Org\n_Format: projentic-chat v1_\n"));
        assert!(text.contains("\n\\### not a heading\n"));
        assert_eq!(text.matches("\n### ").count(), 3);
        assert_eq!(parse_chat(&text), entries);
        assert_eq!(serialize_chat("Org", &parse_chat(&text)), text);
    }

    #[test]
    fn parses_the_documented_example_and_skips_garbled_sections() {
        let text = "# Chat with Org\n_Format: projentic-chat v1_\n\n\
### user · 2026-12-07T01:40:00Z `m_1a2b3c4d`\n\nhello there\n\n\
### robot · 2026-12-07T01:40:30Z `m_aaaaaaaa`\n\nwrong role\n\n\
### bot · yesterday `m_bbbbbbbb`\n\nbad time\n\n\
### bot · 2026-12-07T01:40:30Z m_cccccccc\n\nno backticks\n\n\
### bot · 2026-12-07T01:41:05Z `m_9f8e7d6c`\n\nhi berk\nmulti-line text is fine\n";
        let entries = parse_chat(text);
        assert_eq!(
            entries,
            vec![
                entry("m_1a2b3c4d", ChatRole::User, "hello there"),
                ChatEntry {
                    at: "2026-12-07T01:41:05Z".into(),
                    ..entry(
                        "m_9f8e7d6c",
                        ChatRole::Bot,
                        "hi berk\nmulti-line text is fine"
                    )
                },
            ]
        );
        assert!(parse_chat("").is_empty());
        assert!(parse_chat("no headings at all\njust text").is_empty());
    }

    #[test]
    fn missing_file_is_an_empty_chat_and_append_creates_it() {
        let dir = temp_dir("append");
        let path = dir.join("nested").join("org.md");
        assert!(read_chat(&path).unwrap().is_empty());
        append_entry(&path, "Org", &entry("m_00000001", ChatRole::User, "one")).unwrap();
        append_entry(&path, "Org", &entry("m_00000002", ChatRole::User, "two")).unwrap();
        let texts: Vec<_> = read_chat(&path)
            .unwrap()
            .into_iter()
            .map(|e| e.text)
            .collect();
        assert_eq!(texts, ["one", "two"]);
        let leftovers = fs::read_dir(path.parent().unwrap()).unwrap().count();
        assert_eq!(leftovers, 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn watcher_reports_a_changed_chat_once_and_ignores_temp_files() {
        let dir = temp_dir("watch");
        let (sender, receiver) = mpsc::channel();
        let _watcher = watch_chats(&dir, Duration::from_millis(100), move |name| {
            let _ = sender.send(name.to_string());
        })
        .unwrap();
        fs::write(dir.join(".org.md.1.tmp"), "x").unwrap();
        let path = dir.join("org.md");
        append_entry(&path, "Org", &entry("m_00000001", ChatRole::Bot, "hi")).unwrap();
        append_entry(&path, "Org", &entry("m_00000002", ChatRole::Bot, "again")).unwrap();
        assert_eq!(
            receiver.recv_timeout(Duration::from_secs(5)).unwrap(),
            "org.md"
        );
        assert!(receiver.recv_timeout(Duration::from_millis(600)).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
