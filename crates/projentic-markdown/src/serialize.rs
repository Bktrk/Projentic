use std::collections::HashMap;

use projentic_model::{KanbanColumn, Outline, Task, TaskStatus};

/// Serialize an outline to `bpmanager-outline v2`.
///
/// The writer is deterministic: the same document always produces the same
/// bytes. A second parse of those bytes equals the document that was written,
/// aside from [`projentic_model::Outline::flow`], which this dialect does not store.
pub fn serialize_outline(outline: &Outline) -> String {
    let title = {
        let trimmed = outline.project_name.trim();
        if trimmed.is_empty() {
            "Untitled"
        } else {
            trimmed
        }
    };

    let mut lines: Vec<String> = vec![format!("# {title}"), String::new()];
    if let Some(exported_at) = outline
        .exported_at
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        lines.push(format!("_Exported: {exported_at}_"));
    }
    lines.push("_Format: bpmanager-outline v2_".to_string());
    if let Some(version_note) = outline
        .version_note
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        lines.push(format!("_Version: {version_note}_"));
    }
    if let Some(mode) = outline.mode {
        lines.push(format!("_Mode: {}_", mode.as_str()));
    }
    lines.push(String::new());
    if !outline.preamble.trim().is_empty() {
        lines.push(outline.preamble.trim().to_string());
        lines.push(String::new());
    }

    let tags_by_id: HashMap<&str, &str> = outline
        .tags
        .iter()
        .map(|tag| (tag.id.as_str(), tag.name.as_str()))
        .collect();

    let mut groups = outline.groups.clone();
    groups.sort_by_key(|group| group.order);
    let mut tasks_by_group: HashMap<&str, Vec<&Task>> = HashMap::new();
    for task in &outline.tasks {
        tasks_by_group
            .entry(task.group_id.as_str())
            .or_default()
            .push(task);
    }
    for list in tasks_by_group.values_mut() {
        list.sort_by_key(|task| task.order);
    }

    let roots: Vec<_> = groups
        .iter()
        .filter(|group| group.parent_id.is_none())
        .collect();
    let mut children: HashMap<&str, Vec<&projentic_model::Group>> = HashMap::new();
    for group in &groups {
        if let Some(parent_id) = group.parent_id.as_deref() {
            children.entry(parent_id).or_default().push(group);
        }
    }
    for list in children.values_mut() {
        list.sort_by_key(|group| group.order);
    }

    if roots.is_empty() && !outline.tasks.is_empty() {
        lines.push("## Tasks `g_imported`".to_string());
        lines.push(String::new());
        render_tasks(
            &mut lines,
            tasks_by_group.get("").map(Vec::as_slice).unwrap_or(&[]),
            2,
            &tags_by_id,
        );
        // Tasks whose group id is missing still need a home. The original
        // writer used `_none` only as a bucket key for tasks with an empty
        // group id. Anything else is written under its own group above.
        let orphans: Vec<&Task> = outline
            .tasks
            .iter()
            .filter(|task| !groups.iter().any(|group| group.id == task.group_id))
            .collect();
        render_tasks(&mut lines, &orphans, 2, &tags_by_id);
    } else {
        for group in roots {
            render_group(
                group,
                2,
                &mut lines,
                &children,
                &tasks_by_group,
                &tags_by_id,
            );
        }
    }

    let notes: Vec<_> = outline
        .notes
        .iter()
        .filter(|note| !note.title.trim().is_empty() || !note.content.trim().is_empty())
        .collect();
    if !notes.is_empty() {
        lines.push("## Notes".to_string());
        lines.push(String::new());
        for note in notes {
            let title = {
                let trimmed = note.title.trim();
                if trimmed.is_empty() {
                    "Untitled note"
                } else {
                    trimmed
                }
            };
            let id_part = if note.id.trim().is_empty() {
                String::new()
            } else {
                format!(" `{}`", note.id.trim())
            };
            lines.push(format!("### {title}{id_part}"));
            lines.push(String::new());
            let content = note.content.trim();
            if !content.is_empty() {
                lines.push(content.to_string());
                lines.push(String::new());
            }
            let mut link_lines = Vec::new();
            push_link(&mut link_lines, "Linked groups", &note.group_ids);
            push_link(&mut link_lines, "Linked tasks", &note.task_ids);
            push_link(&mut link_lines, "Linked tags", &note.tag_ids);
            if !link_lines.is_empty() {
                lines.extend(link_lines);
                lines.push(String::new());
            }
        }
    }

    format!("{}\n", lines.join("\n").trim())
}

