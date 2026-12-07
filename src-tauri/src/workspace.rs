//! Split the in-memory app into markdown files plus one atomic workspace file.
//! The workspace file holds settings, stories, and project bindings. Outline
//! text is read back from each project's markdown file.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use projentic_markdown::{parse_outline, serialize_outline};
use projentic_model::{
    apply_extras, extract_extras, extras_path, parse_extras, resolve_extras_path, serialize_extras,
    Checklist, ColorOffset, GraphPreferences, Group, KanbanColumn, Note, Outline, ProjectMode, Tag,
    Task, TaskStatus,
};
use projentic_store::write_atomically;
use serde_json::{json, Map, Value};

use crate::examples_directory;

/// Prefer the new name, then the old `BPP_*` name, so existing shells keep working.
pub(crate) fn env_or_legacy(new: &str, legacy: &str) -> Result<String, std::env::VarError> {
    std::env::var(new).or_else(|_| std::env::var(legacy))
}

pub const WORKSPACE_FILE_NAME: &str = "projentic-workspace.json";
pub const LEGACY_WORKSPACE_FILE_NAME: &str = "bpp-workspace.json";

pub fn workspace_directory() -> PathBuf {
    if let Ok(value) = env_or_legacy("PROJENTIC_WORKSPACE", "BPP_WORKSPACE") {
        let path = PathBuf::from(value);
        if path.is_dir() || fs::create_dir_all(&path).is_ok() {
            return path;
        }
    }
    if let Some(examples) = examples_directory() {
        if let Some(parent) = examples.parent() {
            let directory = parent.join("workspace");
            let _ = fs::create_dir_all(&directory);
            return directory;
        }
    }
    let directory = PathBuf::from("workspace");
    let _ = fs::create_dir_all(&directory);
    directory
}

fn workspace_file() -> PathBuf {
    let dir = workspace_directory();
    let neu = dir.join(WORKSPACE_FILE_NAME);
    if neu.is_file() {
        return neu;
    }
    let old = dir.join(LEGACY_WORKSPACE_FILE_NAME);
    if old.is_file() {
        if std::fs::copy(&old, &neu).is_ok() && neu.is_file() {
            return neu;
        }
        return old;
    }
    neu
}

pub fn load_workspace_payload() -> Result<Option<String>, String> {
    let file = workspace_file();
    if !file.is_file() {
        return Ok(None);
    }
    let text = fs::read_to_string(&file).map_err(|error| error.to_string())?;
    let saved: Value = serde_json::from_str(&text).map_err(|error| error.to_string())?;
    let mut state = saved;
    let mut projects = state
        .get("projects")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();
    let mut tasks = Vec::new();
    let mut groups = Vec::new();
    let mut notes = Vec::new();
    let mut tags = Vec::new();
    let mut checklists = Vec::new();
    for project in &mut projects {
        let Some(project_id) = project
            .get("id")
            .and_then(|value| value.as_str())
            .map(str::to_string)
        else {
            continue;
        };
        let Some(path) = project.get("sourcePath").and_then(|value| value.as_str()) else {
            continue;
        };
        if path.is_empty() || !Path::new(path).is_file() {
            continue;
        }
        let source = fs::read_to_string(path).map_err(|error| error.to_string())?;
        let mut outline = parse_outline(&source).map_err(|error| error.to_string())?;
        let sidecar = resolve_extras_path(Path::new(path));
        if sidecar.is_file() {
            if let Ok(extra_text) = fs::read_to_string(&sidecar) {
                if let Ok(extras) = parse_extras(&extra_text) {
                    apply_extras(&mut outline, &extras);
                }
            }
        }
        if let Some(object) = project.as_object_mut() {
            if !outline.preamble.trim().is_empty() {
                object.insert("description".to_string(), json!(outline.preamble));
            }
            match outline
                .exported_at
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
            {
                Some(exported) => {
                    object.insert("markdownExportedAt".to_string(), json!(exported));
                }
                None => {
                    object.remove("markdownExportedAt");
                }
            }
            match outline
                .version_note
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
            {
                Some(version) => {
                    object.insert("markdownVersion".to_string(), json!(version));
                }
                None => {
                    object.remove("markdownVersion");
                }
            }
            match outline.mode {
                Some(mode) => {
                    object.insert("markdownMode".to_string(), json!(mode.as_str()));
                }
                None => {
                    object.remove("markdownMode");
                }
            }
        }
        push_outline(
            &project_id,
            &outline,
            &mut tasks,
            &mut groups,
            &mut notes,
            &mut tags,
            &mut checklists,
        );
    }
    if let Some(object) = state.as_object_mut() {
        object.insert("projects".to_string(), Value::Array(projects));
        object.insert("tasks".to_string(), Value::Array(tasks));
        object.insert("groups".to_string(), Value::Array(groups));
        object.insert("notes".to_string(), Value::Array(notes));
        object.insert("tags".to_string(), Value::Array(tags));
        object.insert("customChecklists".to_string(), Value::Array(checklists));
        object.insert("version".to_string(), json!(16));
    }
    let wrapped = json!({ "state": state, "version": 0 });
    serde_json::to_string(&wrapped)
        .map(Some)
        .map_err(|error| error.to_string())
}

