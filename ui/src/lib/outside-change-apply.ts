/**
 * Disk → Zustand hard replace.
 * Disk MD is SoT for that project's outline slices — no name-match / keep-live-ids.
 */
import {
  isOutlineFile,
  isStoryFile,
  parseSaveText,
  stripDangerousKeys,
} from "@/lib/save-io";
import { useStore } from "@/lib/store";
import {
  acceptBaseline,
  beginApplyingFromDisk,
  clearDismissedOutsideChange,
  endApplyingFromDisk,
  getCollidePending,
  hashText,
  normalizeFsPath,
  type OutsideChangePrompt,
} from "@/lib/watched-file";
import { invoke } from "@tauri-apps/api/core";
import { uid } from "@/lib/utils";
import { beginExternalEdit, endExternalEdit } from "@/lib/history";

type DiskGroup = {
  id: string;
  name: string;
  parentId?: string | null;
  color?: string | null;
  colorOffset?: { h: number; s: number; l: number } | null;
  dependsOnIds?: string[];
  order?: number;
  graphX?: number | null;
  graphY?: number | null;
};

type DiskTask = {
  id: string;
  name: string;
  description?: string;
  status?: string;
  kanbanColumn?: string;
  groupId: string;
  tagIds?: string[];
  dueDate?: string | null;
  dependsOnIds?: string[];
  utilizeIds?: string[];
  mayUtilizeIds?: string[];
  order?: number;
  createdAt?: string;
  graphX?: number | null;
  graphY?: number | null;
};

type DiskTag = { id: string; name: string; color?: string };
type DiskNote = {
  id?: string;
  title?: string;
  content?: string;
  taskIds?: string[];
  groupIds?: string[];
  tagIds?: string[];
};

type DiskOutline = {
  groups?: DiskGroup[];
  tasks?: DiskTask[];
  tags?: DiskTag[];
  notes?: DiskNote[];
  projectName?: string;
  mode?: "review" | "build" | null;
};

function completedFromDisk(t: DiskTask): boolean {
  return (
    t.status === "completed" ||
    t.status === "done" ||
    t.kanbanColumn === "done"
  );
}

function groupDepth(all: DiskGroup[], g: DiskGroup): number {
  let d = 0;
  let p = g.parentId ?? null;
  const seen = new Set<string>();
  const byId = new Map(all.map((x) => [x.id, x]));
  while (p && byId.has(p) && !seen.has(p)) {
    seen.add(p);
    d += 1;
    p = byId.get(p)!.parentId ?? null;
  }
  return d;
}

function projectIdForWatchedPath(path: string): string | null {
  const key = normalizeFsPath(path);
  const s = useStore.getState();
  const hit = s.projects.find(
    (p) => p.sourcePath && normalizeFsPath(p.sourcePath) === key,
  );
  return hit?.id ?? s.activeProjectId;
}

function mintGroupId(raw: string | undefined, used: Set<string>): string {
  const candidate =
    raw && /^g_[a-z0-9]+$/i.test(raw) ? raw : uid("g_");
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  const next = uid("g_");
  used.add(next);
  return next;
}

function mintTaskId(raw: string | undefined, used: Set<string>): string {
  const candidate =
    raw && /^t_[a-z0-9]+$/i.test(raw) ? raw : uid("t_");
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  const next = uid("t_");
  used.add(next);
  return next;
}

function mintTagId(raw: string | undefined, used: Set<string>): string {
  const candidate =
    raw && /^(tag_)?[a-z0-9_]+$/i.test(raw) && raw.length > 0
      ? raw.startsWith("tag_")
        ? raw
        : raw.startsWith("tag")
          ? raw
          : `tag_${raw}`
      : uid("tag_");
  // Prefer disk id as-is when unique
  const prefer = raw && !used.has(raw) ? raw : null;
  if (prefer) {
    used.add(prefer);
    return prefer;
  }
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  const next = uid("tag_");
  used.add(next);
  return next;
}

function mintNoteId(raw: string | undefined, used: Set<string>): string {
  const candidate =
    raw && /^n_[a-z0-9]+$/i.test(raw) ? raw : uid("n_");
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  const next = uid("n_");
  used.add(next);
  return next;
}

/**
 * hard disk→store replace; no name-merge.
 * Prefer disk ids (g_/t_/…); remap edges by id map; drop live rows absent from disk.
 */
