import { z } from "zod";
import {
  looksLikeOutlineMarkdown,
  markdownToOutline,
} from "./outline-md";
import {
  looksLikeStoryMarkdown,
  markdownToStory,
} from "./story-md";

export const MAX_SAVE_BYTES = 12 * 1024 * 1024;

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const rec = z.record(z.string(), z.unknown());

/** In-memory outline shape produced by markdownToOutline — not a file format. */
const outlineSchema = z
  .object({
    format: z.literal("bpmanager-outline").optional(),
    groups: z.array(rec),
    tasks: z.array(rec),
  })
  .passthrough();

/** In-memory story shape produced by markdownToStory — not a file format. */
const storySchema = z
  .object({
    format: z.literal("bpstories-timeline").optional(),
  })
  .passthrough();

export function stripDangerousKeys(value: unknown, depth = 0): unknown {
  if (depth > 48) return null;
  if (Array.isArray(value)) {
    return value.map((v) => stripDangerousKeys(v, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      out[k] = stripDangerousKeys(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * True when `raw` is a post-markdown in-memory outline/story payload.
 * Never used to accept raw JSON outline *files* — those are rejected in parseSaveText.
 */
export function isRecognizedSave(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const o = raw as Record<string, unknown>;
  if (o.format === "bpstories-timeline") {
    return storySchema.safeParse(raw).success;
  }
  if (o.format === "bpmanager-outline") {
    return outlineSchema.safeParse(raw).success;
  }
  if (
    Array.isArray(o.groups) &&
    Array.isArray(o.tasks) &&
    !Array.isArray(o.projects)
  ) {
    return outlineSchema.safeParse(raw).success;
  }
  const events = o.events ?? o.storyEvents;
  const entries = o.indexEntries ?? o.storyIndexEntries;
  if (Array.isArray(events) && Array.isArray(entries)) {
    return storySchema.safeParse(raw).success;
  }
  return false;
}

/** In-memory outline payload (from markdown conversion), not a .json file. */
export function isOutlineFile(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (o.format === "bpstories-timeline") return false;
  if (Array.isArray(o.projects)) return false;
  return Array.isArray(o.groups) && Array.isArray(o.tasks);
}

/** In-memory story payload (from markdown conversion). */
export function isStoryFile(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (o.format === "bpstories-timeline") return true;
  if (o.format === "bpmanager-outline") return false;
  if (Array.isArray(o.projects)) return false;
  const events = o.events ?? o.storyEvents;
  const entries = o.indexEntries ?? o.storyIndexEntries;
  return Array.isArray(events) && Array.isArray(entries);
}

/** Reject legacy outline `.json` paths (settings bp-data.json is unrelated). */
export function isOutlineJsonPath(path: string | null | undefined): boolean {
  if (!path || typeof path !== "string") return false;
  return /\.json$/i.test(path.trim());
}

/** Markdown outline/story paths we may open, watch, or overwrite. */
export function isOutlineMarkdownPath(path: string | null | undefined): boolean {
  if (!path || typeof path !== "string") return false;
  return /\.(md|markdown)$/i.test(path.trim());
}

export type ParseSaveResult =
  | { ok: true; data: unknown }
  | { ok: false; reason: "invalid" | "too-large" };

/**
 * Parse markdown outline or story files only.
 * Raw JSON (including format: "bpmanager-outline") is never imported.
 */
export function parseSaveText(text: string): ParseSaveResult {
  if (typeof text !== "string" || text.length > MAX_SAVE_BYTES) {
    return { ok: false, reason: "too-large" };
  }
  const trimmed = text.replace(/^\uFEFF/, "").trim();

  // Hard-reject JSON text — outlines are markdown-only.
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return { ok: false, reason: "invalid" };
  }

  if (looksLikeOutlineMarkdown(trimmed)) {
    try {
      const outline = markdownToOutline(trimmed);
      const clean = stripDangerousKeys(outline);
      if (!isRecognizedSave(clean)) return { ok: false, reason: "invalid" };
      return { ok: true, data: clean };
    } catch {
      return { ok: false, reason: "invalid" };
    }
  }

  if (looksLikeStoryMarkdown(trimmed)) {
    try {
      const story = markdownToStory(trimmed);
      const clean = stripDangerousKeys(story);
      if (!isRecognizedSave(clean)) return { ok: false, reason: "invalid" };
      return { ok: true, data: clean };
    } catch {
      return { ok: false, reason: "invalid" };
    }
  }

  return { ok: false, reason: "invalid" };
}

export function importFailMessage(reason: "cancelled" | "invalid" | "too-large" | "unsupported") {
  if (reason === "too-large") return "File is too large.";
  if (reason === "invalid") return "Not a valid markdown outline or story file.";
  if (reason === "unsupported") return "Could not open a file picker.";
  return null;
}

export function importTextFailMessage(
  reason: "cancelled" | "invalid" | "too-large" | "unsupported",
) {
  if (reason === "too-large") return "File is too large.";
  if (reason === "invalid") return "Could not read that file.";
  if (reason === "unsupported") return "Could not open a file picker.";
  return null;
}
