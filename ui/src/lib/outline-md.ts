/**
 * KNOWLEDGEMD outline dialect (projentic-desktop-conversion Markdown walk).
 * Notes stay in markdown-io.ts — this module is outlines only.
 *
 * Write:
 *   # projectName
 *   _Format: bpmanager-outline v2_
 *   ## Group `g_…`
 *   ### Step `active` · `tag` `t_…`
 *   _Tags: tag_…   (ids; names still accepted on import)
 *   Depends: t_a, t_b
 *   Uses: t_c
 *   ### Note title `n_…`
 *   Linked groups: g_…
 *   Linked tasks: t_…
 *   Linked tags: tag_…   (names still accepted on import)
 */
import { uid } from "@/lib/utils";
import { GROUP_COLORS, type TaskStatus } from "@/lib/types";
import {
  formatNoteLinkLines,
  resolveNoteLinksFromMarkdown,
  type NamedEntity,
  type NoteLinkRefs,
} from "@/lib/note-links";

export { formatNoteLinkLines, type NoteLinkRefs as NoteLinkIds } from "@/lib/note-links";

export type OutlineMarkdownPayload = {
  format: "bpmanager-outline";
  version: 2;
  exportedAt: string;
  projectName: string;
  groups: Array<{
    id: string;
    name: string;
    parentId: string | null;
    color: string | null;
    dependsOnIds: string[];
    order: number;
    /** Prose under the group heading. Not shown. */
    body?: string;
  }>;
  preamble?: string;
  versionNote?: string;
  mode?: "review" | "build";
  tags: Array<{ id: string; name: string; color: string }>;
  tasks: Array<{
    id: string;
    name: string;
    description: string;
    status: TaskStatus;
    tagIds: string[];
    groupId: string;
    dependsOnIds: string[];
    utilizeIds: string[];
    mayUtilizeIds: string[];
    dueDate: null;
    kanbanColumn: "todo" | "done";
    createdAt: string;
    order: number;
  }>;
  notes?: Array<{
    id: string;
    title: string;
    content: string;
    taskIds: string[];
    groupIds?: string[];
    tagIds?: string[];
  }>;
};

type MdEdges = {
  dependsOn: string[];
  utilizes: string[];
  mayUtilize: string[];
};

type MdNode = {
  level: number;
  name: string;
  id: string | null;
  status: TaskStatus;
  tagNames: string[];
  /** Ids from a `_Tags:` line. The heading ticks then carry their names. */
  tagIds: string[];
  body: string;
  edges: MdEdges;
  children: MdNode[];
};

const EDGE_LINE_RE =
  /^(?:_?)(Depends(?: on)?|Uses|Utilizes|May use|May utilize):\s*(.+?)(?:_)?\s*$/i;

const TAGS_LINE_RE = /^(?:_?)Tags:\s*(.+?)(?:_)?\s*$/i;

const NOTE_LINK_LINE_RE =
  /^(?:_?)(Linked groups|Linked tasks|Linked tags):\s*(.+?)(?:_)?\s*$/i;

function emptyNoteLinks(): NoteLinkRefs {
  return { groupIds: [], taskIds: [], tagIds: [] };
}

/** Pull trailing Linked groups/tasks/tags lines out of a note body block. */
export function stripNoteLinkLines(body: string): {
  body: string;
  links: NoteLinkRefs;
} {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const links = emptyNoteLinks();
  while (lines.length) {
    const last = (lines[lines.length - 1] ?? "").trim();
    if (!last) {
      lines.pop();
      continue;
    }
    const m = last.match(NOTE_LINK_LINE_RE);
    if (!m) break;
    lines.pop();
    const kind = m[1].toLowerCase();
    const refs = parseNameList(m[2]);
    if (kind === "linked groups") links.groupIds.push(...refs);
    else if (kind === "linked tasks") links.taskIds.push(...refs);
    else if (kind === "linked tags") links.tagIds.push(...refs);
  }
  return {
    body: lines.join("\n").trim(),
    links: {
      groupIds: [...new Set(links.groupIds)],
      taskIds: [...new Set(links.taskIds)],
      tagIds: [...new Set(links.tagIds)],
    },
  };
}

