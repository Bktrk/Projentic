use std::collections::{HashMap, HashSet};
use std::fmt;

use projentic_model::{
    color_at, Group, KanbanColumn, Note, Outline, ProjectMode, Tag, Task, TaskStatus,
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OutlineParseError {
    Empty,
    MissingTitle,
    UnsupportedFormat(String),
}

impl fmt::Display for OutlineParseError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Empty => write!(formatter, "the file is empty"),
            Self::MissingTitle => write!(formatter, "the outline needs a # title"),
            Self::UnsupportedFormat(format_name) => {
                write!(formatter, "unsupported outline format: {format_name}")
            }
        }
    }
}

impl std::error::Error for OutlineParseError {}

#[derive(Clone, Copy)]
enum EdgeKind {
    Depends,
    Uses,
    MayUse,
}

#[derive(Default)]
struct Edges {
    depends_on: Vec<String>,
    utilizes: Vec<String>,
    may_utilize: Vec<String>,
}

#[derive(Default)]
struct NoteLinks {
    group_ids: Vec<String>,
    task_ids: Vec<String>,
    tag_ids: Vec<String>,
}

struct MdNode {
    level: usize,
    name: String,
    id: Option<String>,
    status: TaskStatus,
    kanban_column: KanbanColumn,
    tag_names: Vec<String>,
    /// Ids from a `_Tags:` line. The heading ticks then carry their names.
    tag_ids: Vec<String>,
    body: String,
    edges: Edges,
    children: Vec<MdNode>,
}

struct Mint {
    counter: u32,
}

impl Mint {
    fn next(&mut self, prefix: &str) -> String {
        self.counter += 1;
        format!("{prefix}{:04x}", self.counter)
    }
}

struct Builder {
    groups: Vec<Group>,
    tasks: Vec<Task>,
    tags: Vec<Tag>,
    notes: Vec<Note>,
    ids: HashMap<String, String>,
    mint: Mint,
    group_order: u32,
    task_order: u32,
}

impl Builder {
    fn remember(&mut self, key: &str, id: &str) {
        self.ids
            .entry(key.to_lowercase())
            .or_insert_with(|| id.to_string());
    }

    fn resolve_refs(&self, refs: &[String]) -> Vec<String> {
        let mut resolved = Vec::new();
        let mut seen = HashSet::new();
        for reference in refs {
            let trimmed = reference.trim();
            if trimmed.is_empty() {
                continue;
            }
            let id = if let Some(found) = self.ids.get(&trimmed.to_lowercase()) {
                found.clone()
            } else if is_entity_id(trimmed) {
                trimmed.to_string()
            } else {
                continue;
            };
            if seen.insert(id.clone()) {
                resolved.push(id);
            }
        }
        resolved
    }

    fn ensure_tag(&mut self, name_or_id: &str) -> String {
        self.ensure_named_tag(name_or_id, None)
    }

    /// `name` is the heading tick paired with a `_Tags:` id. Without one, an
    /// id keeps whatever name it already has; the sidecar can supply it later.
    fn ensure_named_tag(&mut self, name_or_id: &str, name: Option<&str>) -> String {
        if is_tag_id(name_or_id) {
            if let Some(existing) = self
                .tags
                .iter_mut()
                .find(|tag| tag.id.eq_ignore_ascii_case(name_or_id))
            {
                if let Some(name) = name {
                    if existing.name == existing.id {
                        existing.name = name.to_string();
                    }
                }
                let id = existing.id.clone();
                if let Some(name) = name {
                    self.remember(name, &id);
                }
                return id;
            }
            let id = name_or_id.to_string();
            let color = color_at(self.tags.len());
            self.tags.push(Tag {
                id: id.clone(),
                name: name.unwrap_or(&id).to_string(),
                color,
            });
            if let Some(name) = name {
                self.remember(name, &id);
            }
            self.remember(&id, &id);
            return id;
        }

        if let Some(existing) = self
            .tags
            .iter()
            .find(|tag| tag.name.eq_ignore_ascii_case(name_or_id))
        {
            return existing.id.clone();
        }
        let id = self.mint.next("tag_");
        let color = color_at(self.tags.len());
        self.tags.push(Tag {
            id: id.clone(),
            name: name_or_id.to_string(),
            color,
        });
        self.remember(name_or_id, &id);
        self.remember(&id, &id);
        id
    }

