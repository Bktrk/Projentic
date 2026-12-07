/**
 * App-wide undo/redo for project data.
 *
 * One choke point: a store subscriber diffs every state change per project
 * (project fields + its tasks, groups, tags, notes, trash and checklists) and
 * pushes the previous slice onto that project's stack. Nothing has to call it.
 * Store actions are wrapped only to name the step ("add tag") and to coalesce
 * bursts (typing, repeated node moves). Settings, view and selection state are
 * never part of a slice, so they are never recorded.
 *
 * Undo/redo is a plain setState, so it saves through the normal workspace
 * save (md + sidecar) and the Rust self-write check keeps it from reloading.
 */
import type { StoreApi } from "zustand";
import type {
  AppData,
  CustomChecklist,
  DeletedTask,
  Note,
  Project,
  Tag,
  Task,
  TaskGroup,
} from "./types";

export type HistoryState = AppData & {
  selectedTaskIds: string[];
  graphEgoTaskId: string | null;
  graphScopeGroupId: string | null;
  checklistFilterTaskId: string | null;
  calendarDetailOpen: boolean;
};

/** Per-project data arrays. Every item carries `projectId`. */
export const SLICE_KEYS = [
  "tasks",
  "groups",
  "tags",
  "notes",
  "deletedTasks",
  "customChecklists",
] as const;
type SliceKey = (typeof SLICE_KEYS)[number];

/** Project fields that are outline data. Settings, layer, color and path are not. */
export const PROJECT_DATA_KEYS = [
  "name",
  "description",
  "markdownExportedAt",
  "markdownVersion",
  "markdownMode",
] as const;
type ProjectData = Pick<Project, (typeof PROJECT_DATA_KEYS)[number]>;

export type ProjectSlice = {
  project: ProjectData;
  tasks: Task[];
  groups: TaskGroup[];
  tags: Tag[];
  notes: Note[];
  deletedTasks: DeletedTask[];
  customChecklists: CustomChecklist[];
};

/** Name of a step for a store action, from its arguments. null = not project data. */
export type ActionLabel = string | ((...args: any[]) => string);

type Entry = {
  seq: number;
  label: string;
  /** Coalesce key; null = sealed, the next change starts a new step. */
  key: string | null;
  at: number;
  slice: ProjectSlice;
  /** Store action call that made it; every set inside one call is one step. */
  call: number;
};

type Stacks = { undo: Entry[]; redo: Entry[] };

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 500;
export const EXTERNAL_EDIT_LABEL = "bot edit";

type Options<S extends HistoryState> = {
  labels: Record<string, ActionLabel | null>;
  /** Actions whose repeats on the same target within COALESCE_MS merge into one step. */
  coalesce: ReadonlySet<string>;
  /** Projects a Ctrl+Z may reach (focused + layers on screen). */
  visibleProjectIds: (s: S) => Set<string>;
};

type Item = { id: string; projectId: string };

let api: StoreApi<HistoryState> | null = null;
let options: Options<any> | null = null;
const stacks = new Map<string, Stacks>();
let enabled = false;
let applying = false;
let untrackedDepth = 0;
let seq = 0;
let depth = 0;
let current: { name: string; args: unknown[]; call: number } | null = null;
let calls = 0;
const callSeq = new Map<number, number>();
const externalPaths = new Set<string>();
let now: () => number = () => Date.now();

function normPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function stacksFor(projectId: string): Stacks {
  let entry = stacks.get(projectId);
  if (!entry) {
    entry = { undo: [], redo: [] };
    stacks.set(projectId, entry);
  }
  return entry;
}

function projectData(p: Project): ProjectData {
  const out = {} as Record<string, unknown>;
  for (const key of PROJECT_DATA_KEYS) out[key] = p[key];
  return out as ProjectData;
}

function byProject<T extends Item>(items: readonly T[] | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items ?? []) {
    const list = out.get(item.projectId);
    if (list) list.push(item);
    else out.set(item.projectId, [item]);
  }
  return out;
}

function sameList(a: readonly unknown[] = [], b: readonly unknown[] = []): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i] && JSON.stringify(a[i]) !== JSON.stringify(b[i])) return false;
  }
  return true;
}

export function sliceOf(s: HistoryState, projectId: string): ProjectSlice | null {
  const project = s.projects.find((p) => p.id === projectId);
  if (!project) return null;
  const slice = { project: projectData(project) } as ProjectSlice;
  for (const key of SLICE_KEYS) {
    (slice as Record<SliceKey, Item[]>)[key] = ((s[key] ?? []) as Item[]).filter(
      (x) => x.projectId === projectId,
    );
  }
  return slice;
}