pub fn save_workspace_payload(
    payload: &str,
    expect: &mut dyn FnMut(&[u8]),
    cancel: &mut dyn FnMut(&[u8]),
) -> Result<Vec<PathBuf>, String> {
    let wrapped: Value = serde_json::from_str(payload).map_err(|error| error.to_string())?;
    let state = wrapped.get("state").cloned().unwrap_or(wrapped);
    let projects = state
        .get("projects")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();
    let mut written = Vec::new();
    let mut project_meta = Vec::new();
    for project in projects {
        let mut project = project;
        let Some(project_id) = project
            .get("id")
            .and_then(|value| value.as_str())
            .map(str::to_string)
        else {
            continue;
        };
        let path = project_path(&project, &project_id);
        if let Some(object) = project.as_object_mut() {
            object.insert("sourcePath".to_string(), json!(path.display().to_string()));
        }
        let outline = outline_for_project(&state, &project_id, &project);
        let markdown = serialize_outline(&outline);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        write_expected(&path, markdown.as_bytes(), expect, cancel)?;
        let sidecar = extras_path(&path);
        let extras = serialize_extras(&extract_extras(&outline));
        write_expected(&sidecar, extras.as_bytes(), expect, cancel)?;
        written.push(path);
        written.push(sidecar);
        project_meta.push(project);
    }
    let mut stored = match state.as_object() {
        Some(object) => object.clone(),
        None => Map::new(),
    };
    stored.insert("projects".to_string(), Value::Array(project_meta));
    stored.remove("tasks");
    stored.remove("groups");
    stored.remove("notes");
    stored.remove("tags");
    stored.remove("customChecklists");
    let text =
        serde_json::to_string_pretty(&Value::Object(stored)).map_err(|error| error.to_string())?;
    let file = workspace_file();
    write_expected(&file, text.as_bytes(), expect, cancel)?;
    written.push(file);
    Ok(written)
}

fn last_written() -> std::sync::MutexGuard<'static, HashMap<PathBuf, Vec<u8>>> {
    static LAST_WRITTEN: OnceLock<Mutex<HashMap<PathBuf, Vec<u8>>>> = OnceLock::new();
    LAST_WRITTEN
        .get_or_init(|| Mutex::new(HashMap::new()))
        .lock()
        .unwrap_or_else(|poison| poison.into_inner())
}

fn remember_written(path: &Path, bytes: &[u8]) {
    last_written().insert(path.to_path_buf(), bytes.to_vec());
}

fn bytes_match_last_write(path: &Path, bytes: &[u8]) -> bool {
    last_written().get(path).map(Vec::as_slice) == Some(bytes)
}

fn write_expected(
    path: &Path,
    bytes: &[u8],
    expect: &mut dyn FnMut(&[u8]),
    cancel: &mut dyn FnMut(&[u8]),
) -> Result<(), String> {
    if bytes_match_last_write(path, bytes) {
        return Ok(());
    }
    if let Ok(existing) = fs::read(path) {
        if existing == bytes {
            remember_written(path, bytes);
            return Ok(());
        }
    }
    expect(bytes);
    if let Err(error) = write_atomically(path, bytes) {
        cancel(bytes);
        return Err(error.to_string());
    }
    remember_written(path, bytes);
    Ok(())
}

pub fn bound_source_paths() -> Vec<PathBuf> {
    let Ok(text) = fs::read_to_string(workspace_file()) else {
        return Vec::new();
    };
    let Ok(value) = serde_json::from_str::<Value>(&text) else {
        return Vec::new();
    };
    value
        .get("projects")
        .and_then(|item| item.as_array())
        .into_iter()
        .flatten()
        .filter_map(|project| project.get("sourcePath").and_then(|item| item.as_str()))
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
        .collect()
}

