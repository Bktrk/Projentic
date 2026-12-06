import type { KanbanColumnId, Task } from "./types";

/** Active (incomplete) tasks this one depends on. */
export function incompleteDependencies(
  task: Task,
  allTasks: Task[],
): Task[] {
  if (!task.dependsOnIds?.length) return [];
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const out: Task[] = [];
  for (const id of task.dependsOnIds) {
    const dep = byId.get(id);
    if (dep && dep.status !== "completed") out.push(dep);
  }
  return out;
}

/** Tasks that list `taskId` as utilize or may-utilize. */
export function utilizedBy(taskId: string, allTasks: Task[]): Task[] {
  return allTasks.filter(
    (t) =>
      (t.utilizeIds ?? []).includes(taskId) ||
      (t.mayUtilizeIds ?? []).includes(taskId),
  );
}

/** Solid utilize links that are not already a chain parent. */
export function utilizeLinkIds(task: Task): string[] {
  const hard = new Set(task.dependsOnIds ?? []);
  return (task.utilizeIds ?? []).filter((id) => id && !hard.has(id));
}

/** Soft (dashed) links that are not already a solid chain or utilize. */
export function softUtilizeIds(task: Task): string[] {
  const hard = new Set(task.dependsOnIds ?? []);
  for (const id of task.utilizeIds ?? []) hard.add(id);
  return (task.mayUtilizeIds ?? []).filter((id) => id && !hard.has(id));
}

/** Chain + utilize + may-utilize predecessors for layout. Solid wins if both exist. */
export function layoutPredIds(task: Task): string[] {
  return [
    ...(task.dependsOnIds ?? []),
    ...utilizeLinkIds(task),
    ...softUtilizeIds(task),
  ];
}
export function dependentsOf(taskId: string, allTasks: Task[]): Task[] {
  return allTasks.filter((t) => t.dependsOnIds?.includes(taskId));
}

/** Dependents currently In Progress (not completed). */
export function inProgressDependents(
  taskId: string,
  allTasks: Task[],
): Task[] {
  return dependentsOf(taskId, allTasks).filter(
    (t) => t.status !== "completed" && t.kanbanColumn === "in_progress",
  );
}

/** True if task has at least one incomplete dependency. */
export function isBlockedByDeps(task: Task, allTasks: Task[]): boolean {
  return incompleteDependencies(task, allTasks).length > 0;
}

/**
 * Locked = incomplete deps. Applies in any column (To Do, In Progress, …).
 * Completed tasks are never locked.
 */
export function isLockedTask(task: Task, allTasks: Task[]): boolean {
  if (task.status === "completed") return false;
  return isBlockedByDeps(task, allTasks);
}

/** Hard requirements: depends-on and utilize (same chain). */
export function requirementIds(task: Task): string[] {
  const ids = new Set<string>();
  for (const id of task.dependsOnIds ?? []) if (id) ids.add(id);
  for (const id of task.utilizeIds ?? []) if (id) ids.add(id);
  return [...ids];
}

/** Derived depth wave for graph z-slice — same rules for every task. */
export function computeCardLayers(allTasks: Task[]): Map<string, number> {
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const layer = new Map<string, number>();

  const reqsForLayer = (task: Task): string[] =>
    requirementIds(task).filter((id) => byId.has(id));

  for (const t of allTasks) {
    if (reqsForLayer(t).length === 0) layer.set(t.id, 0);
  }

  const maxIter = allTasks.length + 2;
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (const t of allTasks) {
      const reqs = reqsForLayer(t);
      if (reqs.length === 0) {
        if (layer.get(t.id) !== 0) {
          layer.set(t.id, 0);
          changed = true;
        }
        continue;
      }
      let maxReq = -1;
      let ready = true;
      for (const id of reqs) {
        const wl = layer.get(id);
        if (wl === undefined) {
          ready = false;
          break;
        }
        maxReq = Math.max(maxReq, wl);
      }
      if (!ready) continue;
      const next = maxReq + 1;
      if ((layer.get(t.id) ?? -1) !== next) {
        layer.set(t.id, next);
        changed = true;
      }
    }
    if (!changed) break;
  }

  for (const t of allTasks) {
    if (!layer.has(t.id)) layer.set(t.id, 0);
  }
  return layer;
}

export function maxCardLayer(layers: Map<string, number>): number {
  let max = 0;
  for (const v of layers.values()) max = Math.max(max, v);
  return max;
}

/**
 * Solo floor by default; stack fades by absolute depth from the top.
 * Top (layer 0) and the focused view layer stay at 1 — jumping floors must
 * not rescale other nodes' fade (no cardLayer/viewLayer ratio).
 */
/** Cap for stored reach (matches settings normalize). */
export const DEPTH_REACH_SET_MAX = 64;
/** Default ↑ reach back: full set-max (clamps to maxWave in the UI). */
export const DEPTH_REACH_BACK = DEPTH_REACH_SET_MAX;
/** Default reach ahead (deeper). 0 = focus is the deepest visible. */
export const DEPTH_REACH_AHEAD = 0;