    fn mint_or_keep(&mut self, prefix: &str, existing: Option<&str>) -> String {
        if let Some(existing) = existing {
            if existing.to_lowercase().starts_with(prefix) {
                return existing.to_string();
            }
        }
        self.mint.next(prefix)
    }
}

struct PendingEdge {
    id: String,
    kind: PendingKind,
    edges: Edges,
}

enum PendingKind {
    Group,
    Task,
}

pub fn parse_outline(text: &str) -> Result<Outline, OutlineParseError> {
    let normalized = normalize_newlines(text);
    if normalized.trim().is_empty() {
        return Err(OutlineParseError::Empty);
    }
    let lines: Vec<&str> = normalized.split('\n').collect();
    let mut index = 0;
    while index < lines.len() && lines[index].trim().is_empty() {
        index += 1;
    }
    if index >= lines.len() {
        return Err(OutlineParseError::Empty);
    }
    let Some(title) = split_h1(lines[index]) else {
        return Err(OutlineParseError::MissingTitle);
    };
    index += 1;

    let mut exported_at = None;
    let mut version_note = None;
    let mut mode = None;
    while index < lines.len() && is_header_meta(lines[index]) {
        let line = lines[index].trim();
        if let Some(value) = italic_field(line, "exported") {
            exported_at = Some(value);
        } else if let Some(value) = italic_field(line, "format") {
            if !value.to_ascii_lowercase().contains("bpmanager-outline") {
                return Err(OutlineParseError::UnsupportedFormat(value));
            }
        } else if let Some(value) = italic_field(line, "version") {
            version_note = Some(value);
        } else if let Some(value) = italic_field(line, "mode") {
            mode = ProjectMode::parse(&value);
        }
        index += 1;
    }

    let mut preamble_lines = Vec::new();
    while index < lines.len() && split_heading(lines[index]).is_none() {
        preamble_lines.push(lines[index]);
        index += 1;
    }
    let preamble = preamble_lines.join("\n").trim().to_string();

    let roots = parse_forest(&lines[index..]);
    let mut builder = Builder {
        groups: Vec::new(),
        tasks: Vec::new(),
        tags: Vec::new(),
        notes: Vec::new(),
        ids: HashMap::new(),
        mint: Mint { counter: 0 },
        group_order: 0,
        task_order: 0,
    };

    let (note_roots, outline_roots): (Vec<_>, Vec<_>) = roots
        .into_iter()
        .partition(|node| node.name.eq_ignore_ascii_case("notes"));

    let mut pending = Vec::new();
    if outline_roots.is_empty() && note_roots.is_empty() {
        let body = preamble_body_without_header(&normalized);
        let group_id = builder.mint.next("g_");
        builder.groups.push(Group {
            id: group_id.clone(),
            name: "Imported".to_string(),
            parent_id: None,
            color: color_at(0),
            body: String::new(),
            depends_on_ids: Vec::new(),
            order: 0,
            graph_x: None,
            graph_y: None,
            color_offset: None,
        });
        if !body.is_empty() {
            let task_id = builder.mint.next("t_");
            builder.tasks.push(Task {
                id: task_id,
                name: title.clone(),
                description: body,
                status: TaskStatus::Active,
                kanban_column: KanbanColumn::Todo,
                tag_ids: Vec::new(),
                group_id,
                depends_on_ids: Vec::new(),
                utilize_ids: Vec::new(),
                may_utilize_ids: Vec::new(),
                order: 0,
                due_date: None,
                graph_x: None,
                graph_y: None,
                completion_image: None,
                created_at: String::new(),
                completed_at: None,
            });
        }
    } else {
        for root in &outline_roots {
            walk_outline(root, None, &mut builder, &mut pending);
        }
    }

    for note_root in &note_roots {
        if note_root.children.is_empty() && !note_root.body.is_empty() {
            push_note(note_root, &mut builder);
        } else {
            for child in &note_root.children {
                collect_notes(child, &mut builder);
            }
        }
    }

    for pending_edge in pending {
        let depends_on_ids = builder.resolve_refs(&pending_edge.edges.depends_on);
        match pending_edge.kind {
            PendingKind::Group => {
                if let Some(group) = builder
                    .groups
                    .iter_mut()
                    .find(|group| group.id == pending_edge.id)
                {
                    group.depends_on_ids = depends_on_ids;
                }
            }
            PendingKind::Task => {
                let utilize_ids = builder.resolve_refs(&pending_edge.edges.utilizes);
                let may_utilize_ids = builder.resolve_refs(&pending_edge.edges.may_utilize);
                if let Some(task) = builder
                    .tasks
                    .iter_mut()
                    .find(|task| task.id == pending_edge.id)
                {
                    task.depends_on_ids = depends_on_ids;
                    task.utilize_ids = utilize_ids;
                    task.may_utilize_ids = may_utilize_ids;
                }
            }
        }
    }

    Ok(Outline {
        project_name: title,
        exported_at,
        version_note,
        mode,
        preamble,
        groups: builder.groups,
        tags: builder.tags,
        tasks: builder.tasks,
        notes: builder.notes,
        flow: None,
        checklists: Vec::new(),
        graph: projentic_model::GraphPreferences::default(),
    })
}

