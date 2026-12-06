/**
 * BPStories timeline markdown dialect (import/export only — not app settings).
 */
import type { IndexKind } from "@/lib/types";
import { INDEX_KINDS } from "@/lib/types";

export type StoryMarkdownPayload = {
  format: "bpstories-timeline";
  version: 1;
  exportedAt: string;
  storyName: string;
  indexEntries: Array<{
    name: string;
    kind: IndexKind;
    description: string;
    order: number;
  }>;
  events: Array<{
    name: string;
    description: string;
    era: string;
    year: number | null;
    month: number | null;
    day: number | null;
    order: number;
    indexNames: string[];
  }>;
};

const FORMAT_LINE = "_Format: bpstories-timeline v1_";

function asIndexKind(raw: string | undefined): IndexKind {
  const k = (raw ?? "").trim().toLowerCase();
  if (INDEX_KINDS.some((x) => x.id === k)) return k as IndexKind;
  return "object";
}

export function looksLikeStoryMarkdown(text: string): boolean {
  const t = text.replace(/^\uFEFF/, "").trim();
  if (!t.startsWith("#")) return false;
  if (new RegExp(FORMAT_LINE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(t)) {
    return true;
  }
  return /^##\s+(Index|Timeline)\b/im.test(t);
}

export function storyToMarkdown(data: StoryMarkdownPayload): string {
  const title = (data.storyName || "Untitled").trim() || "Untitled";
  const lines: string[] = [`# ${title}`, "", FORMAT_LINE, ""];

  lines.push("## Index", "");
  const entries = [...(data.indexEntries ?? [])].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name),
  );
  if (!entries.length) {
    lines.push("_No index entries_", "");
  } else {
    for (const e of entries) {
      lines.push(`### ${e.name.trim() || "Untitled"} \`${e.kind}\``, "");
      const desc = (e.description ?? "").trim();
      if (desc) lines.push(desc, "");
    }
  }

  lines.push("## Timeline", "");
  const events = [...(data.events ?? [])].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name),
  );
  if (!events.length) {
    lines.push("_No events_", "");
  } else {
    for (const ev of events) {
      lines.push(`### ${ev.name.trim() || "Untitled"}`, "");
      const desc = (ev.description ?? "").trim();
      if (desc) lines.push(desc, "");
      const dateParts: string[] = [];
      if (ev.era?.trim()) dateParts.push(ev.era.trim());
      if (ev.year != null) {
        let when = String(ev.year);
        if (ev.month != null) {
          when += `-${ev.month}`;
          if (ev.day != null) when += `-${ev.day}`;
        }
        dateParts.push(when);
      }
      if (dateParts.length) lines.push(`_Date: ${dateParts.join(" · ")}_`, "");
      if (ev.indexNames?.length) {
        lines.push(`_Index: ${ev.indexNames.join(", ")}_`, "");
      }
    }
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

export function markdownToStory(text: string): StoryMarkdownPayload {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  const lines = trimmed.split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  const h1 = lines[i]?.match(/^#\s+(.+)$/);
  const storyName = h1 ? h1[1].trim() : "Imported story";
  if (h1) i++;
  while (i < lines.length && !lines[i].trim()) i++;
  if (lines[i]?.trim() === FORMAT_LINE) i++;

  const indexEntries: StoryMarkdownPayload["indexEntries"] = [];
  const events: StoryMarkdownPayload["events"] = [];
  let section: "none" | "index" | "timeline" = "none";
  let cur: {
    name: string;
    kind?: IndexKind;
    description: string[];
    era?: string;
    year?: number | null;
    month?: number | null;
    day?: number | null;
    indexNames?: string[];
  } | null = null;

  const flushIndex = () => {
    if (!cur || section !== "index") return;
    indexEntries.push({
      name: cur.name,
      kind: cur.kind ?? "object",
      description: cur.description.join("\n").trim(),
      order: indexEntries.length,
    });
    cur = null;
  };

  const flushEvent = () => {
    if (!cur || section !== "timeline") return;
    events.push({
      name: cur.name,
      description: cur.description.join("\n").trim(),
      era: cur.era ?? "",
      year: cur.year ?? null,
      month: cur.month ?? null,
      day: cur.day ?? null,
      order: events.length,
      indexNames: cur.indexNames ?? [],
    });
    cur = null;
  };

  const parseDateLine = (raw: string) => {
    const m = raw.match(/^_Date:\s*(.+?)_?\s*$/i);
    if (!m || !cur) return;
    const parts = m[1].split("·").map((s) => s.trim());
    if (parts.length >= 2) {
      cur.era = parts[0];
      const iso = parts[1].match(/^(-?\d+)(?:-(\d+))?(?:-(\d+))?$/);
      if (iso) {
        cur.year = Number(iso[1]);
        cur.month = iso[2] ? Number(iso[2]) : null;
        cur.day = iso[3] ? Number(iso[3]) : null;
      }
    } else if (/^-?\d+/.test(parts[0])) {
      const iso = parts[0].match(/^(-?\d+)(?:-(\d+))?(?:-(\d+))?$/);
      if (iso) {
        cur.year = Number(iso[1]);
        cur.month = iso[2] ? Number(iso[2]) : null;
        cur.day = iso[3] ? Number(iso[3]) : null;
      }
    } else {
      cur.era = parts[0];
    }
  };

  for (; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) {
      if (cur) cur.description.push("");
      continue;
    }
    if (/^##\s+Index\b/i.test(t)) {
      flushEvent();
      section = "index";
      cur = null;
      continue;
    }
    if (/^##\s+Timeline\b/i.test(t)) {
      flushIndex();
      section = "timeline";
      cur = null;
      continue;
    }
    const h3 = t.match(/^###\s+(.+)$/);
    if (h3) {
      if (section === "index") {
        flushIndex();
        const m = h3[1].match(/^(.+?)\s+`([^`]+)`\s*$/);
        cur = {
          name: (m ? m[1] : h3[1]).trim() || "Untitled",
          kind: m ? asIndexKind(m[2]) : "object",
          description: [],
        };
      } else if (section === "timeline") {
        flushEvent();
        cur = { name: h3[1].trim() || "Untitled", description: [] };
      }
      continue;
    }
    if (/^_Index:\s*(.+?)_?\s*$/i.test(t)) {
      const m = t.match(/^_Index:\s*(.+?)_?\s*$/i);
      if (cur && m) {
        cur.indexNames = m[1]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      continue;
    }
    if (/^_Date:/i.test(t)) {
      parseDateLine(t);
      continue;
    }
    if (cur) cur.description.push(line);
  }
  flushIndex();
  flushEvent();

  return {
    format: "bpstories-timeline",
    version: 1,
    exportedAt: new Date().toISOString(),
    storyName,
    indexEntries,
    events,
  };
}