/**
 * Reach-only depth visibility. Window = [view-back, view+ahead].
 * Focus + Z=0 (when inside the window) are fully opaque; others in-window fade.
 */
export function graphDepthOpacity(
  cardLayer: number,
  viewLayer: number,
  maxLayer = 0,
  reachBack = DEPTH_REACH_BACK,
  reachAhead = DEPTH_REACH_AHEAD,
): number {
  const layer = Math.round(cardLayer);
  const view = Math.round(viewLayer);
  const lo = view - Math.max(0, Math.round(reachBack));
  const hi = view + Math.max(0, Math.round(reachAhead));
  if (layer < lo || layer > hi) return 0;
  if (layer === view || layer === 0) return 1;
  const denom = Math.max(1, Math.round(maxLayer));
  return 0.15 + 0.85 * (1 - layer / denom);
}

export function graphFadedIds(allTasks: Task[]): Set<string> {
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const faded = new Set<string>();
  const memo = new Map<string, boolean>();

  const openReq = (task: Task): boolean => {
    const hit = memo.get(task.id);
    if (hit != null) return hit;
    memo.set(task.id, false);
    for (const id of requirementIds(task)) {
      const p = byId.get(id);
      if (!p) continue;
      if (p.status !== "completed" || openReq(p)) {
        memo.set(task.id, true);
        return true;
      }
    }
    return false;
  };

  for (const t of allTasks) {
    if (openReq(t)) faded.add(t.id);
  }
  return faded;
}

export function isInoperable(task: Task, allTasks: Task[]): boolean {
  if (task.status !== "completed") return false;
  return graphFadedIds(allTasks).has(task.id);
}

/** True if making `taskId` depend on `newDepId` would cycle. */
export function wouldCreateCycle(
  taskId: string,
  newDepId: string,
  allTasks: Task[],
): boolean {
  if (taskId === newDepId) return true;
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const stack = [newDepId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const t = byId.get(id);
    if (t) for (const d of t.dependsOnIds ?? []) stack.push(d);
  }
  return false;
}

/**
 * Every task this one depends on, walking the full chain (not including self).
 */
export function ancestorDepIds(
  taskId: string,
  byId: Map<string, Task>,
): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  const stack = [...(byId.get(taskId)?.dependsOnIds ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || id === taskId) continue;
    seen.add(id);
    out.add(id);
    const t = byId.get(id);
    if (t) for (const d of t.dependsOnIds ?? []) stack.push(d);
  }
  return out;
}

/**
 * Drop deps implied by a longer chain.
 * 3→2→1 means 3→1 is redundant.
 */
export function reduceDependsOn(
  dependsOnIds: string[],
  allTasks: Task[],
  selfId?: string,
): string[] {
  const uniq = [
    ...new Set(dependsOnIds.filter((id) => id && id !== selfId)),
  ];
  if (uniq.length <= 1) return uniq;
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  return uniq.filter(
    (d) =>
      !uniq.some(
        (other) => other !== d && ancestorDepIds(other, byId).has(d),
      ),
  );
}

/**
 * Add incoming as depends-on. Farther-back chain links that reduction would
 * drop stay as utilize so the user-declared connection is not lost.
 */
export function applyDependsOnKeepUtilize(
  currentDepends: string[],
  incoming: string[],
  selfId: string,
  allTasks: Task[],
  currentUtilize: string[] = [],
): { dependsOnIds: string[]; utilizeIds: string[] } {
  const proposed = [
    ...new Set(
      [...(currentDepends ?? []), ...incoming].filter(
        (id) => id && id !== selfId,
      ),
    ),
  ];
  const dependsOnIds = reduceDependsOn(proposed, allTasks, selfId);
  const stripped = proposed.filter((id) => !dependsOnIds.includes(id));
  const utilizeIds = [
    ...new Set([...(currentUtilize ?? []), ...stripped]),
  ].filter((id) => id && !dependsOnIds.includes(id));
  return { dependsOnIds, utilizeIds };
}

/** Transitive-reduce every task's dependsOnIds. */
export function reduceAllTaskDependencies(tasks: Task[]): Task[] {
  let changed = false;
  const next = tasks.map((t) => {
    const reduced = reduceDependsOn(t.dependsOnIds ?? [], tasks, t.id);
    const prev = t.dependsOnIds ?? [];
    if (
      reduced.length === prev.length &&
      reduced.every((id) => prev.includes(id))
    ) {
      return t;
    }
    changed = true;
    return { ...t, dependsOnIds: reduced };
  });
  return changed ? next : tasks;
}

/** Whether completing this task is allowed. */
export function canCompleteTask(task: Task, allTasks: Task[]): boolean {
  return !isBlockedByDeps(task, allTasks);
}

export type UncompleteWarning = {
  taskId: string;
  taskName: string;
  dependents: Array<{
    id: string;
    name: string;
    column: KanbanColumnId;
  }>;
  /** What to apply if the user confirms */
  next:
    | { kind: "status"; status: Task["status"] }
    | { kind: "kanban"; column: KanbanColumnId; order?: number };
};