const ID_RE = /^(g_|t_|tag_|n_)[a-z0-9]+$/i;

function emptyEdges(): MdEdges {
  return { dependsOn: [], utilizes: [], mayUtilize: [] };
}

function parseNameList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function mapStatus(raw: string | undefined): TaskStatus {
  if (!raw) return "active";
  const s = raw.trim().toLowerCase();
  if (s === "completed" || s === "done") return "completed";
  return "active";
}

function statusToken(status: TaskStatus | string | undefined): string {
  if (!status) return "active";
  const s = String(status).toLowerCase();
  if (s === "completed" || s === "done") return "done";
  return "active";
}

/** Pull trailing Tags + Depends/Uses/May use lines out of a body block. */
export function stripEdgeLines(body: string): {
  body: string;
  edges: MdEdges;
  tagNames: string[];
} {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const edges = emptyEdges();
  const tagNames: string[] = [];
  while (lines.length) {
    const last = (lines[lines.length - 1] ?? "").trim();
    if (!last) {
      lines.pop();
      continue;
    }
    const tagM = last.match(TAGS_LINE_RE);
    if (tagM) {
      lines.pop();
      tagNames.push(...parseNameList(tagM[1]));
      continue;
    }
    const m = last.match(EDGE_LINE_RE);
    if (!m) break;
    lines.pop();
    const kind = m[1].toLowerCase();
    const names = parseNameList(m[2]);
    if (kind === "depends" || kind === "depends on") {
      edges.dependsOn.push(...names);
    } else if (kind === "uses" || kind === "utilizes") {
      edges.utilizes.push(...names);
    } else if (kind === "may use" || kind === "may utilize") {
      edges.mayUtilize.push(...names);
    }
  }
  return {
    body: lines.join("\n").trim(),
    edges,
    tagNames: [...new Set(tagNames)],
  };
}

function formatEdgeLines(edges: {
  dependsOn?: string[];
  utilizes?: string[];
  mayUtilize?: string[];
}): string[] {
  const out: string[] = [];
  if (edges.dependsOn?.length) {
    out.push(`Depends: ${edges.dependsOn.join(", ")}`);
  }
  if (edges.utilizes?.length) {
    out.push(`Uses: ${edges.utilizes.join(", ")}`);
  }
  if (edges.mayUtilize?.length) {
    out.push(`May use: ${edges.mayUtilize.join(", ")}`);
  }
  return out;
}

/**
 * Parse heading title ticks: Name `status` · `tag` `t_id`
 * Last tick that looks like g_/t_ is the entity id.
 */
