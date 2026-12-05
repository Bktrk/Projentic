/** Shared note ↔ group/task/tag link export + import resolution. */

export type NoteLinkRefs = {
  groupIds: string[];
  taskIds: string[];
  tagIds: string[];
};

export type NamedEntity = { id: string; name: string };

export const NOTE_ENTITY_ID_RE = /^(g_|t_|tag_|n_)[a-z0-9]+$/i;

export type NoteLinkExportContext = {
  groups?: NamedEntity[];
  tasks?: NamedEntity[];
  tags?: NamedEntity[];
};

function refToExportToken(ref: string, list?: NamedEntity[]): string {
  if (!list?.length) return ref;
  const hit = list.find((e) => e.id === ref);
  // Prefer stable ids (same as Depends:/Uses:); fall back to name only if no id.
  return hit?.id ?? ref;
}

/** Write link lines. Prefer entity ids (same shape as Depends:/Uses:). */
export function formatNoteLinkLines(
  links: Partial<NoteLinkRefs>,
  ctx?: NoteLinkExportContext,
): string[] {
  const out: string[] = [];
  const groups = [...new Set((links.groupIds ?? []).map((id) => refToExportToken(id, ctx?.groups)).filter(Boolean))];
  const tasks = [...new Set((links.taskIds ?? []).map((id) => refToExportToken(id, ctx?.tasks)).filter(Boolean))];
  const tags = [...new Set((links.tagIds ?? []).map((id) => refToExportToken(id, ctx?.tags)).filter(Boolean))];
  if (groups.length) out.push(`Linked groups: ${groups.join(", ")}`);
  if (tasks.length) out.push(`Linked tasks: ${tasks.join(", ")}`);
  if (tags.length) out.push(`Linked tags: ${tags.join(", ")}`);
  return out;
}

/** Resolve markdown link refs (names or ids) into payload entity ids while parsing. */
export function resolveNoteLinksFromMarkdown(
  raw: NoteLinkRefs,
  ctx: {
    idByKey: Map<string, string>;
    groups: NamedEntity[];
    tasks: NamedEntity[];
    tags: NamedEntity[];
    ensureTag: (name: string) => NamedEntity;
  },
): NoteLinkRefs {
  const resolveList = (
    refs: string[],
    list: NamedEntity[],
    kind: "group" | "task" | "tag",
  ): string[] => {
    const out: string[] = [];
    for (const ref of refs) {
      const trimmed = ref.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();

      const mapped = ctx.idByKey.get(key);
      if (mapped) {
        out.push(mapped);
        continue;
      }

      if (NOTE_ENTITY_ID_RE.test(trimmed)) {
        const byId = list.find((e) => e.id.toLowerCase() === key);
        if (byId) {
          out.push(byId.id);
          continue;
        }
        // Keep the id on the note (groups/tasks/tags). Tags also enter the tag list.
        if (kind === "tag") {
          out.push(ctx.ensureTag(trimmed).id);
          continue;
        }
        out.push(trimmed);
        continue;
      }

      const byName = list.find((e) => e.name.toLowerCase() === key);
      if (byName) {
        out.push(byName.id);
        continue;
      }

      if (kind === "tag") {
        out.push(ctx.ensureTag(trimmed).id);
      }
    }
    return [...new Set(out)];
  };

  return {
    groupIds: resolveList(raw.groupIds, ctx.groups, "group"),
    taskIds: resolveList(raw.taskIds, ctx.tasks, "task"),
    tagIds: resolveList(raw.tagIds, ctx.tags, "tag"),
  };
}

export type NoteLinkImportContext = {
  payload: {
    groups?: NamedEntity[];
    tasks?: NamedEntity[];
    tags?: NamedEntity[];
  };
  groupIdMap: Record<string, string>;
  taskIdMap: Record<string, string>;
  tagIdMap: Record<string, string>;
  live: {
    groups: NamedEntity[];
    tasks: NamedEntity[];
    tags: NamedEntity[];
  };
  createTag: (name: string) => string;
};