fn project_path(project: &Value, project_id: &str) -> PathBuf {
    if let Some(path) = project.get("sourcePath").and_then(|value| value.as_str()) {
        if !path.is_empty() {
            return PathBuf::from(path);
        }
    }
    let name = project
        .get("name")
        .and_then(|value| value.as_str())
        .unwrap_or("project");
    let mut slug = String::new();
    for character in name.chars() {
        if character.is_ascii_alphanumeric() {
            slug.push(character.to_ascii_lowercase());
        } else if !slug.ends_with('-') {
            slug.push('-');
        }
    }
    let slug = slug.trim_matches('-');
    let slug = if slug.is_empty() { "project" } else { slug };
    workspace_directory()
        .join("projects")
        .join(format!("{slug}-{project_id}.md"))
}

fn outline_for_project(state: &Value, project_id: &str, project: &Value) -> Outline {
    let name = project
        .get("name")
        .and_then(|value| value.as_str())
        .unwrap_or("Untitled")
        .to_string();
    Outline {
        project_name: name,
        exported_at: nonempty_str(project.get("markdownExportedAt")),
        version_note: nonempty_str(project.get("markdownVersion")),
        mode: project
            .get("markdownMode")
            .and_then(|value| value.as_str())
            .and_then(ProjectMode::parse),
        preamble: project
            .get("description")
            .and_then(|value| value.as_str())
            .unwrap_or("")
            .to_string(),
        groups: array_of(state, "groups")
            .filter(|value| owned_by(value, project_id))
            .filter_map(group_from_json)
            .collect(),
        tags: array_of(state, "tags")
            .filter(|value| owned_by(value, project_id))
            .filter_map(tag_from_json)
            .collect(),
        tasks: array_of(state, "tasks")
            .filter(|value| owned_by(value, project_id))
            .filter_map(task_from_json)
            .collect(),
        notes: array_of(state, "notes")
            .filter(|value| owned_by(value, project_id))
            .filter_map(note_from_json)
            .collect(),
        flow: None,
        checklists: array_of(state, "customChecklists")
            .filter(|value| owned_by(value, project_id))
            .filter_map(checklist_from_json)
            .collect(),
        graph: graph_from_settings(state),
    }
}

fn graph_from_settings(state: &Value) -> GraphPreferences {
    let mut graph = GraphPreferences::default();
    let Some(settings) = state.get("settings") else {
        return graph;
    };
    if let Some(value) = settings.get("graphLayout").and_then(|item| item.as_str()) {
        graph.layout = value.to_string();
    }
    if let Some(value) = settings.get("graphGrow").and_then(|item| item.as_str()) {
        graph.grow = value.to_string();
    }
    if let Some(value) = settings
        .get("graphLockOnMove")
        .and_then(|item| item.as_bool())
    {
        graph.lock_on_move = value;
    }
    if let Some(value) = settings
        .get("graphEdgeWidth")
        .and_then(|item| item.as_i64())
    {
        graph.edge_width = value as i32;
    }
    if let Some(value) = settings.get("graphEdgeFade").and_then(|item| item.as_i64()) {
        graph.edge_fade = value as i32;
    }
    if let Some(value) = settings
        .get("graphEdgeGroupColor")
        .and_then(|item| item.as_bool())
    {
        graph.edge_group_color = value;
    }
    if let Some(forces) = settings.get("graphForces") {
        if let Some(value) = forces.get("push").and_then(|item| item.as_i64()) {
            graph.push = value as i32;
        }
        if let Some(value) = forces.get("pull").and_then(|item| item.as_i64()) {
            graph.pull = value as i32;
        }
        if let Some(value) = forces.get("spacing").and_then(|item| item.as_i64()) {
            graph.spacing = value as i32;
        }
        if let Some(value) = forces.get("center").and_then(|item| item.as_i64()) {
            graph.center = value as i32;
        }
        if let Some(value) = forces.get("flow").and_then(|item| item.as_i64()) {
            graph.flow = value as i32;
        }
        if let Some(value) = forces.get("mult").and_then(|item| item.as_i64()) {
            graph.mult = value as i32;
        }
    }
    if let Some(jostle) = settings.get("graphJostle") {
        if let Some(value) = jostle.get("kick").and_then(|item| item.as_i64()) {
            graph.jostle_kick = value as i32;
        }
        if let Some(value) = jostle.get("dir").and_then(|item| item.as_str()) {
            graph.jostle_dir = value.to_string();
        }
    }
    if let Some(value) = settings
        .get("graphViewLayer")
        .and_then(|item| item.as_i64())
    {
        graph.view_layer = value as i32;
    }
    if let Some(value) = settings
        .get("graphDepthReachBack")
        .and_then(|item| item.as_i64())
    {
        graph.depth_reach_back = value as i32;
    }
    if let Some(value) = settings
        .get("graphDepthReachAhead")
        .and_then(|item| item.as_i64())
    {
        graph.depth_reach_ahead = value as i32;
    }
    graph
}