export function applyOutlineHardReplace(projectId: string, raw: unknown) {
  const disk = stripDangerousKeys(raw) as DiskOutline;
  const prev = useStore.getState();
  const now = new Date().toISOString();

  const diskGroups = [...(disk.groups ?? [])].sort(
    (a, b) =>
      groupDepth(disk.groups ?? [], a) - groupDepth(disk.groups ?? [], b),
  );
  const diskTasks = disk.tasks ?? [];
  const diskTags = disk.tags ?? [];
  const diskNotes = disk.notes ?? [];

  const usedTagIds = new Set<string>();
  const usedGroupIds = new Set<string>();
  const usedTaskIds = new Set<string>();
  const usedNoteIds = new Set<string>();

  const tagIdMap = new Map<string, string>();
  const nextTags = [...prev.tags.filter((t) => t.projectId !== projectId)];
  for (const tag of diskTags) {
    const id = mintTagId(tag.id, usedTagIds);
    tagIdMap.set(tag.id, id);
    nextTags.push({
      id,
      projectId,
      name: tag.name,
      color: tag.color ?? "#888888",
    });
  }

  const groupIdMap = new Map<string, string>();
  const nextGroupsProj: typeof prev.groups = [];
  for (const g of diskGroups) {
    const id = mintGroupId(g.id, usedGroupIds);
    groupIdMap.set(g.id, id);
    const parentLive = g.parentId
      ? (groupIdMap.get(g.parentId) ?? null)
      : null;
    nextGroupsProj.push({
      id,
      projectId,
      name: g.name,
      parentId: parentLive,
      color: g.color ?? null,
      colorOffset:
        g.colorOffset &&
        typeof g.colorOffset === "object" &&
        "h" in g.colorOffset
          ? g.colorOffset
          : null,
      dependsOnIds: [],
      order: g.order ?? nextGroupsProj.length,
      graphX: g.graphX ?? null,
      graphY: g.graphY ?? null,
    });
  }
  for (const g of nextGroupsProj) {
    const diskG = diskGroups.find((d) => groupIdMap.get(d.id) === g.id);
    if (!diskG?.dependsOnIds?.length) {
      g.dependsOnIds = [];
      continue;
    }
    g.dependsOnIds = diskG.dependsOnIds.map(
      (id) => groupIdMap.get(id) ?? id,
    );
  }

  const firstGroupId = nextGroupsProj[0]?.id ?? null;

  const taskIdMap = new Map<string, string>();
  const nextTasksProj: typeof prev.tasks = [];
  for (const t of diskTasks) {
    const name = (t.name ?? "").trim();
    if (!name) continue;
    const liveGroupId = groupIdMap.get(t.groupId) ?? firstGroupId;
    if (!liveGroupId) continue;

    const completed = completedFromDisk(t);
    const id = mintTaskId(t.id, usedTaskIds);
    taskIdMap.set(t.id, id);

    const tagIds = (t.tagIds ?? [])
      .map((tid) => tagIdMap.get(tid) ?? tid)
      .filter(Boolean);

    nextTasksProj.push({
      id,
      projectId,
      name,
      description: t.description ?? "",
      status: completed ? "completed" : "active",
      tagIds,
      groupId: liveGroupId,
      dependsOnIds: [],
      utilizeIds: [],
      mayUtilizeIds: [],
      createdAt: t.createdAt ?? now,
      completedAt: completed ? now : null,
      dueDate: t.dueDate ?? null,
      order: t.order ?? nextTasksProj.length,
      kanbanColumn: completed ? "done" : "todo",
      completionImage: null,
      graphX: t.graphX ?? null,
      graphY: t.graphY ?? null,
    });
  }

  for (const t of nextTasksProj) {
    const diskT = diskTasks.find((d) => taskIdMap.get(d.id) === t.id);
    if (!diskT) continue;
    const remap = (ids: string[] | undefined) =>
      [...new Set((ids ?? []).map((id) => taskIdMap.get(id) ?? id))];
    t.dependsOnIds = remap(diskT.dependsOnIds);
    t.utilizeIds = remap(diskT.utilizeIds);
    t.mayUtilizeIds = remap(diskT.mayUtilizeIds);
  }

  const nextNotesProj: NonNullable<typeof prev.notes> = [];
  for (const n of diskNotes) {
    const title = (n.title ?? "").trim() || "Untitled";
    const id = mintNoteId(n.id, usedNoteIds);
    nextNotesProj.push({
      id,
      projectId,
      title,
      content: n.content ?? "",
      taskIds: (n.taskIds ?? [])
        .map((xid) => taskIdMap.get(xid) ?? xid)
        .filter(Boolean),
      groupIds: (n.groupIds ?? [])
        .map((xid) => groupIdMap.get(xid) ?? xid)
        .filter(Boolean),
      tagIds: (n.tagIds ?? [])
        .map((xid) => tagIdMap.get(xid) ?? xid)
        .filter(Boolean),
      createdAt: now,
      updatedAt: now,
    });
  }

  const stillSelected =
    nextTasksProj.find((t) => t.id === prev.selectedTaskId)?.id ??
    nextTasksProj[0]?.id ??
    null;
  const stillMulti = (prev.selectedTaskIds ?? []).filter((id) =>
    nextTasksProj.some((t) => t.id === id),
  );

  const projects = prev.projects.map((p) =>
    p.id === projectId
      ? {
          ...p,
          name: disk.projectName || p.name,
          markdownMode: disk.mode ?? null,
        }
      : p,
  );

  useStore.setState({
    projects,
    tags: nextTags,
    groups: [
      ...prev.groups.filter((g) => g.projectId !== projectId),
      ...nextGroupsProj,
    ],
    tasks: [
      ...prev.tasks.filter((t) => t.projectId !== projectId),
      ...nextTasksProj,
    ],
    notes: [
      ...(prev.notes ?? []).filter((n) => n.projectId !== projectId),
      ...nextNotesProj,
    ],
    selectedTaskId: stillSelected,
    selectedTaskIds:
      stillMulti.length > 0
        ? stillMulti
        : stillSelected
          ? [stillSelected]
          : [],
  });
}