/** Map parsed note links onto live project entities after outline import. */
export function resolveNoteLinksForImport(
  raw: Partial<NoteLinkRefs>,
  ctx: NoteLinkImportContext,
): NoteLinkRefs {
  const resolveOne = (
    ref: string,
    kind: "group" | "task" | "tag",
  ): string | null => {
    const trimmed = ref.trim();
    if (!trimmed) return null;
    const key = trimmed.toLowerCase();

    const map =
      kind === "group"
        ? ctx.groupIdMap
        : kind === "task"
          ? ctx.taskIdMap
          : ctx.tagIdMap;

    if (map[trimmed]) return map[trimmed];
    for (const [from, to] of Object.entries(map)) {
      if (from.toLowerCase() === key) return to;
    }

    const payloadList =
      kind === "group"
        ? (ctx.payload.groups ?? [])
        : kind === "task"
          ? (ctx.payload.tasks ?? [])
          : (ctx.payload.tags ?? []);

    const payloadById = payloadList.find((e) => e.id.toLowerCase() === key);
    if (payloadById && map[payloadById.id]) return map[payloadById.id];

    const payloadByName = payloadList.find((e) => e.name.toLowerCase() === key);
    if (payloadByName && map[payloadByName.id]) return map[payloadByName.id];

    const liveList =
      kind === "group"
        ? ctx.live.groups
        : kind === "task"
          ? ctx.live.tasks
          : ctx.live.tags;

    const liveById = liveList.find((e) => e.id.toLowerCase() === key);
    if (liveById) return liveById.id;

    const liveByName = liveList.find((e) => e.name.toLowerCase() === key);
    if (liveByName) return liveByName.id;

    const nameHint = payloadById?.name ?? payloadByName?.name ?? trimmed;
    if (nameHint && !NOTE_ENTITY_ID_RE.test(nameHint)) {
      const liveMatch = liveList.find(
        (e) => e.name.toLowerCase() === nameHint.toLowerCase(),
      );
      if (liveMatch) return liveMatch.id;
    }

    if (kind === "tag") {
      const createName = NOTE_ENTITY_ID_RE.test(trimmed)
        ? (payloadById?.name ?? trimmed)
        : trimmed;
      const id = ctx.createTag(createName);
      ctx.tagIdMap[trimmed] = id;
      if (payloadById) ctx.tagIdMap[payloadById.id] = id;
      ctx.live.tags.push({ id, name: createName });
      return id;
    }

    // Groups/tasks: keep raw id so the note still carries the link (UI can show it).
    // Same spirit as keeping Depends: ids that remap later — do not silently drop.
    if (NOTE_ENTITY_ID_RE.test(trimmed)) {
      return trimmed;
    }

    return null;
  };

  const resolveList = (
    refs: string[] | undefined,
    kind: "group" | "task" | "tag",
  ) =>
    [
      ...new Set(
        (refs ?? [])
          .map((ref) => resolveOne(ref, kind))
          .filter((id): id is string => !!id),
      ),
    ];

  return {
    groupIds: resolveList(raw.groupIds, "group"),
    taskIds: resolveList(raw.taskIds, "task"),
    tagIds: resolveList(raw.tagIds, "tag"),
  };
}

/** Resolve note links when importing a standalone `.md` note into a project. */
export function resolveNoteLinksInProject(
  raw: NoteLinkRefs,
  entities: NoteLinkExportContext,
  createTag?: (name: string) => string,
): NoteLinkRefs {
  const resolveList = (
    refs: string[],
    list: NamedEntity[],
    kind: "group" | "task" | "tag",
  ): string[] => {
    const out: string[] = [];
    for (const ref of refs) {
      const trimmed = ref.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();

      const byId = list.find((e) => e.id.toLowerCase() === key);
      if (byId) {
        out.push(byId.id);
        continue;
      }

      const byName = list.find((e) => e.name.toLowerCase() === key);
      if (byName) {
        out.push(byName.id);
        continue;
      }

      if (kind === "tag" && createTag) {
        const id = createTag(trimmed);
        list.push({ id, name: trimmed });
        out.push(id);
        continue;
      }

      // Keep group/task ids on the note even if not in this project yet.
      if ((kind === "group" || kind === "task") && NOTE_ENTITY_ID_RE.test(trimmed)) {
        out.push(trimmed);
      }
    }
    return [...new Set(out)];
  };

  const groups = [...(entities.groups ?? [])];
  const tasks = [...(entities.tasks ?? [])];
  const tags = [...(entities.tags ?? [])];

  return {
    groupIds: resolveList(raw.groupIds, groups, "group"),
    taskIds: resolveList(raw.taskIds, tasks, "task"),
    tagIds: resolveList(raw.tagIds, tags, "tag"),
  };
}