fn array_of<'a>(state: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    state
        .get(key)
        .and_then(|value| value.as_array())
        .into_iter()
        .flatten()
}

fn nonempty_str(value: Option<&Value>) -> Option<String> {
    value
        .and_then(|item| item.as_str())
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
}

fn owned_by(value: &Value, project_id: &str) -> bool {
    value.get("projectId").and_then(|item| item.as_str()) == Some(project_id)
}

fn group_from_json(value: &Value) -> Option<Group> {
    Some(Group {
        id: value.get("id")?.as_str()?.to_string(),
        name: value
            .get("name")
            .and_then(|item| item.as_str())
            .unwrap_or("Group")
            .to_string(),
        parent_id: value
            .get("parentId")
            .and_then(|item| item.as_str())
            .map(str::to_string),
        color: value
            .get("color")
            .and_then(|item| item.as_str())
            .unwrap_or("#8fa3b8")
            .to_string(),
        body: value
            .get("body")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        depends_on_ids: string_list(value.get("dependsOnIds")),
        order: value
            .get("order")
            .and_then(|item| item.as_u64())
            .unwrap_or(0) as u32,
        graph_x: value.get("graphX").and_then(|item| item.as_f64()),
        graph_y: value.get("graphY").and_then(|item| item.as_f64()),
        color_offset: value.get("colorOffset").and_then(color_offset_from_json),
    })
}

fn tag_from_json(value: &Value) -> Option<Tag> {
    Some(Tag {
        id: value.get("id")?.as_str()?.to_string(),
        name: value
            .get("name")
            .and_then(|item| item.as_str())
            .unwrap_or("tag")
            .to_string(),
        color: value
            .get("color")
            .and_then(|item| item.as_str())
            .unwrap_or("#8fa3b8")
            .to_string(),
    })
}

fn task_from_json(value: &Value) -> Option<Task> {
    let status = match value.get("status").and_then(|item| item.as_str()) {
        Some("completed") | Some("done") => TaskStatus::Completed,
        _ => TaskStatus::Active,
    };
    let kanban_column = match value.get("kanbanColumn").and_then(|item| item.as_str()) {
        Some("done") => KanbanColumn::Done,
        Some("in_progress") => KanbanColumn::InProgress,
        _ if status == TaskStatus::Completed => KanbanColumn::Done,
        _ => KanbanColumn::Todo,
    };
    Some(Task {
        id: value.get("id")?.as_str()?.to_string(),
        name: value
            .get("name")
            .and_then(|item| item.as_str())
            .unwrap_or("Task")
            .to_string(),
        description: value
            .get("description")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        status,
        kanban_column,
        tag_ids: string_list(value.get("tagIds")),
        group_id: value
            .get("groupId")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        depends_on_ids: string_list(value.get("dependsOnIds")),
        utilize_ids: string_list(value.get("utilizeIds")),
        may_utilize_ids: string_list(value.get("mayUtilizeIds")),
        order: value
            .get("order")
            .and_then(|item| item.as_u64())
            .unwrap_or(0) as u32,
        due_date: value
            .get("dueDate")
            .and_then(|item| item.as_str())
            .map(str::to_string),
        graph_x: value.get("graphX").and_then(|item| item.as_f64()),
        graph_y: value.get("graphY").and_then(|item| item.as_f64()),
        completion_image: value
            .get("completionImage")
            .and_then(|item| item.as_str())
            .map(str::to_string),
        created_at: value
            .get("createdAt")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        completed_at: value
            .get("completedAt")
            .and_then(|item| item.as_str())
            .map(str::to_string),
    })
}

fn color_offset_from_json(value: &Value) -> Option<ColorOffset> {
    Some(ColorOffset {
        h: value.get("h")?.as_f64()?,
        s: value.get("s")?.as_f64()?,
        l: value.get("l")?.as_f64()?,
    })
}

fn note_from_json(value: &Value) -> Option<Note> {
    Some(Note {
        id: value.get("id")?.as_str()?.to_string(),
        title: value
            .get("title")
            .and_then(|item| item.as_str())
            .unwrap_or("Note")
            .to_string(),
        content: value
            .get("content")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        task_ids: string_list(value.get("taskIds")),
        group_ids: string_list(value.get("groupIds")),
        tag_ids: string_list(value.get("tagIds")),
        created_at: value
            .get("createdAt")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        updated_at: value
            .get("updatedAt")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
    })
}

