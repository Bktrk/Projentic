import { projectColor, type ColorOffset } from "./types";

export const GRAPH_TREE_STORAGE_KEY = "projentic.sidebarTree.graph";

export type SidebarTreeKind = "project" | "group";

export type SidebarTreeNode = {
  id: string;
  label: string;
  kind: SidebarTreeKind;
  projectId: string;
  /** Resolved project color (same source as the graph frame). Groups have none. */
  color?: string;
  children: SidebarTreeNode[];
};

export type TreeProject = {
  id: string;
  name: string;
  order?: number;
  layerFolderId?: string | null;
  color?: string | null;
  colorOffset?: ColorOffset | null;
};

export type TreeFolder = { id: string; order: number; color?: string | null };

export type TreeGroup = {
  id: string;
  name: string;
  projectId: string;
  parentId: string | null;
  order: number;
};

function byOrderThenName(
  a: { order?: number; name?: string },
  b: { order?: number; name?: string },
) {
  return (a.order ?? 0) - (b.order ?? 0) || (a.name ?? "").localeCompare(b.name ?? "");
}

/** Same flatten as the project switcher: folder blocks, then members, by order. */
export function projectsInSidebarOrder(
  projects: readonly TreeProject[],
  folders: readonly TreeFolder[] = [],
): TreeProject[] {
  const folderIds = new Set(folders.map((f) => f.id));
  const byFolder = new Map<string, TreeProject[]>();
  const roots: TreeProject[] = [];
  for (const p of projects) {
    const fid = p.layerFolderId ?? null;
    if (fid && folderIds.has(fid)) {
      const list = byFolder.get(fid);
      if (list) list.push(p);
      else byFolder.set(fid, [p]);
    } else {
      roots.push(p);
    }
  }
  for (const list of byFolder.values()) list.sort(byOrderThenName);
  roots.sort(byOrderThenName);

  const items: { order: number; projects: TreeProject[] }[] = [];
  for (const f of folders) {
    items.push({ order: f.order, projects: byFolder.get(f.id) ?? [] });
  }
  for (const p of roots) {
    items.push({ order: p.order ?? 0, projects: [p] });
  }
  items.sort((a, b) => a.order - b.order);
  return items.flatMap((x) => x.projects);
}

function groupNodesForProject(groups: readonly TreeGroup[], projectId: string): SidebarTreeNode[] {
  const mine = groups.filter((g) => g.projectId === projectId);
  const ids = new Set(mine.map((g) => g.id));
  const byParent = new Map<string | null, TreeGroup[]>();
  for (const g of mine) {
    const parent = g.parentId && ids.has(g.parentId) ? g.parentId : null;
    const list = byParent.get(parent);
    if (list) list.push(g);
    else byParent.set(parent, [g]);
  }
  for (const list of byParent.values()) list.sort(byOrderThenName);

  const walk = (parentId: string | null, stack: Set<string>): SidebarTreeNode[] => {
    const list = byParent.get(parentId) ?? [];
    const nodes: SidebarTreeNode[] = [];
    for (const g of list) {
      if (stack.has(g.id)) continue;
      const next = new Set(stack);
      next.add(g.id);
      nodes.push({
        id: g.id,
        label: g.name,
        kind: "group",
        projectId,
        children: walk(g.id, next),
      });
    }
    return nodes;
  };

  return walk(null, new Set());
}

export function buildGraphSidebarTree(
  projects: readonly TreeProject[],
  groups: readonly TreeGroup[],
  folders: readonly TreeFolder[] = [],
): SidebarTreeNode[] {
  return projectsInSidebarOrder(projects, folders).map((p) => ({
    id: p.id,
    label: p.name,
    kind: "project" as const,
    projectId: p.id,
    color: projectColor(p, [...folders]),
    children: groupNodesForProject(groups, p.id),
  }));
}

export function toggleExpanded(ids: readonly string[], id: string): string[] {
  const set = new Set(ids);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  return [...set];
}

export function parseStoredExpanded(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const x of v) {
      if (typeof x !== "string" || x === "" || seen.has(x)) continue;
      seen.add(x);
      out.push(x);
    }
    return out;
  } catch {
    return [];
  }
}

/** Highlight the scoped group, or the selected project when viewing its graph. */
export function sidebarTreeActiveId(opts: {
  viewIsGraph: boolean;
  projectId: string | null;
  groupId: string | null;
}): string | null {
  if (!opts.viewIsGraph) return null;
  return opts.groupId || opts.projectId || null;
}
