import type { TaskGroup } from "./types";
import { MAX_GROUP_DEPTH, MAX_GROUPS_PER_PROJECT } from "./types";

export function projectGroups(
  groups: TaskGroup[],
  projectId: string,
): TaskGroup[] {
  return groups
    .filter((g) => g.projectId === projectId)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export function groupChildren(
  groups: TaskGroup[],
  parentId: string | null,
  projectId: string,
): TaskGroup[] {
  return projectGroups(groups, projectId).filter(
    (g) => (g.parentId ?? null) === parentId,
  );
}

export function groupDepth(
  groups: TaskGroup[],
  groupId: string,
): number {
  const byId = new Map(groups.map((g) => [g.id, g]));
  let d = 0;
  let cur = byId.get(groupId);
  const seen = new Set<string>();
  while (cur?.parentId) {
    if (seen.has(cur.id)) break;
    seen.add(cur.id);
    d += 1;
    cur = byId.get(cur.parentId);
    if (d > MAX_GROUP_DEPTH + 2) break;
  }
  return d;
}

export function groupAncestors(
  groups: TaskGroup[],
  groupId: string,
): TaskGroup[] {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const out: TaskGroup[] = [];
  let cur = byId.get(groupId);
  const seen = new Set<string>();
  while (cur?.parentId) {
    if (seen.has(cur.id)) break;
    seen.add(cur.id);
    const parent = byId.get(cur.parentId);
    if (!parent) break;
    out.unshift(parent);
    cur = parent;
  }
  return out;
}

export function groupPath(
  groups: TaskGroup[],
  groupId: string,
): TaskGroup[] {
  const self = groups.find((g) => g.id === groupId);
  if (!self) return [];
  return [...groupAncestors(groups, groupId), self];
}

/** All descendant ids including self */
export function groupSubtreeIds(
  groups: TaskGroup[],
  rootId: string,
): Set<string> {
  const kids = new Map<string | null, string[]>();
  for (const g of groups) {
    const p = g.parentId ?? null;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p)!.push(g.id);
  }
  const out = new Set<string>();
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    for (const c of kids.get(id) ?? []) stack.push(c);
  }
  return out;
}

export function canAddSubgroup(
  groups: TaskGroup[],
  projectId: string,
  parentId: string | null,
): { ok: true } | { ok: false; reason: string } {
  const count = groups.filter((g) => g.projectId === projectId).length;
  if (count >= MAX_GROUPS_PER_PROJECT) {
    return {
      ok: false,
      reason: `Max ${MAX_GROUPS_PER_PROJECT} processes per system`,
    };
  }
  if (parentId) {
    const depth = groupDepth(groups, parentId);
    if (depth + 1 > MAX_GROUP_DEPTH) {
      return {
        ok: false,
        reason: `Max depth is ${MAX_GROUP_DEPTH} levels`,
      };
    }
  }
  return { ok: true };
}

/** Would setting parentId create a cycle or exceed depth? */
export function canMoveGroup(
  groups: TaskGroup[],
  groupId: string,
  newParentId: string | null,
): { ok: true } | { ok: false; reason: string } {
  if (newParentId === groupId) {
    return { ok: false, reason: "Cannot nest a process under itself" };
  }
  if (newParentId) {
    const subtree = groupSubtreeIds(groups, groupId);
    if (subtree.has(newParentId)) {
      return { ok: false, reason: "Cannot nest under a descendant" };
    }
    const parentDepth = groupDepth(groups, newParentId);
    // deepest child depth relative to groupId
    let maxRel = 0;
    const byId = new Map(groups.map((g) => [g.id, g]));
    for (const id of subtree) {
      let d = 0;
      let cur = byId.get(id);
      while (cur && cur.id !== groupId && cur.parentId) {
        d += 1;
        cur = byId.get(cur.parentId);
      }
      maxRel = Math.max(maxRel, d);
    }
    if (parentDepth + 1 + maxRel > MAX_GROUP_DEPTH) {
      return { ok: false, reason: `Would exceed max depth ${MAX_GROUP_DEPTH}` };
    }
  }
  return { ok: true };
}

export type FlatGroup = TaskGroup & { depth: number };

export function flattenGroupTree(
  groups: TaskGroup[],
  projectId: string,
): FlatGroup[] {
  const out: FlatGroup[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const g of groupChildren(groups, parentId, projectId)) {
      out.push({ ...g, depth });
      walk(g.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Flatten tree but skip children of collapsed group ids */
export function flattenGroupTreeVisible(
  groups: TaskGroup[],
  projectId: string,
  collapsed: Set<string> | ReadonlySet<string>,
): FlatGroup[] {
  const out: FlatGroup[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const g of groupChildren(groups, parentId, projectId)) {
      out.push({ ...g, depth });
      if (!collapsed.has(g.id)) walk(g.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function groupHasChildren(
  groups: TaskGroup[],
  groupId: string,
  projectId: string,
): boolean {
  return groups.some(
    (g) => g.projectId === projectId && (g.parentId ?? null) === groupId,
  );
}