fn checklist_from_json(value: &Value) -> Option<Checklist> {
    Some(Checklist {
        id: value.get("id")?.as_str()?.to_string(),
        name: value
            .get("name")
            .and_then(|item| item.as_str())
            .unwrap_or("Checklist")
            .to_string(),
        task_ids: string_list(value.get("taskIds")),
        created_at: value
            .get("createdAt")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
        updated_at: value
            .get("updatedAt")
            .and_then(|item| item.as_str())
            .unwrap_or("")
            .to_string(),
    })
}

fn string_list(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(|item| item.as_array())
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default()
}

fn push_outline(
    project_id: &str,
    outline: &Outline,
    tasks: &mut Vec<Value>,
    groups: &mut Vec<Value>,
    notes: &mut Vec<Value>,
    tags: &mut Vec<Value>,
    checklists: &mut Vec<Value>,
) {
    for group in &outline.groups {
        groups.push(json!({
            "id": group.id,
            "projectId": project_id,
            "name": group.name,
            "parentId": group.parent_id,
            "color": group.color,
            "body": group.body,
            "dependsOnIds": group.depends_on_ids,
            "order": group.order,
            "graphX": group.graph_x,
            "graphY": group.graph_y,
            "colorOffset": group.color_offset.as_ref().map(|offset| json!({
                "h": offset.h,
                "s": offset.s,
                "l": offset.l,
            })),
        }));
    }
    for task in &outline.tasks {
        tasks.push(json!({
            "id": task.id,
            "projectId": project_id,
            "name": task.name,
            "description": task.description,
            "status": match task.status { TaskStatus::Completed => "completed", TaskStatus::Active => "active" },
            "kanbanColumn": match task.kanban_column {
                KanbanColumn::Done => "done",
                KanbanColumn::InProgress => "in_progress",
                KanbanColumn::Todo => "todo",
            },
            "tagIds": task.tag_ids,
            "groupId": task.group_id,
            "dependsOnIds": task.depends_on_ids,
            "utilizeIds": task.utilize_ids,
            "mayUtilizeIds": task.may_utilize_ids,
            "order": task.order,
            "dueDate": task.due_date,
            "graphX": task.graph_x,
            "graphY": task.graph_y,
            "createdAt": task.created_at,
            "completedAt": task.completed_at,
            "completionImage": task.completion_image,
        }));
    }
    for note in &outline.notes {
        notes.push(json!({
            "id": note.id,
            "projectId": project_id,
            "title": note.title,
            "content": note.content,
            "taskIds": note.task_ids,
            "groupIds": note.group_ids,
            "tagIds": note.tag_ids,
            "createdAt": note.created_at,
            "updatedAt": note.updated_at,
        }));
    }
    for tag in &outline.tags {
        tags.push(json!({
            "id": tag.id,
            "projectId": project_id,
            "name": tag.name,
            "color": tag.color,
        }));
    }
    for checklist in &outline.checklists {
        checklists.push(json!({
            "id": checklist.id,
            "projectId": project_id,
            "name": checklist.name,
            "taskIds": checklist.task_ids,
            "createdAt": checklist.created_at,
            "updatedAt": checklist.updated_at,
        }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with_workspace<T>(dir: &std::path::Path, body: impl FnOnce() -> T) -> T {
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = LOCK.lock().unwrap_or_else(|poison| poison.into_inner());
        std::env::set_var("PROJENTIC_WORKSPACE", dir);
        let result = body();
        std::env::remove_var("PROJENTIC_WORKSPACE");
        std::env::remove_var("BPP_WORKSPACE");
        result
    }

    #[test]
    fn workspace_round_trip_rebuilds_outline_from_markdown_and_sidecar() {
        let dir = std::env::temp_dir().join(format!(
            "projentic-ws-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let payload = r##"{"state":{"version":16,"projects":[{"id":"p1","name":"Demo","description":"intro","sourcePath":""}],"tasks":[{"id":"t_paint","projectId":"p1","name":"Paint","description":"body","status":"active","kanbanColumn":"in_progress","tagIds":["tag_red"],"groupId":"g_art","dependsOnIds":[],"utilizeIds":[],"mayUtilizeIds":[],"order":0,"dueDate":"2026-12-01","graphX":12.5,"graphY":8,"completionImage":"data:image/png;base64,qq","focusSeconds":90,"createdAt":"2026-01-01T00:00:00Z","completedAt":null}],"groups":[{"id":"g_art","projectId":"p1","name":"Art","parentId":null,"color":"#112233","body":"","dependsOnIds":[],"order":0,"colorOffset":{"h":4,"s":-2,"l":1}}],"notes":[{"id":"n_hello","projectId":"p1","title":"Note","content":"hello","taskIds":[],"groupIds":[],"tagIds":[],"createdAt":"2026-01-02T00:00:00Z","updatedAt":"2026-01-03T00:00:00Z"}],"tags":[{"id":"tag_red","projectId":"p1","name":"red","color":"#ff0000"}],"customChecklists":[{"id":"cl1","projectId":"p1","name":"List","taskIds":["t_paint"],"createdAt":"c","updatedAt":"u"}],"settings":{"theme":"light","graphForces":{"push":40,"pull":6,"spacing":15,"center":1,"flow":50,"mult":1}},"stories":[{"id":"s1","name":"Tale"}],"activeProjectId":"p1"},"version":0}"##;
        let loaded = with_workspace(&dir, || {
            save_workspace_payload(payload, &mut |_| {}, &mut |_| {}).unwrap();
            load_workspace_payload().unwrap().unwrap()
        });
        let value: Value = serde_json::from_str(&loaded).unwrap();
        let state = &value["state"];
        assert_eq!(state["tasks"][0]["name"], "Paint");
        assert_eq!(state["tasks"][0]["dueDate"], "2026-12-01");
        assert_eq!(state["tasks"][0]["graphX"], 12.5);
        assert_eq!(
            state["tasks"][0]["completionImage"],
            "data:image/png;base64,qq"
        );
        assert_eq!(state["tasks"][0]["kanbanColumn"], "in_progress");
        assert_eq!(state["tasks"][0]["createdAt"], "2026-01-01T00:00:00Z");
        assert_eq!(state["groups"][0]["color"], "#112233");
        assert_eq!(state["groups"][0]["colorOffset"]["h"], 4.0);
        assert_eq!(state["notes"][0]["content"], "hello");
        assert_eq!(state["notes"][0]["createdAt"], "2026-01-02T00:00:00Z");
        assert_eq!(state["tags"][0]["color"], "#ff0000");
        assert_eq!(state["customChecklists"][0]["name"], "List");
        assert_eq!(state["stories"][0]["name"], "Tale");
        assert_eq!(state["settings"]["theme"], "light");
        assert_eq!(state["settings"]["graphForces"]["push"], 40);
        let path = state["projects"][0]["sourcePath"].as_str().unwrap();
        let markdown = fs::read_to_string(path).unwrap();
        assert!(markdown.contains("Paint"));
        assert!(!markdown.contains("2026-12-01"));
        assert!(!markdown.contains("base64"));
        assert!(!markdown.contains("#112233"));
        let _ = fs::remove_dir_all(&dir);
    }

    fn ids(state: &Value, key: &str) -> Vec<String> {
        let mut out: Vec<String> = state[key]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| item["id"].as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        out.sort();
        out
    }

    fn project_files(dir: &std::path::Path) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = fs::read_dir(dir.join("projects"))
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .map(|path| {
                (
                    path.file_name().unwrap().to_string_lossy().to_string(),
                    fs::read_to_string(&path).unwrap(),
                )
            })
            .collect();
        out.sort();
        // The sidecar lists rows in store order and a reload puts them in md
        // order; compare it by id. The md itself must match byte for byte.
        for (file, text) in out.iter_mut() {
            if file.ends_with(".projentic.json") || file.ends_with(".bpp.json") {
                let mut value: Value = serde_json::from_str(text).unwrap();
                if let Some(object) = value.as_object_mut() {
                    for rows in object.values_mut().filter_map(Value::as_array_mut) {
                        rows.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
                    }
                }
                *text = serde_json::to_string_pretty(&value).unwrap();
            }
        }
        out
    }

    /// Workspace payloads the UI undo test dumps after undo/redo (npm test with
    /// PROJENTIC_UNDO_FIXTURE_DIR). Saving them through the real Rust path, loading,
    /// and saving again must keep every id and every byte of md + sidecar.
    #[test]
    fn undo_states_survive_save_and_reload_byte_stable() {
        let fixtures = env_or_legacy("PROJENTIC_UNDO_FIXTURE_DIR", "BPP_UNDO_FIXTURE_DIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|_| {
                std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/undo")
            });
        let mut paths: Vec<_> = fs::read_dir(&fixtures)
            .expect("undo fixtures")
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
            .collect();
        paths.sort();
        assert!(
            paths.len() >= 4,
            "expected undo fixtures in {}",
            fixtures.display()
        );
        for path in paths {
            let mut payload: Value =
                serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
            // Keep writes inside the temp workspace.
            for project in payload["state"]["projects"].as_array_mut().unwrap() {
                project["sourcePath"] = json!("");
            }
            let input = payload["state"].clone();
            let dir = std::env::temp_dir().join(format!(
                "projentic-undo-{}-{}",
                std::process::id(),
                path.file_stem().unwrap().to_string_lossy()
            ));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            let (first, second, loaded) = with_workspace(&dir, || {
                save_workspace_payload(&payload.to_string(), &mut |_| {}, &mut |_| {}).unwrap();
                let first = project_files(&dir);
                let loaded = load_workspace_payload().unwrap().unwrap();
                save_workspace_payload(&loaded, &mut |_| {}, &mut |_| {}).unwrap();
                (first, project_files(&dir), loaded)
            });
            let name = path.display();
            assert!(!first.is_empty(), "{name}: wrote project files");
            assert_eq!(
                first, second,
                "{name}: md + sidecar changed on reload and resave"
            );
            let state = serde_json::from_str::<Value>(&loaded).unwrap()["state"].clone();
            for key in ["tasks", "groups", "tags", "notes", "customChecklists"] {
                assert_eq!(ids(&state, key), ids(&input, key), "{name}: {key} ids");
            }
            for task in input["tasks"].as_array().unwrap() {
                let back = state["tasks"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|t| t["id"] == task["id"])
                    .unwrap();
                for field in [
                    "name",
                    "groupId",
                    "tagIds",
                    "dependsOnIds",
                    "utilizeIds",
                    "mayUtilizeIds",
                    "status",
                ] {
                    assert_eq!(
                        back[field], task[field],
                        "{name}: task {} {field}",
                        task["id"]
                    );
                }
            }
            for tag in input["tags"].as_array().unwrap() {
                let back = state["tags"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|t| t["id"] == tag["id"])
                    .unwrap();
                assert_eq!(back["name"], tag["name"], "{name}: tag name");
            }
            let _ = fs::remove_dir_all(&dir);
        }
    }

    #[test]
    fn workspace_loads_legacy_pomodoro_fields() {
        let dir = std::env::temp_dir().join(format!(
            "projentic-ws-pomo-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let payload = r##"{"state":{"version":16,"projects":[{"id":"p1","name":"Demo","description":"intro","sourcePath":""}],"tasks":[{"id":"t_paint","projectId":"p1","name":"Paint","description":"body","status":"active","kanbanColumn":"todo","tagIds":[],"groupId":"g_art","dependsOnIds":[],"utilizeIds":[],"mayUtilizeIds":[],"order":0,"focusSeconds":90,"createdAt":"2026-01-01T00:00:00Z"}],"groups":[{"id":"g_art","projectId":"p1","name":"Art","parentId":null,"color":"#112233","body":"","dependsOnIds":[],"order":0}],"notes":[],"tags":[],"customChecklists":[],"settings":{"theme":"light","pomodoro":{"workMinutes":25,"shortBreakMinutes":5,"longBreakMinutes":15,"sessionsUntilLongBreak":4}},"pomodoro":{"phase":"work","remainingSec":1500,"running":false,"endsAt":null,"workSessionsCompleted":0,"linkedChecklistId":null},"activeProjectId":"p1"},"version":0}"##;
        let loaded = with_workspace(&dir, || {
            save_workspace_payload(payload, &mut |_| {}, &mut |_| {}).unwrap();
            load_workspace_payload().unwrap().unwrap()
        });
        let value: Value = serde_json::from_str(&loaded).unwrap();
        let state = &value["state"];
        assert_eq!(state["tasks"][0]["name"], "Paint");
        assert_eq!(state["settings"]["theme"], "light");
        assert_eq!(state["activeProjectId"], "p1");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn from_triangle_group_prose_survives_workspace_save() {
        let source = fs::read_to_string(
            examples_directory()
                .expect("examples")
                .join("from-triangle.md"),
        )
        .unwrap();
        let outline = parse_outline(&source).unwrap();
        let groups: Vec<Value> = outline
            .groups
            .iter()
            .map(|group| {
                json!({
                    "id": group.id,
                    "projectId": "p_tri",
                    "name": group.name,
                    "parentId": group.parent_id,
                    "color": group.color,
                    "body": group.body,
                    "dependsOnIds": group.depends_on_ids,
                    "order": group.order,
                })
            })
            .collect();
        let tasks: Vec<Value> = outline
            .tasks
            .iter()
            .map(|task| {
                json!({
                    "id": task.id,
                    "projectId": "p_tri",
                    "name": task.name,
                    "description": task.description,
                    "status": if task.status == TaskStatus::Completed { "completed" } else { "active" },
                    "kanbanColumn": match task.kanban_column {
                        KanbanColumn::Done => "done",
                        KanbanColumn::InProgress => "in_progress",
                        KanbanColumn::Todo => "todo",
                    },
                    "tagIds": task.tag_ids,
                    "groupId": task.group_id,
                    "dependsOnIds": task.depends_on_ids,
                    "utilizeIds": task.utilize_ids,
                    "mayUtilizeIds": task.may_utilize_ids,
                    "order": task.order,
                })
            })
            .collect();
        let notes: Vec<Value> = outline
            .notes
            .iter()
            .map(|note| {
                json!({
                    "id": note.id,
                    "projectId": "p_tri",
                    "title": note.title,
                    "content": note.content,
                    "taskIds": note.task_ids,
                    "groupIds": note.group_ids,
                    "tagIds": note.tag_ids,
                })
            })
            .collect();
        let tags: Vec<Value> = outline
            .tags
            .iter()
            .map(|tag| json!({ "id": tag.id, "projectId": "p_tri", "name": tag.name, "color": tag.color }))
            .collect();
        let payload = json!({
            "state": {
                "projects": [{
                    "id": "p_tri",
                    "name": outline.project_name,
                    "description": outline.preamble,
                    "markdownExportedAt": outline.exported_at,
                    "markdownVersion": outline.version_note,
                    "sourcePath": ""
                }],
                "groups": groups,
                "tasks": tasks,
                "notes": notes,
                "tags": tags,
            }
        });
        let dir = std::env::temp_dir().join(format!(
            "projentic-tri-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let text = serde_json::to_string(&payload).unwrap();
        let (markdown, loaded) = with_workspace(&dir, || {
            save_workspace_payload(&text, &mut |_| {}, &mut |_| {}).unwrap();
            let first = load_workspace_payload().unwrap().unwrap();
            save_workspace_payload(&first, &mut |_| {}, &mut |_| {}).unwrap();
            let path = workspace_directory().join("projects");
            let written = fs::read_dir(&path)
                .unwrap()
                .find_map(|entry| {
                    let entry = entry.unwrap();
                    let name = entry.file_name();
                    let name = name.to_string_lossy();
                    if name.ends_with(".md") {
                        Some(fs::read_to_string(entry.path()).unwrap())
                    } else {
                        None
                    }
                })
                .unwrap();
            (written, load_workspace_payload().unwrap().unwrap())
        });
        assert!(markdown.contains("Start with what you have."));
        assert!(markdown.contains("Get off `gl_VertexIndex` hardcoding."));
        assert!(markdown.contains("_Version: 0.6 · testable paint loop (Ruks order)_"));
        assert!(markdown.contains("_Exported: 2026-09-04T21:38:00.000Z_"));
        assert!(markdown.contains("Read top to bottom."));
        let value: Value = serde_json::from_str(&loaded).unwrap();
        let groups = value["state"]["groups"].as_array().unwrap();
        let open = groups
            .iter()
            .find(|group| group["id"] == "g_bpeopen")
            .unwrap();
        assert_eq!(open["body"], "Start with what you have.");
        assert_eq!(
            value["state"]["projects"][0]["markdownVersion"],
            "0.6 · testable paint loop (Ruks order)"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unchanged_workspace_files_are_not_rewritten() {
        let dir = std::env::temp_dir().join(format!(
            "projentic-skip-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let payload = r##"{"state":{"version":16,"projects":[{"id":"p1","name":"Demo","description":"intro","sourcePath":""}],"tasks":[{"id":"t_paint","projectId":"p1","name":"Paint","description":"body","status":"active","kanbanColumn":"todo","tagIds":[],"groupId":"g_art","dependsOnIds":[],"utilizeIds":[],"mayUtilizeIds":[],"order":0,"createdAt":"2026-01-01T00:00:00Z"}],"groups":[{"id":"g_art","projectId":"p1","name":"Art","parentId":null,"color":"#112233","body":"","dependsOnIds":[],"order":0}],"notes":[],"tags":[],"customChecklists":[],"settings":{"theme":"light"},"activeProjectId":"p1"},"version":0}"##;
        with_workspace(&dir, || {
            let mut expects = 0usize;
            save_workspace_payload(payload, &mut |_| expects += 1, &mut |_| {}).unwrap();
            assert!(
                expects >= 3,
                "first save writes markdown, sidecar, and workspace json, got {expects}"
            );

            expects = 0;
            save_workspace_payload(payload, &mut |_| expects += 1, &mut |_| {}).unwrap();
            assert_eq!(expects, 0, "last-written bytes should skip a second save");

            last_written().clear();
            expects = 0;
            save_workspace_payload(payload, &mut |_| expects += 1, &mut |_| {}).unwrap();
            assert_eq!(expects, 0, "bytes already on disk should skip the write");
        });
        let _ = fs::remove_dir_all(&dir);
    }
}
