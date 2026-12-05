//! Domain types for a BPP outline.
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

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub color: String,
    /// Prose that sits on the group itself, before its tasks. Empty in the
    /// sample outlines. Preserved so a save does not drop it.
    pub body: String,
    pub depends_on_ids: Vec<String>,
    pub order: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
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
}

/// One outline document. This is the in-memory shape of a `bpmanager-outline v2`
/// file, plus the unused [`FlowProgram`] slot.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outline {
    pub project_name: String,
    pub exported_at: Option<String>,
    /// Text inside `_Version: …_`, when the file has one.
    pub version_note: Option<String>,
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