fn walk_outline(
    node: &MdNode,
    parent_group_id: Option<String>,
    builder: &mut Builder,
    pending: &mut Vec<PendingEdge>,
) {
    // A `g_` id marks a group even with nothing under it yet (an empty group).
    let group_id_tick = node.id.as_deref().is_some_and(|id| id.starts_with("g_"));
    if !node.children.is_empty() || group_id_tick {
        let group_id = emit_group(node, parent_group_id, builder, pending);
        for child in &node.children {
            walk_outline(child, Some(group_id.clone()), builder, pending);
        }
        return;
    }
    let group_id = match parent_group_id {
        Some(group_id) => group_id,
        None => emit_group(
            &MdNode {
                level: 2,
                name: "Imported".to_string(),
                id: None,
                status: TaskStatus::Active,
                kanban_column: KanbanColumn::Todo,
                tag_names: Vec::new(),
                tag_ids: Vec::new(),
                body: String::new(),
                edges: Edges::default(),
                children: Vec::new(),
            },
            None,
            builder,
            pending,
        ),
    };
    emit_task(node, &group_id, builder, pending);
}

fn emit_group(
    node: &MdNode,
    parent_id: Option<String>,
    builder: &mut Builder,
    pending: &mut Vec<PendingEdge>,
) -> String {
    let id = builder.mint_or_keep("g_", node.id.as_deref());
    let color = color_at(builder.groups.len());
    let order = builder.group_order;
    builder.group_order += 1;
    builder.groups.push(Group {
        id: id.clone(),
        name: node.name.clone(),
        parent_id,
        color,
        body: node.body.clone(),
        depends_on_ids: Vec::new(),
        order,
        graph_x: None,
        graph_y: None,
        color_offset: None,
    });
    builder.remember(&node.name, &id);
    builder.remember(&id, &id);
    pending.push(PendingEdge {
        id: id.clone(),
        kind: PendingKind::Group,
        edges: Edges {
            depends_on: node.edges.depends_on.clone(),
            utilizes: node.edges.utilizes.clone(),
            may_utilize: node.edges.may_utilize.clone(),
        },
    });
    id
}