/** Projects whose outline data differs between two states, with their old slice. */
export function changedProjects(prev: HistoryState, next: HistoryState): Map<string, ProjectSlice> {
  const changed = new Set<string>();
  const nextProjects = new Map(next.projects.map((p) => [p.id, p]));
  for (const p of prev.projects) {
    const n = nextProjects.get(p.id);
    if (!n || n === p) continue;
    for (const key of PROJECT_DATA_KEYS) {
      if (JSON.stringify(p[key]) !== JSON.stringify(n[key])) changed.add(p.id);
    }
  }
  const grouped: Partial<Record<SliceKey, Map<string, Item[]>>> = {};
  for (const key of SLICE_KEYS) {
    if (prev[key] === next[key]) continue;
    const before = byProject(prev[key] as Item[]);
    const after = byProject(next[key] as Item[]);
    grouped[key] = before;
    for (const pid of new Set([...before.keys(), ...after.keys()])) {
      if (!sameList(before.get(pid), after.get(pid))) changed.add(pid);
    }
  }
  const out = new Map<string, ProjectSlice>();
  for (const pid of changed) {
    const project = prev.projects.find((p) => p.id === pid);
    // New or deleted projects have no step of their own.
    if (!project || !nextProjects.has(pid)) continue;
    const slice = { project: projectData(project) } as ProjectSlice;
    for (const key of SLICE_KEYS) {
      const list = grouped[key]
        ? (grouped[key]!.get(pid) ?? [])
        : ((prev[key] ?? []) as Item[]).filter((x) => x.projectId === pid);
      (slice as Record<SliceKey, Item[]>)[key] = list;
    }
    out.set(pid, slice);
  }
  return out;
}

/** Put a slice back: this project's items return in place, with the same ids. */
function restore(s: HistoryState, slices: Map<string, ProjectSlice>): Partial<HistoryState> {
  const patch: Record<string, unknown> = {
    projects: s.projects.map((p) => {
      const slice = slices.get(p.id);
      return slice ? { ...p, ...slice.project } : p;
    }),
  };
  for (const key of SLICE_KEYS) {
    const items = (s[key] ?? []) as Item[];
    const restoredIds = new Set<string>();
    for (const slice of slices.values()) for (const x of slice[key] as Item[]) restoredIds.add(x.id);
    const out: Item[] = [];
    const placed = new Set<string>();
    for (const item of items) {
      if (slices.has(item.projectId)) {
        if (!placed.has(item.projectId)) {
          placed.add(item.projectId);
          out.push(...(slices.get(item.projectId)![key] as Item[]));
        }
        continue;
      }
      // An item that moved projects comes back through its old project's slice.
      if (restoredIds.has(item.id)) continue;
      out.push(item);
    }
    for (const [pid, slice] of slices) {
      if (!placed.has(pid)) out.push(...(slice[key] as Item[]));
    }
    patch[key] = out;
  }
  return patch as Partial<HistoryState>;
}

/** Drop selection that points at things the undo removed. */
function tidySelection(s: HistoryState, patch: Partial<HistoryState>): Partial<HistoryState> {
  const tasks = new Set((patch.tasks ?? s.tasks).map((t) => t.id));
  const notes = new Set((patch.notes ?? s.notes).map((n) => n.id));
  const groups = new Set((patch.groups ?? s.groups).map((g) => g.id));
  const selectedTaskId = s.selectedTaskId && tasks.has(s.selectedTaskId) ? s.selectedTaskId : null;
  return {
    ...patch,
    selectedTaskId,
    selectedTaskIds: s.selectedTaskIds.filter((id) => tasks.has(id)),
    selectedNoteId: s.selectedNoteId && notes.has(s.selectedNoteId) ? s.selectedNoteId : null,
    graphEgoTaskId: s.graphEgoTaskId && tasks.has(s.graphEgoTaskId) ? s.graphEgoTaskId : null,
    graphScopeGroupId:
      s.graphScopeGroupId && groups.has(s.graphScopeGroupId) ? s.graphScopeGroupId : null,
    checklistFilterTaskId:
      s.checklistFilterTaskId && tasks.has(s.checklistFilterTaskId) ? s.checklistFilterTaskId : null,
    calendarDetailOpen: selectedTaskId ? s.calendarDetailOpen : false,
  };
}

function labelFor(action: { name: string; args: unknown[] } | null): string {
  if (!action) return "edit";
  const label = options?.labels[action.name];
  if (!label) return "edit";
  return typeof label === "function" ? label(...action.args) : label;
}

function coalesceKey(action: { name: string; args: unknown[] } | null): string | null {
  if (!action || !options?.coalesce.has(action.name)) return null;
  const [target, partial] = action.args;
  const fields =
    partial && typeof partial === "object" ? Object.keys(partial).sort().join(",") : "";
  return `${action.name}:${JSON.stringify(target)}:${fields}`;
}

