//! Domain types for a Projentic outline.
//!
//! The markdown file is the source of truth for groups, tasks, notes, and
//! edges. Appearance and window state stay out of the outline.
//!
//! [`FlowProgram`] is reserved for a later visual flow designer
//! ("on awake, do X, then Y, wait; if the user says A, do B, ask C, and wait").
//! The outline dialect does not read or write it yet.

use serde::{Deserialize, Serialize};

/// Palette shared with the original app. Group and tag colors are assigned
/// from this list in document order. They are not stored in the markdown.
pub const GROUP_COLORS: [&str; 23] = [
    "#e05c5c", "#e07a3a", "#d4a017", "#a3b84a", "#4caf7a", "#2db5a0", "#2a9db8", "#3d7ee6",
    "#5b6ee1", "#8b5cf6", "#c44fd1", "#e05aa8", "#e86b8a", "#8d6e63", "#6b8f71", "#4a90a4",
    "#c47b4a", "#5c9e8f", "#9b6b9e", "#d17b5a", "#6a7fdb", "#b8a03a", "#3f9c8f",
];

pub fn color_at(index: usize) -> String {
    GROUP_COLORS[index % GROUP_COLORS.len()].to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TaskStatus {
    Active,
    Completed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KanbanColumn {
    Todo,
    InProgress,
    Done,
}

/// Child group tint relative to its parent. The outline dialect has no color,
/// so this lives in the sidecar with the group's own color.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorOffset {
    pub h: f64,
    pub s: f64,
    pub l: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub color: String,
    /// Prose under the group heading, before its tasks. Not shown in the UI.
    /// A save writes it back unchanged.
    pub body: String,
    pub depends_on_ids: Vec<String>,
    pub order: u32,
    /// Pinned graph position. Not part of the outline dialect; the sidecar
    /// file is what keeps it.
    #[serde(default)]
    pub graph_x: Option<f64>,
    #[serde(default)]
    pub graph_y: Option<f64>,
    /// HSL delta from the parent group. Sidecar only.
    #[serde(default)]
    pub color_offset: Option<ColorOffset>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub name: String,
    pub description: String,
    pub status: TaskStatus,
    /// `in_progress` is a heading-token extension (`in_progress`) so the board
    /// survives a markdown round-trip. `todo` and `done` follow the status tick
    /// the original dialect already writes (`active` / `done`).
    pub kanban_column: KanbanColumn,
    pub tag_ids: Vec<String>,
    pub group_id: String,
    pub depends_on_ids: Vec<String>,
    pub utilize_ids: Vec<String>,
    pub may_utilize_ids: Vec<String>,
    pub order: u32,
    /// `YYYY-MM-DD`. The outline dialect has no due date, so this lives in the sidecar.
    #[serde(default)]
    pub due_date: Option<String>,
    /// Pinned force-graph position. `None` means the simulation may place it.
    #[serde(default)]
    pub graph_x: Option<f64>,
    #[serde(default)]
    pub graph_y: Option<f64>,
    /// Gallery image. Data URL. Sidecar only.
    #[serde(default)]
    pub completion_image: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub completed_at: Option<String>,
}

impl Task {
    pub fn apply_column(&mut self, column: KanbanColumn) {
        self.kanban_column = column;
        self.status = if column == KanbanColumn::Done {
            TaskStatus::Completed
        } else {
            TaskStatus::Active
        };
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub title: String,
    pub content: String,
    pub task_ids: Vec<String>,
    pub group_ids: Vec<String>,
    pub tag_ids: Vec<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

/// One outline document. This is the in-memory shape of a `bpmanager-outline v2`
/// file, plus the unused [`FlowProgram`] slot.
/// A user-authored checklist. Steps are task ids, last id is the goal.
/// Not representable in `bpmanager-outline v2`, so it is stored beside the
/// markdown file rather than inside it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Checklist {
    pub id: String,
    pub name: String,
    pub task_ids: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// Force-graph controls. Same numbers the old app stored on settings.
/// They are not outline content.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphPreferences {
    pub layout: String,
    pub grow: String,
    pub lock_on_move: bool,
    pub edge_width: i32,
    pub edge_fade: i32,
    pub edge_group_color: bool,
    pub push: i32,
    pub pull: i32,
    pub spacing: i32,
    pub center: i32,
    pub flow: i32,
    pub mult: i32,
    pub jostle_kick: i32,
    pub jostle_dir: String,
    pub view_layer: i32,
    pub depth_reach_back: i32,
    pub depth_reach_ahead: i32,
}

impl Default for GraphPreferences {
    fn default() -> Self {
        Self {
            layout: "force".to_string(),
            grow: "free".to_string(),
            lock_on_move: false,
            edge_width: 36,
            edge_fade: 72,
            edge_group_color: true,
            push: 50,
            pull: 5,
            spacing: 15,
            center: 1,
            flow: 50,
            mult: 1,
            jostle_kick: 78,
            jostle_dir: "free".to_string(),
            view_layer: 0,
            depth_reach_back: 64,
            depth_reach_ahead: 0,
        }
    }
}

/// Fields the outline dialect does not carry. Written to `name.md.projentic.json`
/// next to the markdown file. It never repeats task names or descriptions.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OutlineExtras {
    #[serde(default)]
    pub tasks: Vec<TaskExtra>,
    #[serde(default)]
    pub groups: Vec<GroupExtra>,
    #[serde(default)]
    pub tags: Vec<TagExtra>,
    #[serde(default)]
    pub notes: Vec<NoteExtra>,
    #[serde(default)]
    pub checklists: Vec<Checklist>,
    #[serde(default)]
    pub graph: GraphPreferences,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskExtra {
    pub id: String,
    #[serde(default)]
    pub due_date: Option<String>,
    #[serde(default)]
    pub graph_x: Option<f64>,
    #[serde(default)]
    pub graph_y: Option<f64>,
    #[serde(default)]
    pub completion_image: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupExtra {
    pub id: String,
    #[serde(default)]
    pub graph_x: Option<f64>,
    #[serde(default)]
    pub graph_y: Option<f64>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub color_offset: Option<ColorOffset>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagExtra {
    pub id: String,
    /// Backs up the name for tags the markdown cannot name: ones only linked
    /// from a note, or attached to nothing yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteExtra {
    pub id: String,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

/// What a project is for. `Review` is gather, read and report; `Build` may
/// create and edit files. A file with no `_Mode:` line means `Review`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProjectMode {
    Review,
    Build,
}

impl ProjectMode {
    pub fn as_str(self) -> &'static str {
        match self {
            ProjectMode::Review => "review",
            ProjectMode::Build => "build",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "review" => Some(ProjectMode::Review),
            "build" => Some(ProjectMode::Build),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outline {
    pub project_name: String,
    pub exported_at: Option<String>,
    /// Text inside `_Version: …_`, when the file has one.
    pub version_note: Option<String>,
    /// Text inside `_Mode: …_`. `None` when the file has no such line.
    #[serde(default)]
    pub mode: Option<ProjectMode>,
    /// Paragraphs between the header and the first group. The original parser
    /// dropped these. We keep them so a save does not erase the intro.
    pub preamble: String,
    pub groups: Vec<Group>,
    pub tags: Vec<Tag>,
    pub tasks: Vec<Task>,
    pub notes: Vec<Note>,
    /// Later visual flow / bot-logic designer. Not read from or written to
    /// outline markdown yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub flow: Option<FlowProgram>,
    /// Custom checklists. Sidecar only.
    #[serde(default)]
    pub checklists: Vec<Checklist>,
    /// Force-graph controls. Sidecar only. Defaults match the old app.
    #[serde(default)]
    pub graph: GraphPreferences,
}

impl Outline {
    pub fn group(&self, id: &str) -> Option<&Group> {
        self.groups.iter().find(|group| group.id == id)
    }

    pub fn task(&self, id: &str) -> Option<&Task> {
        self.tasks.iter().find(|task| task.id == id)
    }
}

/// Reserved for a later designer. Steps are ordered. `IfUserSays` nests the
/// steps that run when the phrase matches, then the program continues.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowProgram {
    pub name: String,
    pub steps: Vec<FlowStep>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FlowStep {
    OnAwake,
    Do {
        action: String,
    },
    Wait,
    IfUserSays {
        phrase: String,
        then_steps: Vec<FlowStep>,
    },
    Ask {
        prompt: String,
    },
}

/// Copy sidecar fields onto an outline parsed from markdown.
/// Names, descriptions, and edges stay as the markdown left them.
pub fn apply_extras(outline: &mut Outline, extras: &OutlineExtras) {
    for group in &mut outline.groups {
        group.graph_x = None;
        group.graph_y = None;
        group.color_offset = None;
    }
    for task in &mut outline.tasks {
        task.graph_x = None;
        task.graph_y = None;
        task.due_date = None;
        task.completion_image = None;
        task.created_at.clear();
        task.completed_at = None;
    }
    for note in &mut outline.notes {
        note.created_at.clear();
        note.updated_at.clear();
    }
    for extra in &extras.groups {
        if let Some(group) = outline.groups.iter_mut().find(|group| group.id == extra.id) {
            group.graph_x = extra.graph_x;
            group.graph_y = extra.graph_y;
            if let Some(color) = &extra.color {
                group.color = color.clone();
            }
            group.color_offset = extra.color_offset.clone();
        }
    }
    for extra in &extras.tags {
        if let Some(tag) = outline.tags.iter_mut().find(|tag| tag.id == extra.id) {
            if let Some(color) = &extra.color {
                tag.color = color.clone();
            }
            // A name written in the markdown wins; the sidecar only fills in
            // tags the markdown could carry by id alone.
            if let Some(name) = extra.name.as_ref().filter(|_| tag.name == tag.id) {
                tag.name = name.clone();
            }
        } else if let Some(name) = &extra.name {
            let color = extra
                .color
                .clone()
                .unwrap_or_else(|| color_at(outline.tags.len()));
            outline.tags.push(Tag {
                id: extra.id.clone(),
                name: name.clone(),
                color,
            });
        }
    }
    for extra in &extras.notes {
        if let Some(note) = outline.notes.iter_mut().find(|note| note.id == extra.id) {
            note.created_at = extra.created_at.clone();
            note.updated_at = extra.updated_at.clone();
        }
    }
    for extra in &extras.tasks {
        if let Some(task) = outline.tasks.iter_mut().find(|task| task.id == extra.id) {
            task.due_date = extra.due_date.clone();
            task.graph_x = extra.graph_x;
            task.graph_y = extra.graph_y;
            task.completion_image = extra.completion_image.clone();
            task.created_at = extra.created_at.clone();
            task.completed_at = extra.completed_at.clone();
        }
    }
    outline.checklists = extras
        .checklists
        .iter()
        .filter(|checklist| !checklist.task_ids.is_empty())
        .cloned()
        .collect();
    outline.graph = extras.graph.clone();
}

/// Pull sidecar fields off an outline. The markdown serializer ignores these.
pub fn extract_extras(outline: &Outline) -> OutlineExtras {
    OutlineExtras {
        tasks: outline
            .tasks
            .iter()
            .filter(|task| {
                task.due_date.is_some()
                    || task.graph_x.is_some()
                    || task.graph_y.is_some()
                    || task.completion_image.is_some()
                    || !task.created_at.is_empty()
                    || task.completed_at.is_some()
            })
            .map(|task| TaskExtra {
                id: task.id.clone(),
                due_date: task.due_date.clone(),
                graph_x: task.graph_x,
                graph_y: task.graph_y,
                completion_image: task.completion_image.clone(),
                created_at: task.created_at.clone(),
                completed_at: task.completed_at.clone(),
            })
            .collect(),
        groups: outline
            .groups
            .iter()
            .map(|group| GroupExtra {
                id: group.id.clone(),
                graph_x: group.graph_x,
                graph_y: group.graph_y,
                color: Some(group.color.clone()),
                color_offset: group.color_offset.clone(),
            })
            .collect(),
        tags: outline
            .tags
            .iter()
            .map(|tag| TagExtra {
                id: tag.id.clone(),
                name: (tag.name != tag.id).then(|| tag.name.clone()),
                color: Some(tag.color.clone()),
            })
            .collect(),
        notes: outline
            .notes
            .iter()
            .filter(|note| !note.created_at.is_empty() || !note.updated_at.is_empty())
            .map(|note| NoteExtra {
                id: note.id.clone(),
                created_at: note.created_at.clone(),
                updated_at: note.updated_at.clone(),
            })
            .collect(),
        checklists: outline.checklists.clone(),
        graph: outline.graph.clone(),
    }
}

pub fn parse_extras(text: &str) -> Result<OutlineExtras, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Ok(OutlineExtras::default());
    }
    serde_json::from_str(trimmed).map_err(|error| error.to_string())
}

pub fn serialize_extras(extras: &OutlineExtras) -> String {
    serde_json::to_string_pretty(extras).unwrap_or_else(|_| "{}".to_string()) + "\n"
}

pub const EXTRAS_SUFFIX: &str = ".projentic.json";
/// Previous sidecar name. Still read when the new file is missing.
pub const LEGACY_EXTRAS_SUFFIX: &str = ".bpp.json";

fn extras_path_with(outline_path: &std::path::Path, suffix: &str) -> std::path::PathBuf {
    let mut name = outline_path
        .file_name()
        .map(|value| value.to_os_string())
        .unwrap_or_default();
    name.push(suffix);
    match outline_path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.join(name),
        _ => std::path::PathBuf::from(name),
    }
}

/// `notes.md` → `notes.md.projentic.json` in the same directory. Use this when writing.
pub fn extras_path(outline_path: &std::path::Path) -> std::path::PathBuf {
    extras_path_with(outline_path, EXTRAS_SUFFIX)
}

pub fn legacy_extras_path(outline_path: &std::path::Path) -> std::path::PathBuf {
    extras_path_with(outline_path, LEGACY_EXTRAS_SUFFIX)
}

/// Prefer the new sidecar. If it is missing and the old `.bpp.json` exists, copy
/// that file over once and return the new path; if the copy fails, return the old path.
pub fn resolve_extras_path(outline_path: &std::path::Path) -> std::path::PathBuf {
    let neu = extras_path(outline_path);
    if neu.is_file() {
        return neu;
    }
    let old = legacy_extras_path(outline_path);
    if old.is_file() {
        if let Some(parent) = neu.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if std::fs::copy(&old, &neu).is_ok() && neu.is_file() {
            return neu;
        }
        return old;
    }
    neu
}

/// True if this is a sidecar we should watch (new or legacy name).
pub fn is_extras_file_name(name: &str) -> bool {
    name.ends_with(EXTRAS_SUFFIX) || name.ends_with(LEGACY_EXTRAS_SUFFIX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extras_path_uses_the_new_suffix() {
        let path = extras_path(std::path::Path::new("notes.md"));
        assert!(path.to_string_lossy().ends_with("notes.md.projentic.json"));
        assert_eq!(
            legacy_extras_path(std::path::Path::new("notes.md")).to_string_lossy(),
            "notes.md.bpp.json"
        );
        assert!(is_extras_file_name("notes.md.projentic.json"));
        assert!(is_extras_file_name("notes.md.bpp.json"));
        assert!(!is_extras_file_name("notes.md"));
    }

    #[test]
    fn resolve_extras_path_copies_the_legacy_sidecar() {
        let dir = std::env::temp_dir().join(format!(
            "projentic-extras-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let md = dir.join("plan.md");
        let old = legacy_extras_path(&md);
        std::fs::write(&old, "{\"tasks\":[]}\n").unwrap();
        let resolved = resolve_extras_path(&md);
        assert_eq!(resolved, extras_path(&md));
        assert_eq!(
            std::fs::read_to_string(&resolved).unwrap().trim(),
            "{\"tasks\":[]}"
        );
        // A second resolve keeps the new file, even if we leave the old one.
        std::fs::write(&old, "{\"tasks\":[]}\n").unwrap();
        assert_eq!(resolve_extras_path(&md), extras_path(&md));
        assert!(std::fs::read_to_string(extras_path(&md))
            .unwrap()
            .contains("tasks"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn extras_ignore_legacy_pomodoro_fields() {
        let json = r#"{
            "pomodoro": {
                "phase": "work",
                "remainingSec": 1500,
                "running": true,
                "endsAt": 1,
                "workSessionsCompleted": 2,
                "linkedChecklistId": "t1"
            },
            "settings": {
                "pomodoro": {
                    "workMinutes": 25,
                    "shortBreakMinutes": 5,
                    "longBreakMinutes": 15,
                    "sessionsUntilLongBreak": 4
                }
            },
            "tasks": [
                {
                    "id": "t1",
                    "focusSeconds": 90,
                    "dueDate": "2026-12-01"
                }
            ]
        }"#;
        let extras = parse_extras(json).expect("old pomodoro fields must not fail deserialization");
        assert_eq!(extras.tasks.len(), 1);
        assert_eq!(extras.tasks[0].id, "t1");
        assert_eq!(extras.tasks[0].due_date.as_deref(), Some("2026-12-01"));
    }
}