fn emit_task(node: &MdNode, group_id: &str, builder: &mut Builder, pending: &mut Vec<PendingEdge>) {
    let id = builder.mint_or_keep("t_", node.id.as_deref());
    let tag_ids: Vec<String> = if node.tag_ids.is_empty() {
        node.tag_names
            .iter()
            .map(|name| builder.ensure_tag(name))
            .collect()
    } else {
        // The writer puts one heading tick per `_Tags:` id, in the same order.
        let paired = node.tag_names.len() == node.tag_ids.len();
        node.tag_ids
            .iter()
            .enumerate()
            .map(|(index, id)| {
                let name = paired
                    .then(|| node.tag_names[index].as_str())
                    .filter(|name| !is_entity_id(name));
                builder.ensure_named_tag(id, name)
            })
            .collect()
    };
    let order = builder.task_order;
    builder.task_order += 1;
    builder.tasks.push(Task {
        id: id.clone(),
        name: node.name.clone(),
        description: node.body.clone(),
        status: node.status,
        kanban_column: node.kanban_column,
        tag_ids,
        group_id: group_id.to_string(),
        depends_on_ids: Vec::new(),
        utilize_ids: Vec::new(),
        may_utilize_ids: Vec::new(),
        order,
        due_date: None,
        graph_x: None,
        graph_y: None,
        completion_image: None,
        created_at: String::new(),
        completed_at: None,
    });
    builder.remember(&node.name, &id);
    builder.remember(&id, &id);
    pending.push(PendingEdge {
        id,
        kind: PendingKind::Task,
        edges: Edges {
            depends_on: node.edges.depends_on.clone(),
            utilizes: node.edges.utilizes.clone(),
            may_utilize: node.edges.may_utilize.clone(),
        },
    });
}

fn collect_notes(node: &MdNode, builder: &mut Builder) {
    if !node.children.is_empty() {
        for child in &node.children {
            collect_notes(child, builder);
        }
        return;
    }
    push_note(node, builder);
}

fn push_note(node: &MdNode, builder: &mut Builder) {
    let (content, links) = strip_note_links(&node.body);
    let group_ids = resolve_note_list(&links.group_ids, builder, NoteTarget::Group);
    let task_ids = resolve_note_list(&links.task_ids, builder, NoteTarget::Task);
    let tag_ids = resolve_note_list(&links.tag_ids, builder, NoteTarget::Tag);
    let id = match node.id.as_deref() {
        Some(existing) if existing.starts_with("n_") => existing.to_string(),
        _ => builder.mint.next("n_"),
    };
    builder.notes.push(Note {
        id,
        title: node.name.clone(),
        content,
        task_ids,
        group_ids,
        tag_ids,
        created_at: String::new(),
        updated_at: String::new(),
    });
}

enum NoteTarget {
    Group,
    Task,
    Tag,
}

fn resolve_note_list(refs: &[String], builder: &mut Builder, target: NoteTarget) -> Vec<String> {
    let mut resolved = Vec::new();
    let mut seen = HashSet::new();
    for reference in refs {
        let trimmed = reference.trim();
        if trimmed.is_empty() {
            continue;
        }
        let id = if let Some(found) = builder.ids.get(&trimmed.to_lowercase()) {
            found.clone()
        } else if is_entity_id(trimmed) {
            match target {
                NoteTarget::Tag => builder.ensure_tag(trimmed),
                NoteTarget::Group | NoteTarget::Task => trimmed.to_string(),
            }
        } else {
            match target {
                NoteTarget::Tag => builder.ensure_tag(trimmed),
                NoteTarget::Group => builder
                    .groups
                    .iter()
                    .find(|group| group.name.eq_ignore_ascii_case(trimmed))
                    .map(|group| group.id.clone())
                    .unwrap_or_default(),
                NoteTarget::Task => builder
                    .tasks
                    .iter()
                    .find(|task| task.name.eq_ignore_ascii_case(trimmed))
                    .map(|task| task.id.clone())
                    .unwrap_or_default(),
            }
        };
        if id.is_empty() {
            continue;
        }
        if seen.insert(id.clone()) {
            resolved.push(id);
        }
    }
    resolved
}

