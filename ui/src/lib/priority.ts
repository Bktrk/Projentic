import type { Task } from "./types";

function unionParents(task: Task): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...(task.dependsOnIds ?? []), ...(task.utilizeIds ?? [])]) {
    if (!id || id === task.id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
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

function immediateParents(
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

/**
 * Subtree size: 1 + sum of immediate dependents.
 * Depends-on and utilize are the same link; skip (older) utilize is dropped
 * so each node is counted once. The start of a chain is always strictly
 * larger than anyone downstream.
 */
export function buildDependentWeights(
  projectTasks: Task[],
  opts?: { activeOnly?: boolean },
): Map<string, number> {
  const activeOnly = opts?.activeOnly ?? true;
  const tasks = activeOnly
    ? projectTasks.filter((t) => t.status !== "completed")
    : projectTasks;

  const parentOf = new Map<string, string[]>();
  for (const t of tasks) parentOf.set(t.id, unionParents(t));

  const kids = new Map<string, string[]>();
  for (const t of tasks) {
    if (!kids.has(t.id)) kids.set(t.id, []);
  }
  for (const t of tasks) {
    for (const p of immediateParents(t.id, parentOf)) {
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p)!.push(t.id);
    }
  }

  const memo = new Map<string, number>();
  const visiting = new Set<string>();

  const weight = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let sum = 1;
    for (const k of kids.get(id) ?? []) sum += weight(k);
    visiting.delete(id);
    memo.set(id, sum);
    return sum;
  };

  for (const t of tasks) weight(t.id);
  for (const t of projectTasks) {
    if (!memo.has(t.id)) memo.set(t.id, 1);
  }
  return memo;
}

export function maxPriority(
  projectTasks: Task[],
  weights?: Map<string, number>,
): number {
  const w = weights ?? buildDependentWeights(projectTasks);
  let max = 1;
  for (const n of w.values()) if (n > max) max = n;
  return max;
}

/**
 * Uncapped importance = subtree node count (self + everyone downstream).
 * Leaves are 1. The oldest link in a chain is always the highest in that chain.
 */
export function computePriority(
  task: Task,
  projectTasks: Task[],
  weights?: Map<string, number>,
): number {
  const w =
    weights?.get(task.id) ??
    buildDependentWeights(projectTasks).get(task.id) ??
    1;
  return Math.max(1, w);
}

/** Precompute scores for a whole project (one pass). */
export function computeAllPriorities(
  projectTasks: Task[],
): Map<string, number> {
  const weights = buildDependentWeights(projectTasks);
  const out = new Map<string, number>();
  for (const t of projectTasks) {
    out.set(t.id, computePriority(t, projectTasks, weights));
  }
  return out;
}

export function priorityBand(
  score: number,
  maxScore = score,
): "low" | "mid" | "high" | "critical" {
  const max = Math.max(maxScore, 1);
  if (max <= 1) return "low";
  const t = score / max;
  if (t >= 0.85) return "critical";
  if (t >= 0.55) return "high";
  if (t >= 0.3) return "mid";
  return "low";
}

export function priorityLabel(score: number, maxScore?: number): string {
  const b = priorityBand(score, maxScore);
  if (b === "critical") return "Critical";
  if (b === "high") return "High";
  if (b === "mid") return "Medium";
  return "Low";
}

/** How many active tasks depend on this one transitively (excludes self). */
export function recursiveDependentCount(
  taskId: string,
  projectTasks: Task[],
): number {
  const w = buildDependentWeights(projectTasks).get(taskId) ?? 1;
  return Math.max(0, w - 1);
}