function replaceStory(storyId: string, data: unknown) {
  const s = useStore.getState();
  useStore.setState({
    storyEvents: (s.storyEvents ?? []).filter((e) => e.storyId !== storyId),
    storyIndexEntries: (s.storyIndexEntries ?? []).filter(
      (e) => e.storyId !== storyId,
    ),
  });
  s.importStoryFile(data, { intoStoryId: storyId });
}

/** @deprecated — hard replace always installs disk; never skip as "matches". */
export async function diskMatchesOpenOutline(
  _prompt: OutsideChangePrompt,
): Promise<boolean> {
  return false;
}

async function applyParsedPayload(
  path: string,
  data: unknown,
  diskHash: string,
): Promise<void> {
  const clean = stripDangerousKeys(data);
  const s = useStore.getState();
  const boundId = projectIdForWatchedPath(path);

  if (isStoryFile(clean)) {
    if (s.activeStoryId) {
      replaceStory(s.activeStoryId, clean);
    } else {
      s.importStoryFile(clean);
    }
  } else if (isOutlineFile(clean)) {
    if (!boundId) {
      throw new Error("No project bound to that file path");
    }
    applyOutlineHardReplace(boundId, clean);
  } else {
    throw new Error("Not an outline or story payload");
  }

  acceptBaseline(path, diskHash);
  clearDismissedOutsideChange();
}

/**
 * applyFromDisk: re-read → parse → hard replace → baseline.
 * Optional expectedGen: drop if collide pending gen no longer matches.
 */
export async function applyOverwriteFromPath(
  path: string,
  opts?: { expectedGen?: number },
): Promise<void> {
  if (opts?.expectedGen != null) {
    const pending = getCollidePending();
    if (pending && pending.gen !== opts.expectedGen) {
      throw new Error("Newer disk change superseded this collide — reopen");
    }
  }

  beginApplyingFromDisk();
  beginExternalEdit(path);
  try {
    const text = await invoke<string>("read_text_path", { path });
    const parsed = parseSaveText(text);
    if (!parsed.ok) {
      throw new Error(
        parsed.reason === "too-large"
          ? "File is too large"
          : "Could not parse file on disk",
      );
    }
    const diskHash = await hashText(text);
    await applyParsedPayload(path, parsed.data, diskHash);
  } finally {
    endExternalEdit(path);
    endApplyingFromDisk();
  }
}

/** Silent clean path — same hard replace, no dialog. */
export async function applyFromDisk(path: string): Promise<void> {
  await applyOverwriteFromPath(path);
}

/** @deprecated snapshot may be stale — use applyOverwriteFromPath */
export async function applyOverwriteFromDisk(
  prompt: OutsideChangePrompt,
): Promise<void> {
  await applyOverwriteFromPath(prompt.path, { expectedGen: prompt.gen });
}
