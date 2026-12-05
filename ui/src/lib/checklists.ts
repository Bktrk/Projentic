import { isBlockedByDeps } from "./deps";
import type { CustomChecklist, Task } from "./types";
import { buildDependentWeights, computePriority } from "./priority";

export type TaskChecklist = {
  id: string;
  task: Task;
  items: Task[];
  completed: number;
  total: number;
  multi: boolean;
  /** Set for user-authored checklists. */
  customName?: string;
};

export type GoalChecklist = {
  id: string;
  goal: Task;
  /** Outer ring first, same ring by priority, goal last. Open nodes only (+ goal). */
  steps: Task[];
  customName?: string;
};

function unionParentMap(allTasks: Task[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const t of allTasks) {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const id of [...(t.dependsOnIds ?? []), ...(t.utilizeIds ?? [])]) {
      if (!id || id === t.id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    map.set(t.id, ids);
  }
  return map;
}

function ancestorOn(taskId: string, parentOf: Map<string, string[]>): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>();
  const stack = [...(parentOf.get(taskId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || id === taskId) continue;
    seen.add(id);
    out.add(id);
    for (const p of parentOf.get(id) ?? []) stack.push(p);
  }
  return out;
}

function immediateParentsOf(
  taskId: string,
  parentOf: Map<string, string[]>,
): string[] {
  const uniq = parentOf.get(taskId) ?? [];
  if (uniq.length <= 1) return uniq;
  return uniq.filter(
    (d) =>
      !uniq.some((other) => other !== d && ancestorOn(other, parentOf).has(d)),
  );
}

/** Immediate reduced parents (depends ∪ utilize, skip-links dropped). */
export function chainParentIds(task: Task, allTasks: Task[]): string[] {
  return immediateParentsOf(task.id, unionParentMap(allTasks));
}

function childCountOf(
  taskId: string,
  allTasks: Task[],
  parentOf: Map<string, string[]>,
): number {
  let n = 0;
  for (const t of allTasks) {
    if (immediateParentsOf(t.id, parentOf).includes(taskId)) n += 1;
  }
  return n;
}

/** Sink: nothing feeds out of it. */
export function isChecklistGoal(task: Task, allTasks: Task[]): boolean {
  return childCountOf(task.id, allTasks, unionParentMap(allTasks)) === 0;
}

export function isChainRoot(task: Task, allTasks: Task[]): boolean {
  return chainParentIds(task, allTasks).length === 0;
}

/** Chain root with no incomplete hard dependencies — eligible for custom checklists. */
export function isChecklistPickEligible(task: Task, allTasks: Task[]): boolean {
  return isChainRoot(task, allTasks) && !isBlockedByDeps(task, allTasks);
}

export function customChecklistGoalId(cl: CustomChecklist): string | null {
  return cl.taskIds[cl.taskIds.length - 1] ?? null;
}

export function customChecklistToGoal(
  cl: CustomChecklist,
  allTasks: Task[],
): GoalChecklist | null {
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const steps = cl.taskIds
    .map((id) => byId.get(id))
    .filter((t): t is Task => !!t);
  if (steps.length === 0) return null;
  const goal = steps[steps.length - 1]!;
  return {
    id: `custom:${cl.id}`,
    goal,
    steps,
    customName: cl.name,
  };
}

export function buildCustomTaskChecklists(
  customChecklists: CustomChecklist[],
  allTasks: Task[],
  projectId: string,
): TaskChecklist[] {
  const out: TaskChecklist[] = [];
  for (const c of customChecklists.filter((x) => x.projectId === projectId)) {
    const g = customChecklistToGoal(c, allTasks);
    if (!g) continue;
    out.push({ ...goalAsTaskChecklist(g), customName: c.name });
  }
  return out;
}

export function buildMergedTaskChecklists(
  allTasks: Task[],
  customChecklists: CustomChecklist[],
  projectId: string,
): TaskChecklist[] {
  const custom = buildCustomTaskChecklists(customChecklists, allTasks, projectId);
  const auto = buildAllChecklists(allTasks.filter((t) => t.projectId === projectId));
  return [...custom, ...auto];
}

/** Goals whose walk-back list would be longer than just themselves. */
export function goalsWithOpenIns(allTasks: Task[]): Task[] {
  const parentOf = unionParentMap(allTasks);
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  return allTasks.filter((task) =>
    immediateParentsOf(task.id, parentOf).some((id) => {
      const t = byId.get(id);
      return !!t && t.status !== "completed";
    }),
  );
}

export function hasOpenIns(task: Task, allTasks: Task[]): boolean {
  return goalsWithOpenIns(allTasks).some((t) => t.id === task.id);
}

/**
 * Reverse BFS from the goal.
 * Stop a branch on completed. Each open node once.
 * Order: farther ring first, priority inside a ring, goal last.
 */
export function walkBackFromGoal(
  goal: Task,
  allTasks: Task[],
  parentOf?: Map<string, string[]>,
  weights?: Map<string, number>,
): Task[] {
  const parents = parentOf ?? unionParentMap(allTasks);
  const w = weights ?? buildDependentWeights(allTasks, { activeOnly: false });
  const byId = new Map(allTasks.map((t) => [t.id, t]));
  const ring = new Map<string, number>();
  const q: string[] = [goal.id];
  ring.set(goal.id, 0);

  for (let i = 0; i < q.length; i++) {
    const id = q[i]!;
    const d = ring.get(id) ?? 0;
    for (const p of immediateParentsOf(id, parents)) {
      const t = byId.get(p);
      if (!t) continue;
      if (t.status === "completed") continue;
      if (ring.has(p)) continue;
      ring.set(p, d + 1);
      q.push(p);
    }
  }

  const open = [...ring.entries()]
    .filter(([id]) => id !== goal.id)
    .map(([id, r]) => ({ task: byId.get(id)!, ring: r }));

  open.sort((a, b) => {
    if (a.ring !== b.ring) return b.ring - a.ring;
    const dp =
      computePriority(b.task, allTasks, w) -
      computePriority(a.task, allTasks, w);
    if (dp) return dp;
    if (a.task.order !== b.task.order) return a.task.order - b.task.order;
    return a.task.name.localeCompare(b.task.name);
  });

  return [...open.map((x) => x.task), goal];
}

export function collectDependencyItems(
  task: Task,
  allTasks: Task[],
): Task[] {
  return walkBackFromGoal(task, allTasks).filter((t) => t.id !== task.id);
}

export function listChecklistTasks(allTasks: Task[]): Task[] {
  return allTasks.slice().sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name);
  });
}