fn render_group(
    group: &projentic_model::Group,
    depth: usize,
    lines: &mut Vec<String>,
    children: &HashMap<&str, Vec<&projentic_model::Group>>,
    tasks_by_group: &HashMap<&str, Vec<&Task>>,
    tags_by_id: &HashMap<&str, &str>,
) {
    let heading = "#".repeat(depth.min(6));
    let id_part = if group.id.trim().is_empty() {
        String::new()
    } else {
        format!(" `{}`", group.id.trim())
    };
    lines.push(format!("{heading} {}{id_part}", group.name.trim()));
    lines.push(String::new());
    let body = group.body.trim();
    if !body.is_empty() {
        lines.push(body.to_string());
        lines.push(String::new());
    }
    let mut edge_lines = Vec::new();
    push_edge(&mut edge_lines, "Depends", &group.depends_on_ids);
    if !edge_lines.is_empty() {
        lines.extend(edge_lines);
        lines.push(String::new());
    }
    let tasks = tasks_by_group
        .get(group.id.as_str())
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    render_tasks(lines, tasks, depth, tags_by_id);
    if let Some(nested) = children.get(group.id.as_str()) {
        for child in nested {
            render_group(
                child,
                depth + 1,
                lines,
                children,
                tasks_by_group,
                tags_by_id,
            );
        }
    }
}

fn render_tasks(
    lines: &mut Vec<String>,
    tasks: &[&Task],
    depth: usize,
    tags_by_id: &HashMap<&str, &str>,
) {
    for task in tasks {
        let heading = "#".repeat((depth + 1).min(6));
        let status = status_token(task);
        let tag_names: Vec<&str> = task
            .tag_ids
            .iter()
            .filter_map(|id| tags_by_id.get(id.as_str()).copied())
            .collect();
        let tag_part = if tag_names.is_empty() {
            String::new()
        } else {
            let rendered = tag_names
                .iter()
                .map(|name| format!("`{name}`"))
                .collect::<Vec<_>>()
                .join(" · ");
            format!(" · {rendered}")
        };
        let id_part = if task.id.trim().is_empty() {
            String::new()
        } else {
            format!(" `{}`", task.id.trim())
        };
        lines.push(format!(
            "{heading} {} `{status}`{tag_part}{id_part}",
            task.name.trim()
        ));
        lines.push(String::new());
        let description = task.description.trim();
        if !description.is_empty() {
            lines.push(description.to_string());
            lines.push(String::new());
        }
        if !task.tag_ids.is_empty() {
            lines.push(format!("_Tags: {}_", task.tag_ids.join(", ")));
            lines.push(String::new());
        }
        let mut edge_lines = Vec::new();
        push_edge(&mut edge_lines, "Depends", &task.depends_on_ids);
        push_edge(&mut edge_lines, "Uses", &task.utilize_ids);
        push_edge(&mut edge_lines, "May use", &task.may_utilize_ids);
        if !edge_lines.is_empty() {
            lines.extend(edge_lines);
            lines.push(String::new());
        }
    }
}

fn status_token(task: &Task) -> &'static str {
    if task.status == TaskStatus::Completed {
        "done"
    } else if task.kanban_column == KanbanColumn::InProgress {
        "in_progress"
    } else {
        "active"
    }
}

fn push_edge(lines: &mut Vec<String>, label: &str, ids: &[String]) {
    if ids.is_empty() {
        return;
    }
    lines.push(format!("{label}: {}", ids.join(", ")));
}

fn push_link(lines: &mut Vec<String>, label: &str, ids: &[String]) {
    if ids.is_empty() {
        return;
    }
    lines.push(format!("{label}: {}", ids.join(", ")));
}