fn preamble_body_without_header(text: &str) -> String {
    let mut lines = text.lines();
    if lines.next().is_none() {
        return String::new();
    }
    let mut body = Vec::new();
    for line in lines {
        let trimmed = line.trim();
        if trimmed.starts_with('_') && trimmed.ends_with('_') {
            continue;
        }
        body.push(line);
    }
    body.join("\n").trim().to_string()
}

fn parse_forest(lines: &[&str]) -> Vec<MdNode> {
    let mut roots = Vec::new();
    let mut stack: Vec<MdNode> = Vec::new();
    let mut body_lines: Vec<&str> = Vec::new();

    let flush_body = |body_lines: &mut Vec<&str>, stack: &mut Vec<MdNode>| {
        if stack.is_empty() {
            body_lines.clear();
            return;
        }
        let joined = body_lines.join("\n");
        let (body, edges, tag_names) = strip_task_trailing(&joined);
        let node = stack.last_mut().expect("stack checked");
        node.body = body;
        node.edges = edges;
        if !tag_names.is_empty() {
            let has_id = tag_names.iter().any(|name| is_tag_id(name));
            if has_id {
                node.tag_ids = dedup(tag_names);
            } else {
                let mut merged = node.tag_names.clone();
                merged.extend(tag_names);
                node.tag_names = dedup(merged);
            }
        }
        body_lines.clear();
    };

    for line in lines {
        if let Some((level, title_text)) = split_heading(line) {
            flush_body(&mut body_lines, &mut stack);
            let parsed = parse_heading_title(title_text);
            let node = MdNode {
                level,
                name: parsed.name,
                id: parsed.id,
                status: parsed.status,
                kanban_column: parsed.kanban_column,
                tag_names: parsed.tag_names,
                tag_ids: Vec::new(),
                body: String::new(),
                edges: Edges::default(),
                children: Vec::new(),
            };
            while stack.last().is_some_and(|parent| parent.level >= level) {
                let finished = stack.pop().expect("level check");
                attach(finished, &mut stack, &mut roots);
            }
            stack.push(node);
            continue;
        }
        if !stack.is_empty() {
            body_lines.push(line);
        }
    }
    flush_body(&mut body_lines, &mut stack);
    while let Some(finished) = stack.pop() {
        attach(finished, &mut stack, &mut roots);
    }
    roots
}

fn attach(node: MdNode, stack: &mut [MdNode], roots: &mut Vec<MdNode>) {
    if let Some(parent) = stack.last_mut() {
        parent.children.push(node);
    } else {
        roots.push(node);
    }
}

struct ParsedTitle {
    name: String,
    id: Option<String>,
    status: TaskStatus,
    kanban_column: KanbanColumn,
    tag_names: Vec<String>,
}

fn parse_heading_title(raw: &str) -> ParsedTitle {
    let mut rest = raw.trim().to_string();
    let mut ticks = Vec::new();
    while let Some((prefix, tick)) = strip_one_tick(&rest) {
        ticks.insert(0, tick);
        rest = prefix.to_string();
    }

    let mut id = None;
    if ticks.last().is_some_and(|tick| is_entity_id(tick)) {
        id = ticks.pop();
    }

    let mut status_raw = None;
    let mut tag_names = Vec::new();
    for tick in ticks {
        let lower = tick.to_ascii_lowercase();
        if status_raw.is_none() && is_status_word(&lower) {
            status_raw = Some(lower);
            continue;
        }
        tag_names.push(tick);
    }
    let (status, kanban_column) = interpret_status(status_raw.as_deref());
    let name = rest.trim().to_string();
    ParsedTitle {
        name: if name.is_empty() {
            "Untitled".to_string()
        } else {
            name
        },
        id,
        status,
        kanban_column,
        tag_names,
    }
}