export function parseOutlineHeadingTitle(raw: string): {
  name: string;
  id: string | null;
  status: TaskStatus;
  tagNames: string[];
} {
  let rest = raw.trim();
  const ticks: string[] = [];
  while (true) {
    const m = rest.match(/(?:\s*·)?\s*`([^`]+)`\s*$/);
    if (!m) break;
    ticks.unshift(m[1].trim());
    rest = rest.slice(0, -m[0].length).trimEnd();
  }

  let id: string | null = null;
  if (ticks.length && ID_RE.test(ticks[ticks.length - 1])) {
    id = ticks.pop()!;
  }

  let statusRaw: string | undefined;
  const tagNames: string[] = [];
  for (const tick of ticks) {
    const lower = tick.toLowerCase();
    if (
      !statusRaw &&
      (lower === "active" ||
        lower === "completed" ||
        lower === "done" ||
        lower === "todo")
    ) {
      statusRaw = tick;
      continue;
    }
    tagNames.push(tick);
  }

  return {
    name: rest.trim() || "Untitled",
    id,
    status: mapStatus(statusRaw),
    tagNames,
  };
}

function parseHeadingForest(text: string): {
  title: string;
  roots: MdNode[];
  preamble: string;
  exportedAt: string;
  versionNote: string;
  mode: "review" | "build" | null;
} {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let title = "Imported";
  let exportedAt = "";
  let versionNote = "";
  let mode: "review" | "build" | null = null;
  const preambleLines: string[] = [];
  const roots: MdNode[] = [];
  const stack: MdNode[] = [];
  let i = 0;

  while (i < lines.length && !lines[i].trim()) i++;
  if (i < lines.length) {
    const h1 = lines[i].match(/^#\s+(.+)$/);
    if (h1) {
      title = h1[1].trim() || title;
      i++;
      while (i < lines.length && !/^(#{2,6})\s+\S/.test(lines[i])) {
        const trimmed = lines[i].trim();
        const exported = trimmed.match(/^_Exported:\s*(.+)_$/i);
        const version = trimmed.match(/^_Version:\s*(.+)_$/i);
        const modeLine = trimmed.match(/^_Mode:\s*(.+)_$/i);
        if (exported) exportedAt = exported[1].trim();
        else if (version) versionNote = version[1].trim();
        else if (modeLine) {
          const v = modeLine[1].trim().toLowerCase();
          if (v === "review" || v === "build") mode = v;
        }
        else if (trimmed && !/^_Format:/i.test(trimmed) && !/^Source:\s*`/i.test(trimmed)) {
          preambleLines.push(lines[i]);
        }
        i++;
      }
    }
  }

  let current: MdNode | null = null;
  const bodyLines: string[] = [];

  const flushBody = () => {
    if (!current) return;
    const stripped = stripEdgeLines(bodyLines.join("\n"));
    current.body = stripped.body;
    current.edges = stripped.edges;
    if (stripped.tagNames.length) {
      // Ids in _Tags: win (same as Depends); heading ticks keep their names.
      // Name-only lines merge with heading ticks.
      const hasId = stripped.tagNames.some((t) => /^tag_[a-z0-9]+$/i.test(t));
      if (hasId) current.tagIds = [...new Set(stripped.tagNames)];
      else current.tagNames = [...new Set([...current.tagNames, ...stripped.tagNames])];
    }
    bodyLines.length = 0;
  };

  for (; i < lines.length; i++) {
    const line = lines[i];
    const hm = line.match(/^(#{2,6})\s+(.+)$/);
    if (hm) {
      flushBody();
      const level = hm[1].length;
      const parsed = parseOutlineHeadingTitle(hm[2]);
      const node: MdNode = {
        level,
        name: parsed.name,
        id: parsed.id,
        status: parsed.status,
        tagNames: parsed.tagNames,
        tagIds: [],
        body: "",
        edges: emptyEdges(),
        children: [],
      };
      while (stack.length && stack[stack.length - 1].level >= level) {
        stack.pop();
      }
      if (stack.length === 0) roots.push(node);
      else stack[stack.length - 1].children.push(node);
      stack.push(node);
      current = node;
      continue;
    }
    if (current) bodyLines.push(line);
  }
  flushBody();

  return {
    title,
    roots,
    preamble: preambleLines.join("\n").trim(),
    exportedAt,
    versionNote,
    mode,
  };
}

export function looksLikeOutlineMarkdown(text: string): boolean {
  const t = text.replace(/^\uFEFF/, "").trim();
  if (!t.startsWith("#")) return false;
  if (t.startsWith("{") || t.startsWith("[")) return false;
  if (/^_Format:\s*bpmanager-outline/im.test(t)) return true;
  // Group headings + step headings
  if (/^##\s+\S/m.test(t) && /^###\s+\S/m.test(t)) return true;
  return /^#\s+\S/m.test(t) && /^##\s+\S/m.test(t);
}

/**
 * Convert outline markdown into a bpmanager-outline payload.
 * Preserves g_/t_ ids when present; otherwise mints.
 */
export function markdownToOutline(text: string): OutlineMarkdownPayload {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  const now = new Date().toISOString();
  const { title, roots, preamble, exportedAt, versionNote, mode } = parseHeadingForest(trimmed);

  const groups: OutlineMarkdownPayload["groups"] = [];
  const tasks: OutlineMarkdownPayload["tasks"] = [];
  const notes: NonNullable<OutlineMarkdownPayload["notes"]> = [];
  const tagByName = new Map<string, { id: string; name: string; color: string }>();

  type Pending = { id: string; kind: "group" | "task"; edges: MdEdges };
  const pending: Pending[] = [];
  const idByKey = new Map<string, string>();

  const remember = (key: string, id: string) => {
    const k = key.toLowerCase();
    if (!idByKey.has(k)) idByKey.set(k, id);
  };

  const resolveRefs = (refs: string[]) =>
    [
      ...new Set(
        refs
          .map((r) => idByKey.get(r.toLowerCase()) || (ID_RE.test(r) ? r : null))
          .filter((id): id is string => !!id),
      ),
    ];

  // `name` is the heading tick paired with a `_Tags:` id.
  const ensureTag = (nameOrId: string, name?: string) => {
    const key = nameOrId.toLowerCase();
    // Preserve tag_… ids the same way mintOrKeep does for g_/t_.
    if (/^tag_[a-z0-9]+$/i.test(nameOrId)) {
      for (const existing of tagByName.values()) {
        if (existing.id.toLowerCase() === key) {
          if (name && existing.name === existing.id) existing.name = name;
          if (name) remember(name, existing.id);
          return existing;
        }
      }
      const tag = {
        id: nameOrId,
        name: name || nameOrId,
        color: GROUP_COLORS[tagByName.size % GROUP_COLORS.length],
      };
      tagByName.set(key, tag);
      remember(nameOrId, tag.id);
      remember(tag.id, tag.id);
      if (name) remember(name, tag.id);
      return tag;
    }
    let tag = tagByName.get(key);
    if (tag) return tag;
    tag = {
      id: uid("tag_"),
      name: nameOrId,
      color: GROUP_COLORS[tagByName.size % GROUP_COLORS.length],
    };
    tagByName.set(key, tag);
    remember(nameOrId, tag.id);
    remember(tag.id, tag.id);
    return tag;
  };

  let groupOrder = 0;
  let taskOrder = 0;

  const mintOrKeep = (prefix: "g_" | "t_", existing: string | null) => {
    if (existing && existing.toLowerCase().startsWith(prefix)) return existing;
    return uid(prefix);
  };

  const emitGroup = (
    node: MdNode,
    parentId: string | null,
  ): string => {
    const id = mintOrKeep("g_", node.id);
    groups.push({
      id,
      name: node.name,
      parentId,
      color: GROUP_COLORS[groups.length % GROUP_COLORS.length],
      dependsOnIds: [],
      order: groupOrder++,
      body: node.body,
    });
    remember(node.name, id);
    remember(id, id);
    pending.push({ id, kind: "group", edges: node.edges });
    return id;
  };

  const emitTask = (node: MdNode, groupId: string) => {
    const id = mintOrKeep("t_", node.id);
    // The writer puts one heading tick per `_Tags:` id, in the same order.
    const paired = node.tagNames.length === node.tagIds.length;
    const tagIds = node.tagIds.length
      ? node.tagIds.map((tid, index) => {
          const name = paired ? node.tagNames[index] : undefined;
          return ensureTag(tid, name && !ID_RE.test(name) ? name : undefined).id;
        })
      : node.tagNames.map((n) => ensureTag(n).id);
    tasks.push({
      id,
      name: node.name,
      description: node.body,
      status: node.status,
      tagIds,
      groupId,
      dependsOnIds: [],
      utilizeIds: [],
      mayUtilizeIds: [],
      dueDate: null,
      kanbanColumn: node.status === "completed" ? "done" : "todo",
      createdAt: now,
      order: taskOrder++,
    });
    remember(node.name, id);
    remember(id, id);
    pending.push({ id, kind: "task", edges: node.edges });
  };

  const walk = (node: MdNode, parentGroupId: string | null) => {
    // A `g_` id marks a group even with nothing under it yet (an empty group).
    if (node.children.length > 0 || /^g_/i.test(node.id ?? "")) {
      const groupId = emitGroup(node, parentGroupId);
      for (const child of node.children) walk(child, groupId);
      return;
    }
    let groupId = parentGroupId;
    if (!groupId) groupId = emitGroup(
      {
        level: 2,
        name: "Imported",
        id: null,
        status: "active",
        tagNames: [],
        tagIds: [],
        body: "",
        edges: emptyEdges(),
        children: [],
      },
      null,
    );
    emitTask(node, groupId);
  };

  const noteRoots = roots.filter((r) => r.name.toLowerCase() === "notes");
  const outlineRoots = roots.filter((r) => r.name.toLowerCase() !== "notes");

  if (outlineRoots.length === 0 && noteRoots.length === 0) {
    const body = trimmed
      .replace(/^#\s+.+(?:\n|$)/, "")
      .replace(/^_.+$/gm, "")
      .trim();
    const gid = uid("g_");
    groups.push({
      id: gid,
      name: "Imported",
      parentId: null,
      color: GROUP_COLORS[0],
      dependsOnIds: [],
      order: 0,
    });
    if (body) {
      tasks.push({
        id: uid("t_"),
        name: title,
        description: body,
        status: "active",
        tagIds: [],
        groupId: gid,
        dependsOnIds: [],
        utilizeIds: [],
        mayUtilizeIds: [],
        dueDate: null,
        kanbanColumn: "todo",
        createdAt: now,
        order: 0,
      });
    }
  } else {
    for (const root of outlineRoots) walk(root, null);
  }

  for (const noteRoot of noteRoots) {
    const collectNotes = (node: MdNode) => {
      if (node.children.length) {
        for (const child of node.children) collectNotes(child);
        return;
      }
      const stripped = stripNoteLinkLines(node.body);
      const links = resolveNoteLinksFromMarkdown(stripped.links, {
        idByKey,
        groups,
        tasks,
        tags: [...tagByName.values()],
        ensureTag: (name) => ensureTag(name),
      });
      notes.push({
        id: node.id && node.id.startsWith("n_") ? node.id : uid("n_"),
        title: node.name,
        content: stripped.body,
        taskIds: links.taskIds,
        groupIds: links.groupIds,
        tagIds: links.tagIds,
      });
    };
    for (const child of noteRoot.children) collectNotes(child);
    if (!noteRoot.children.length && noteRoot.body) {
      const stripped = stripNoteLinkLines(noteRoot.body);
      const links = resolveNoteLinksFromMarkdown(stripped.links, {
        idByKey,
        groups,
        tasks,
        tags: [...tagByName.values()],
        ensureTag: (name) => ensureTag(name),
      });
      notes.push({
        id: uid("n_"),
        title: noteRoot.name === "Notes" ? "Notes" : noteRoot.name,
        content: stripped.body,
        taskIds: links.taskIds,
        groupIds: links.groupIds,
        tagIds: links.tagIds,
      });
    }
  }

  for (const p of pending) {
    if (p.kind === "group") {
      const g = groups.find((x) => x.id === p.id);
      if (g) g.dependsOnIds = resolveRefs(p.edges.dependsOn);
    } else {
      const t = tasks.find((x) => x.id === p.id);
      if (!t) continue;
      t.dependsOnIds = resolveRefs(p.edges.dependsOn);
      t.utilizeIds = resolveRefs(p.edges.utilizes);
      t.mayUtilizeIds = resolveRefs(p.edges.mayUtilize);
    }
  }

  return {
    format: "bpmanager-outline",
    version: 2,
    exportedAt: exportedAt || now,
    versionNote,
    ...(mode ? { mode } : {}),
    preamble,
    projectName: title,
    groups,
    tags: [...tagByName.values()],
    tasks,
    ...(notes.length ? { notes } : {}),
  };
}

type OutlineLike = {
  projectName?: string;
  exportedAt?: string;
  versionNote?: string;
  mode?: "review" | "build" | null;
  preamble?: string;
  groups?: Array<{
    id: string;
    name: string;
    parentId?: string | null;
    order?: number;
    dependsOnIds?: string[];
    body?: string;
  }>;
  tags?: Array<{ id: string; name: string }>;
  tasks?: Array<{
    id?: string;
    name: string;
    description?: string;
    status?: string;
    tagIds?: string[];
    groupId: string;
    order?: number;
    dependsOnIds?: string[];
    utilizeIds?: string[];
    mayUtilizeIds?: string[];
  }>;
  notes?: Array<{
    id?: string;
    title?: string;
    content?: string;
    taskIds?: string[];
    groupIds?: string[];
    tagIds?: string[];
  }>;
};

/** Serialize outline to the KNOWLEDGEMD dialect (ids + Depends/Uses/May use). */
export function outlineToMarkdown(data: OutlineLike): string {
  const title = (data.projectName || "Untitled").trim() || "Untitled";
  const tagsById = new Map((data.tags || []).map((t) => [t.id, t]));
  const groups = [...(data.groups || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  );
  const tasks = data.tasks || [];
  const byGroup = new Map<string, typeof tasks>();
  for (const t of tasks) {
    const gid = t.groupId || "_none";
    if (!byGroup.has(gid)) byGroup.set(gid, []);
    byGroup.get(gid)!.push(t);
  }
  for (const list of byGroup.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const roots = groups.filter((g) => !g.parentId);
  const children = new Map<string, typeof groups>();
  for (const g of groups) {
    if (!g.parentId) continue;
    if (!children.has(g.parentId)) children.set(g.parentId, []);
    children.get(g.parentId)!.push(g);
  }
  for (const list of children.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const lines: string[] = [`# ${title}`, ""];
  if (data.exportedAt) lines.push(`_Exported: ${data.exportedAt}_`);
  lines.push(`_Format: bpmanager-outline v2_`);
  if ((data.versionNote || "").trim()) lines.push(`_Version: ${data.versionNote!.trim()}_`);
  if (data.mode) lines.push(`_Mode: ${data.mode}_`);
  lines.push("");
  if ((data.preamble || "").trim()) lines.push(data.preamble!.trim(), "");

  const renderTasks = (groupId: string, depth: number) => {
    for (const t of byGroup.get(groupId) || []) {
      const heading = "#".repeat(Math.min(depth + 1, 6));
      const status = statusToken(t.status);
      const tagNames = (t.tagIds || [])
        .map((id) => tagsById.get(id)?.name)
        .filter(Boolean) as string[];
      const tagPart = tagNames.length
        ? ` · ${tagNames.map((n) => `\`${n}\``).join(" · ")}`
        : "";
      const idPart = t.id ? ` \`${t.id}\`` : "";
      lines.push(`${heading} ${t.name} \`${status}\`${tagPart}${idPart}`, "");
      const desc = (t.description || "").trim();
      if (desc) lines.push(desc, "");
      const tagIds = (t.tagIds || []).filter(Boolean);
      if (tagIds.length) {
        lines.push(`_Tags: ${tagIds.join(", ")}`, "");
      }
      const edgeLines = formatEdgeLines({
        dependsOn: t.dependsOnIds,
        utilizes: t.utilizeIds,
        mayUtilize: t.mayUtilizeIds,
      });
      if (edgeLines.length) lines.push(...edgeLines, "");
    }
  };

  const renderGroup = (g: (typeof groups)[number], depth: number) => {
    const heading = "#".repeat(Math.min(depth, 6));
    const idPart = g.id ? ` \`${g.id}\`` : "";
    lines.push(`${heading} ${g.name}${idPart}`, "");
    const groupBody = (g.body || "").trim();
    if (groupBody) lines.push(groupBody, "");
    const groupDeps = formatEdgeLines({ dependsOn: g.dependsOnIds });
    if (groupDeps.length) lines.push(...groupDeps, "");
    renderTasks(g.id, depth);
    for (const child of children.get(g.id) || []) {
      renderGroup(child, depth + 1);
    }
  };

  if (roots.length === 0 && tasks.length) {
    lines.push("## Tasks `g_imported`", "");
    renderTasks("_none", 2);
  } else {
    for (const g of roots) renderGroup(g, 2);
  }

  const notes = (data.notes || []).filter(
    (n) => (n.title || "").trim() || (n.content || "").trim(),
  );
  if (notes.length) {
    lines.push("## Notes", "");
    const exportTasks: NamedEntity[] = (data.tasks ?? []).flatMap((t) =>
      t.id ? [{ id: t.id, name: t.name }] : [],
    );
    for (const n of notes) {
      const noteTitle = (n.title || "").trim() || "Untitled note";
      const idPart = n.id ? ` \`${n.id}\`` : "";
      lines.push(`### ${noteTitle}${idPart}`, "");
      const content = (n.content || "").trim();
      if (content) lines.push(content, "");
      const linkLines = formatNoteLinkLines(n, {
        groups: data.groups,
        tasks: exportTasks,
        tags: data.tags,
      });
      if (linkLines.length) lines.push(...linkLines, "");
    }
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