function record(prev: HistoryState, next: HistoryState) {
  if (!enabled || applying || untrackedDepth > 0) return;
  if (prev.projects === next.projects && SLICE_KEYS.every((k) => prev[k] === next[k])) return;
  if (prev.projects !== next.projects) {
    const live = new Set(next.projects.map((p) => p.id));
    for (const pid of [...stacks.keys()]) if (!live.has(pid)) stacks.delete(pid);
  }
  const changed = changedProjects(prev, next);
  if (!changed.size) return;
  const external = !current && externalPaths.size > 0;
  const label = external ? EXTERNAL_EDIT_LABEL : labelFor(current);
  const key = external ? null : coalesceKey(current);
  const at = now();
  // One action call is one step (and one seq, so a cross-project change undoes together).
  const call = current?.call ?? 0;
  const stepSeq = call && callSeq.get(call);
  const mySeq = stepSeq || ++seq;
  if (call) callSeq.set(call, mySeq);
  for (const [pid, slice] of changed) {
    if (external) {
      // A reload reparses every file; only the file that changed is a step.
      const path = next.projects.find((p) => p.id === pid)?.sourcePath;
      if (!path || !externalPaths.has(normPath(path))) continue;
    }
    const stack = stacksFor(pid);
    const top = stack.undo[stack.undo.length - 1];
    if (call && top && top.call === call) {
      top.at = at;
      continue;
    }
    if (key && top && top.key === key && at - top.at <= COALESCE_MS && !stack.redo.length) {
      top.at = at;
      continue;
    }
    stack.undo.push({ seq: mySeq, label, key, at, slice, call });
    if (stack.undo.length > HISTORY_LIMIT) stack.undo.shift();
    stack.redo = [];
  }
}

function step(direction: "undo" | "redo"): string | null {
  if (!api || !options) return null;
  const s = api.getState();
  const from = direction === "undo" ? "undo" : "redo";
  const to = direction === "undo" ? "redo" : "undo";
  let best = -1;
  for (const pid of options.visibleProjectIds(s)) {
    const list = stacks.get(pid)?.[from];
    const top = list?.[list.length - 1];
    if (top && top.seq > best) best = top.seq;
  }
  if (best < 0) return null;
  // One action can span projects (a task moved across); undo all of it together.
  const slices = new Map<string, ProjectSlice>();
  let label = "";
  for (const [pid, stack] of stacks) {
    const list = stack[from];
    const top = list[list.length - 1];
    if (!top || top.seq !== best) continue;
    const live = sliceOf(s, pid);
    if (!live) continue;
    list.pop();
    stack[to].push({ seq: top.seq, label: top.label, key: null, at: now(), slice: live, call: 0 });
    const sealed = stack.undo[stack.undo.length - 1];
    if (sealed) sealed.key = null;
    slices.set(pid, top.slice);
    label = top.label;
  }
  applying = true;
  try {
    api.setState((state) => tidySelection(state, restore(state, slices)));
  } finally {
    applying = false;
  }
  return label;
}

/** Undo the latest step among the projects on screen. Returns its label. */
export function undo(): string | null {
  return step("undo");
}

/** Redo the latest undone step among the projects on screen. Returns its label. */
export function redo(): string | null {
  return step("redo");
}

export function canUndo(projectId: string): boolean {
  return (stacks.get(projectId)?.undo.length ?? 0) > 0;
}

export function canRedo(projectId: string): boolean {
  return (stacks.get(projectId)?.redo.length ?? 0) > 0;
}

export function historyLabels(projectId: string): { undo: string[]; redo: string[] } {
  const stack = stacks.get(projectId);
  return {
    undo: stack?.undo.map((e) => e.label) ?? [],
    redo: stack?.redo.map((e) => e.label) ?? [],
  };
}

/** Start recording. Off until the saved workspace has loaded. */
export function setHistoryEnabled(on: boolean) {
  enabled = on;
}

/** End the current burst so the next change is its own step (e.g. on blur). */
export function sealHistory() {
  for (const stack of stacks.values()) {
    const top = stack.undo[stack.undo.length - 1];
    if (top) top.key = null;
  }
}

/** Run writes that are not user actions (sim settle, migrations). Not recorded. */
export function untracked<T>(fn: () => T): T {
  untrackedDepth += 1;
  try {
    return fn();
  } finally {
    untrackedDepth -= 1;
  }
}

/** While open, store changes to the project bound to `path` record as one "bot edit". */
export function beginExternalEdit(path: string) {
  if (path.trim()) externalPaths.add(normPath(path));
}

export function endExternalEdit(path: string) {
  externalPaths.delete(normPath(path));
}

export function clearHistory() {
  stacks.clear();
}

/** Tests only: fake clock for coalescing. */
export function setHistoryClock(clock: () => number) {
  now = clock;
}

/** Wire the store. Called once from store.ts. */
export function installHistory<S extends HistoryState>(store: StoreApi<S>, opts: Options<S>) {
  api = store as unknown as StoreApi<HistoryState>;
  options = opts;
  const wrapped: Record<string, unknown> = {};
  for (const [name, fn] of Object.entries(store.getState())) {
    if (typeof fn !== "function") continue;
    wrapped[name] = (...args: unknown[]) => {
      if (depth === 0) {
        calls += 1;
        current = { name, args, call: calls };
        callSeq.clear();
      }
      depth += 1;
      try {
        return (fn as (...a: unknown[]) => unknown)(...args);
      } finally {
        depth -= 1;
        if (depth === 0) current = null;
      }
    };
  }
  store.setState(wrapped as Partial<S>);
  store.subscribe((next, prev) => record(prev, next));
}
