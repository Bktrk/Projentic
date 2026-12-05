/** Note markdown helpers. Outline dialect lives in outline-md.ts. */

import {
  formatNoteLinkLines,
  resolveNoteLinksInProject,
  type NoteLinkExportContext,
  type NoteLinkRefs,
} from "./note-links";

export {
  formatNoteLinkLines,
  resolveNoteLinksInProject,
  type NoteLinkRefs,
  type NoteLinkExportContext,
} from "./note-links";

function stripNoteLinkLines(body: string): {
  body: string;
  links: { groupIds: string[]; taskIds: string[]; tagIds: string[] };
} {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const links = { groupIds: [] as string[], taskIds: [] as string[], tagIds: [] as string[] };
  const pattern = /^(?:_?)(Linked groups|Linked tasks|Linked tags):\s*(.+?)(?:_)?\s*$/i;
  while (lines.length) {
    const last = (lines[lines.length - 1] ?? "").trim();
    if (!last) {
      lines.pop();
      continue;
    }
    const match = last.match(pattern);
    if (!match) break;
    lines.pop();
    const refs = match[2].split(",").map((part) => part.trim()).filter(Boolean);
    const kind = match[1].toLowerCase();
    if (kind === "linked groups") links.groupIds.push(...refs);
    else if (kind === "linked tasks") links.taskIds.push(...refs);
    else links.tagIds.push(...refs);
  }
  return { body: lines.join("\n").trim(), links };
}

/** Safe filename stem from a title or name. */
export function safeMarkdownStem(name: string): string {
  const stem = name
    .trim()
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return stem || "untitled";
}

/** Derive a note title from an imported filename. */
export function titleFromMarkdownFilename(filename: string): string {
  const base = filename
    .replace(/^.*[/\\]/, "")
    .replace(/\.(md|markdown|txt)$/i, "");
  const title = base.replace(/[-_]+/g, " ").trim();
  return title || "Untitled";
}

export function noteToMarkdown(
  title: string,
  content: string,
  links?: {
    taskIds?: string[];
    groupIds?: string[];
    tagIds?: string[];
  },
  entities?: NoteLinkExportContext,
): string {
  const body = content.trimStart();
  const heading = `# ${title.trim() || "Untitled"}`;
  const parts: string[] = [];
  if (body.startsWith("# ")) {
    parts.push(body.endsWith("\n") ? body.trimEnd() : body);
  } else if (!body) {
    parts.push(heading);
  } else {
    parts.push(heading, "", body);
  }
  const linkLines = formatNoteLinkLines(links ?? {}, entities);
  if (linkLines.length) {
    if (parts.length) parts.push("");
    parts.push(...linkLines);
  }
  return `${parts.join("\n")}\n`;
}

export function markdownToNote(
  text: string,
  fallbackTitle = "Untitled",
): {
  title: string;
  content: string;
  taskIds: string[];
  groupIds: string[];
  tagIds: string[];
} {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  const h1 = lines[i]?.match(/^#\s+(.+)$/);
  const title = h1 ? h1[1].trim() : fallbackTitle;
  if (h1) i++;
  while (i < lines.length && !lines[i].trim()) i++;
  const raw = lines.slice(i).join("\n").trimStart();
  const { body, links } = stripNoteLinkLines(raw);
  return {
    title,
    content: body,
    taskIds: links.taskIds,
    groupIds: links.groupIds,
    tagIds: links.tagIds,
  };
}
