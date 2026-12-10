import type { Tag, Task } from "./types";

const TAG_KEYWORDS: Record<string, string[]> = {
  design: ["design", "ui", "ux", "mockup", "wireframe", "figma", "visual"],
  engineering: ["code", "api", "bug", "fix", "implement", "refactor", "deploy", "test"],
  research: ["research", "investigate", "explore", "review", "analyze", "study"],
  writing: ["write", "docs", "documentation", "blog", "copy", "readme", "note"],
  meeting: ["meeting", "sync", "call", "standup", "review session"],
  planning: ["plan", "roadmap", "milestone", "sprint", "scope", "estimate"],
  marketing: ["launch", "announce", "campaign", "tweet", "social", "promo"],
};

/** Suggest tag names from task title/description. */
export function suggestTags(
  text: string,
  existing: Tag[],
): { existingIds: string[]; newNames: string[] } {
  const lower = text.toLowerCase();
  const existingIds: string[] = [];
  const newNames: string[] = [];

  for (const tag of existing) {
    if (lower.includes(tag.name.toLowerCase())) {
      existingIds.push(tag.id);
    }
  }

  for (const [name, keys] of Object.entries(TAG_KEYWORDS)) {
    if (existing.some((t) => t.name.toLowerCase() === name)) continue;
    if (keys.some((k) => lower.includes(k))) {
      newNames.push(name);
    }
  }

  return { existingIds, newNames: newNames.slice(0, 3) };
}

/** Break a task name/description into suggested related task titles. */
export function suggestRelatedTasks(name: string, description: string): string[] {
  const text = `${name}\n${description}`.trim();
  const bullets = text.match(/(?:^|\n)\s*(?:[-*]|\d+[.)])\s+(.+)/g);
  if (bullets && bullets.length >= 2) {
    return bullets
      .map((b) => b.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim())
      .filter(Boolean)
      .slice(0, 8);
  }

  const parts = name
    .split(/\s+and\s+|,\s*/i)
    .map((p) => p.trim())
    .filter((p) => p.length > 3 && p.length < 80);

  if (parts.length >= 2) {
    return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  }

  const base = name.replace(/[.!?]+$/, "").trim() || "Step";
  return [
    `Clarify scope for “${base}”`,
    `Draft initial approach`,
    `Implement core work`,
    `Review & polish`,
    `Mark done & capture notes`,
  ];
}

export const suggestSubtasks = suggestRelatedTasks;

/** Lightweight note summary (first sentences + headings). */
export function summarizeNote(content: string, maxSentences = 3): string {
  if (!content.trim()) return "Empty note.";

  const headings = [...content.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1]);
  const plain = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const sentences = plain
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  const bits: string[] = [];
  if (headings.length) {
    bits.push(`Topics: ${headings.slice(0, 4).join(" · ")}`);
  }
  bits.push(...sentences.slice(0, maxSentences));

  if (bits.length === 0) return plain.slice(0, 160) + (plain.length > 160 ? "…" : "");
  return bits.join(" ");
}

export function progressStats(tasks: Task[], deletedCount = 0) {
  const completed = tasks.filter((t) => t.status === "completed").length;
  const total = tasks.length;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, pct, deleted: deletedCount };
}