fn interpret_status(raw: Option<&str>) -> (TaskStatus, KanbanColumn) {
    match raw {
        Some("completed") | Some("done") => (TaskStatus::Completed, KanbanColumn::Done),
        Some("in_progress") | Some("in progress") => (TaskStatus::Active, KanbanColumn::InProgress),
        _ => (TaskStatus::Active, KanbanColumn::Todo),
    }
}

fn is_status_word(lower: &str) -> bool {
    matches!(
        lower,
        "active" | "completed" | "done" | "todo" | "in_progress" | "in progress"
    )
}

fn strip_one_tick(input: &str) -> Option<(&str, String)> {
    let trimmed_end = input.trim_end();
    if !trimmed_end.ends_with('`') {
        return None;
    }
    let without_close = &trimmed_end[..trimmed_end.len() - 1];
    let open = without_close.rfind('`')?;
    let content = &without_close[open + 1..];
    if content.is_empty() {
        return None;
    }
    let mut prefix = without_close[..open].trim_end();
    if let Some(stripped) = prefix.strip_suffix('·') {
        prefix = stripped.trim_end();
    }
    Some((prefix, content.trim().to_string()))
}

fn split_h1(line: &str) -> Option<String> {
    let bytes = line.as_bytes();
    if bytes.first() != Some(&b'#') {
        return None;
    }
    if bytes.get(1).is_some_and(|byte| *byte == b'#') {
        return None;
    }
    let rest = line[1..].trim();
    if rest.is_empty() {
        None
    } else {
        Some(rest.to_string())
    }
}

fn split_heading(line: &str) -> Option<(usize, &str)> {
    let bytes = line.as_bytes();
    let mut count = 0;
    while count < bytes.len() && bytes[count] == b'#' {
        count += 1;
    }
    if !(2..=6).contains(&count) {
        return None;
    }
    let next = *bytes.get(count)?;
    if next != b' ' && next != b'\t' {
        return None;
    }
    let title = line[count..].trim();
    if title.is_empty() {
        None
    } else {
        Some((count, title))
    }
}

fn is_header_meta(line: &str) -> bool {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    lower.starts_with("_exported:")
        || lower.starts_with("_format:")
        || lower.starts_with("_version:")
        || lower.starts_with("_mode:")
        || lower.starts_with("source:")
}