export function buildTaskChecklist(
  task: Task,
  allTasks: Task[],
): TaskChecklist {
  const items = collectDependencyItems(task, allTasks);
  const completed = items.filter((t) => t.status === "completed").length;
  return {
    id: task.id,
    task,
    items,
    completed,
    total: items.length,
    multi: items.length > 0,
  };
}

export function buildAllChecklists(allTasks: Task[]): TaskChecklist[] {
  const lists = listChecklistTasks(allTasks).map((t) =>
    buildTaskChecklist(t, allTasks),
  );
  lists.sort((a, b) => {
    if (a.multi !== b.multi) return a.multi ? -1 : 1;
    if (a.task.order !== b.task.order) return a.task.order - b.task.order;
    return a.task.name.localeCompare(b.task.name);
  });
  return lists;
}

export function buildChecklistForGoal(
  goal: Task,
  allTasks: Task[],
  parentOf?: Map<string, string[]>,
  weights?: Map<string, number>,
): GoalChecklist {
  return {
    id: goal.id,
    goal,
    steps: walkBackFromGoal(goal, allTasks, parentOf, weights),
  };
}

/** Auto cards: one per sink. */
export function buildGoalChecklists(allTasks: Task[]): GoalChecklist[] {
  const parentOf = unionParentMap(allTasks);
  const weights = buildDependentWeights(allTasks, { activeOnly: false });

  const sinks = allTasks.filter(
    (t) => childCountOf(t.id, allTasks, parentOf) === 0,
  );

  sinks.sort((a, b) => {
    const dp =
      computePriority(b, allTasks, weights) -
      computePriority(a, allTasks, weights);
    if (dp) return dp;
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name);
  });

  return sinks.map((goal) =>
    buildChecklistForGoal(goal, allTasks, parentOf, weights),
  );
}

export function checklistSteps(c: TaskChecklist): Task[] {
  return [...c.items, c.task];
}

export function nextUncheckedStep(c: TaskChecklist): Task | null {
  return checklistSteps(c).find((t) => t.status !== "completed") ?? null;
}

export function checklistTotalFocusSeconds(c: TaskChecklist): number {
  return checklistSteps(c).reduce((n, t) => n + (t.focusSeconds ?? 0), 0);
}

export function goalAsTaskChecklist(g: GoalChecklist): TaskChecklist {
  const items = g.steps.filter((t) => t.id !== g.goal.id);
  const completed = items.filter((t) => t.status === "completed").length;
  return {
    id: g.id,
    task: g.goal,
    items,
    completed,
    total: items.length,
    multi: items.length > 0,
  };
}
