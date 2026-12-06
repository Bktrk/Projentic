import type { IndexKind, StoryEvent, StoryIndexEntry } from "@/lib/types";
import { INDEX_KINDS } from "@/lib/types";

export function kindLabel(kind: IndexKind): string {
  return INDEX_KINDS.find((k) => k.id === kind)?.label ?? kind;
}

export type EventDate = Pick<StoryEvent, "era" | "year" | "month" | "day">;

export type LegacyStoryEvent = Partial<StoryEvent> & {
  date?: string;
};

export function parseLegacyDate(raw: string): EventDate {
  const t = raw.trim();
  if (!t) return { era: "", year: null, month: null, day: null };
  const iso = t.match(/^(-?\d{1,6})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return {
      era: "",
      year: Number(iso[1]),
      month: clampInt(iso[2], 1, 12),
      day: clampInt(iso[3], 1, 31),
    };
  }
  const yearMatch = t.match(/-?\d+/);
  if (yearMatch) {
    const year = Number(yearMatch[0]);
    const era = t
      .replace(yearMatch[0], "")
      .replace(/\byear\b/gi, "")
      .replace(/[,\s]+/g, " ")
      .trim();
    return { era, year, month: null, day: null };
  }
  return { era: t, year: null, month: null, day: null };
}

function clampInt(v: string, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function migrateStoryEvent(
  raw: LegacyStoryEvent & { id: string; storyId: string; name: string },
): StoryEvent {
  const hasYear = typeof raw.year === "number" || raw.year === null;
  const parsed = hasYear
    ? {
        era: raw.era ?? "",
        year: raw.year ?? null,
        month: raw.month ?? null,
        day: raw.day ?? null,
      }
    : parseLegacyDate(raw.date ?? "");
  return {
    id: raw.id,
    storyId: raw.storyId,
    name: raw.name,
    description: raw.description ?? "",
    era: parsed.era,
    year: parsed.year,
    month: parsed.month,
    day: parsed.day,
    order: raw.order ?? 0,
    indexIds: raw.indexIds ?? [],
    createdAt: raw.createdAt ?? new Date().toISOString(),
  };
}

export function migrateStoryEvents(
  events: Array<LegacyStoryEvent & { id: string; storyId: string; name: string }> | undefined,
): StoryEvent[] {
  return (events ?? []).map(migrateStoryEvent);
}

export function formatEventDate(ev: EventDate): string {
  const era = ev.era.trim();
  let when = "";
  if (ev.year != null) {
    if (ev.month != null) {
      when =
        ev.day != null
          ? `${ev.year}-${ev.month}-${ev.day}`
          : `${ev.year}-${ev.month}`;
    } else {
      when = `Year ${ev.year}`;
    }
  }
  if (era && when) return `${era} · ${when}`;
  return era || when;
}

export function compareEventDate(a: EventDate, b: EventDate): number {
  if (a.year == null && b.year == null) return 0;
  if (a.year == null) return 1;
  if (b.year == null) return -1;
  if (a.year !== b.year) return a.year - b.year;
  const am = a.month ?? 0;
  const bm = b.month ?? 0;
  if (am !== bm) return am - bm;
  return (a.day ?? 0) - (b.day ?? 0);
}

export function eventsForStory(
  events: StoryEvent[] | undefined,
  storyId: string | null,
): StoryEvent[] {
  if (!storyId) return [];
  return (events ?? [])
    .filter((e) => e.storyId === storyId)
    .slice()
    .sort((a, b) => {
      const d = compareEventDate(a, b);
      if (d !== 0) return d;
      return a.order - b.order || a.createdAt.localeCompare(b.createdAt);
    });
}

export function erasInStory(
  events: StoryEvent[] | undefined,
  storyId: string | null,
): string[] {
  if (!storyId) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of events ?? []) {
    if (e.storyId !== storyId) continue;
    const era = e.era.trim();
    if (!era) continue;
    const key = era.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(era);
  }
  return out;
}

export function indexForStory(
  entries: StoryIndexEntry[] | undefined,
  storyId: string | null,
): StoryIndexEntry[] {
  if (!storyId) return [];
  return (entries ?? [])
    .filter((e) => e.storyId === storyId)
    .slice()
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function groupIndexByKind(entries: StoryIndexEntry[]) {
  return INDEX_KINDS.map((k) => ({
    ...k,
    items: entries.filter((e) => e.kind === k.id),
  }));
}

export type MentionHit = {
  id: string;
  name: string;
  start: number;
  end: number;
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-name hits in `text`. Longer names win overlapping ranges. */
export function findMentionHits(
  text: string,
  entries: Array<{ id: string; name: string }>,
  omitId?: string | null,
): MentionHit[] {
  if (!text) return [];
  const candidates = entries
    .filter((e) => e.id !== omitId && e.name.trim().length >= 2)
    .sort((a, b) => b.name.trim().length - a.name.trim().length);
  const occupied: Array<[number, number]> = [];
  const hits: MentionHit[] = [];

  for (const e of candidates) {
    const name = e.name.trim();
    const re = new RegExp(
      `(^|[^\\p{L}\\p{N}_])(${escapeRegExp(name)})(?=$|[^\\p{L}\\p{N}_])`,
      "giu",
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const start = m.index + m[1].length;
      const end = start + m[2].length;
      if (occupied.some(([a, b]) => start < b && end > a)) continue;
      occupied.push([start, end]);
      hits.push({ id: e.id, name: m[2], start, end });
    }
  }

  return hits.sort((a, b) => a.start - b.start);
}

export function mentionedIndexIds(
  text: string,
  entries: Array<{ id: string; name: string }>,
  omitId?: string | null,
): string[] {
  return [...new Set(findMentionHits(text, entries, omitId).map((h) => h.id))];
}

export function eventLinkText(
  ev: Pick<StoryEvent, "name" | "description" | "era" | "year" | "month" | "day">,
): string {
  return `${ev.name}\n${ev.description}\n${formatEventDate(ev)}`;
}

export function mergeIndexIds(current: string[], extra: string[]): string[] {
  if (extra.length === 0) return current;
  const set = new Set(current);
  let changed = false;
  for (const id of extra) {
    if (!set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  return changed ? [...set] : current;
}

/** Stored links plus any index names currently written in the event. */
export function linkedIndexIds(
  ev: Pick<StoryEvent, "name" | "description" | "era" | "year" | "month" | "day" | "indexIds">,
  entries: Array<{ id: string; name: string }>,
): string[] {
  return mergeIndexIds(ev.indexIds ?? [], mentionedIndexIds(eventLinkText(ev), entries));
}

export function eventsMentioning(
  events: StoryEvent[] | undefined,
  entry: Pick<StoryIndexEntry, "id" | "name" | "storyId">,
): StoryEvent[] {
  const needle = { id: entry.id, name: entry.name };
  return (events ?? []).filter((ev) => {
    if (ev.storyId !== entry.storyId) return false;
    if (ev.indexIds.includes(entry.id)) return true;
    return mentionedIndexIds(eventLinkText(ev), [needle]).includes(entry.id);
  });
}

export function indexesMentioning(
  entries: StoryIndexEntry[] | undefined,
  entry: Pick<StoryIndexEntry, "id" | "name" | "storyId">,
): StoryIndexEntry[] {
  const needle = { id: entry.id, name: entry.name };
  return (entries ?? []).filter((other) => {
    if (other.id === entry.id || other.storyId !== entry.storyId) return false;
    return mentionedIndexIds(other.description, [needle], other.id).includes(
      entry.id,
    );
  });
}