fn italic_field(line: &str, name: &str) -> Option<String> {
    let trimmed = line.trim();
    let stripped = trimmed.strip_prefix('_')?.strip_suffix('_')?.trim();
    let lower = stripped.to_ascii_lowercase();
    let prefix = format!("{name}:");
    let rest = lower.strip_prefix(&prefix)?;
    let value = stripped[stripped.len() - rest.len()..].trim();
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

fn strip_task_trailing(body: &str) -> (String, Edges, Vec<String>) {
    let mut lines: Vec<&str> = body.split('\n').collect();
    let mut edges = Edges::default();
    let mut tag_names = Vec::new();
    while let Some(last) = lines.last().copied() {
        let trimmed = last.trim();
        if trimmed.is_empty() {
            lines.pop();
            continue;
        }
        if let Some(tags) = labeled_values(trimmed, &["tags"]) {
            lines.pop();
            tag_names.extend(tags);
            continue;
        }
        if let Some((kind, refs)) = parse_edge_line(trimmed) {
            lines.pop();
            match kind {
                EdgeKind::Depends => edges.depends_on.extend(refs),
                EdgeKind::Uses => edges.utilizes.extend(refs),
                EdgeKind::MayUse => edges.may_utilize.extend(refs),
            }
            continue;
        }
        break;
    }
    (lines.join("\n").trim().to_string(), edges, dedup(tag_names))
}

fn strip_note_links(body: &str) -> (String, NoteLinks) {
    let mut lines: Vec<&str> = body.split('\n').collect();
    let mut links = NoteLinks::default();
    while let Some(last) = lines.last().copied() {
        let trimmed = last.trim();
        if trimmed.is_empty() {
            lines.pop();
            continue;
        }
        if labeled_values(trimmed, &["linked groups"]).is_some() {
            let values = labeled_values(trimmed, &["linked groups"]).unwrap_or_default();
            lines.pop();
            links.group_ids.extend(values);
            continue;
        }
        if labeled_values(trimmed, &["linked tasks"]).is_some() {
            let values = labeled_values(trimmed, &["linked tasks"]).unwrap_or_default();
            lines.pop();
            links.task_ids.extend(values);
            continue;
        }
        if labeled_values(trimmed, &["linked tags"]).is_some() {
            let values = labeled_values(trimmed, &["linked tags"]).unwrap_or_default();
            lines.pop();
            links.tag_ids.extend(values);
            continue;
        }
        break;
    }
    links.group_ids = dedup(links.group_ids);
    links.task_ids = dedup(links.task_ids);
    links.tag_ids = dedup(links.tag_ids);
    (lines.join("\n").trim().to_string(), links)
}

fn parse_edge_line(line: &str) -> Option<(EdgeKind, Vec<String>)> {
    const LABELS: &[(&str, EdgeKind)] = &[
        ("depends on", EdgeKind::Depends),
        ("depends", EdgeKind::Depends),
        ("may utilize", EdgeKind::MayUse),
        ("may use", EdgeKind::MayUse),
        ("utilizes", EdgeKind::Uses),
        ("uses", EdgeKind::Uses),
    ];
    let text = unwrap_italic_markers(line);
    let lower = text.to_ascii_lowercase();
    for (label, kind) in LABELS {
        let prefix = format!("{label}:");
        if let Some(rest) = lower.strip_prefix(&prefix) {
            let value = text[text.len() - rest.len()..].trim();
            return Some((*kind, split_comma(value)));
        }
    }
    None
}

fn labeled_values(line: &str, labels: &[&str]) -> Option<Vec<String>> {
    let text = unwrap_italic_markers(line);
    let lower = text.to_ascii_lowercase();
    for label in labels {
        let prefix = format!("{label}:");
        if let Some(rest) = lower.strip_prefix(&prefix) {
            let value = text[text.len() - rest.len()..].trim();
            return Some(split_comma(value));
        }
    }
    None
}

fn unwrap_italic_markers(line: &str) -> &str {
    let mut text = line.trim();
    if let Some(stripped) = text.strip_prefix('_') {
        text = stripped;
    }
    if let Some(stripped) = text.strip_suffix('_') {
        text = stripped;
    }
    text.trim()
}

fn split_comma(value: &str) -> Vec<String> {
    value
        .split(',')
        .map(|part| part.trim().to_string())
        .filter(|part| !part.is_empty())
        .collect()
}

fn dedup(items: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in items {
        let key = item.to_lowercase();
        if seen.insert(key) {
            out.push(item);
        }
    }
    out
}

fn is_entity_id(value: &str) -> bool {
    has_id_prefix(value, &["g_", "t_", "tag_", "n_"])
}

fn is_tag_id(value: &str) -> bool {
    has_id_prefix(value, &["tag_"])
}

fn has_id_prefix(value: &str, prefixes: &[&str]) -> bool {
    let lower = value.to_ascii_lowercase();
    prefixes.iter().any(|prefix| {
        lower.strip_prefix(*prefix).is_some_and(|rest| {
            !rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_alphanumeric())
        })
    })
}

fn normalize_newlines(text: &str) -> String {
    let without_bom = text.strip_prefix('\u{feff}').unwrap_or(text);
    without_bom.replace("\r\n", "\n").replace('\r', "\n")
}
