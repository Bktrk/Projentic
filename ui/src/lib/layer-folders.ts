import type { LayerFolder, Project } from "./types";

export type LayerListItem =
  | { kind: "folder"; folder: LayerFolder; projects: Project[] }
  | { kind: "project"; project: Project };

/** Flat switcher order: folders and root projects interleaved by `order`. */
export function buildLayerList(
  projects: Project[],
  folders: LayerFolder[],
): LayerListItem[] {
  const byFolder = new Map<string, Project[]>();
  const roots: Project[] = [];
  for (const p of projects) {
    const fid = p.layerFolderId ?? null;
    if (fid) {
      const list = byFolder.get(fid);
      if (list) list.push(p);
      else byFolder.set(fid, [p]);
    } else {
      roots.push(p);
    }
  }
  for (const list of byFolder.values()) {
    list.sort(
      (a, b) =>
        (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name),
    );
  }
  roots.sort(
    (a, b) =>
      (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name),
  );

  const folderIds = new Set(folders.map((f) => f.id));
  const items: { order: number; item: LayerListItem }[] = [];

  for (const f of folders) {
    items.push({
      order: f.order,
      item: {
        kind: "folder",
        folder: f,
        projects: byFolder.get(f.id) ?? [],
      },
    });
  }
  // Orphan folder membership → treat as root
  for (const [fid, list] of byFolder) {
    if (folderIds.has(fid)) continue;
    for (const p of list) {
      items.push({
        order: p.order ?? 0,
        item: { kind: "project", project: { ...p, layerFolderId: null } },
      });
    }
  }
  for (const p of roots) {
    items.push({ order: p.order ?? 0, item: { kind: "project", project: p } });
  }

  items.sort((a, b) => a.order - b.order);
  return items.map((x) => x.item);
}

/** Projects in switcher / layer-union order (folder blocks, then members). */
export function flattenLayerProjectOrder(
  projects: Project[],
  folders: LayerFolder[],
): Project[] {
  const out: Project[] = [];
  for (const item of buildLayerList(projects, folders)) {
    if (item.kind === "folder") out.push(...item.projects);
    else out.push(item.project);
  }
  return out;
}

export function nextRootOrder(
  projects: Project[],
  folders: LayerFolder[],
): number {
  let max = -1;
  for (const f of folders) max = Math.max(max, f.order);
  for (const p of projects) {
    if (!p.layerFolderId) max = Math.max(max, p.order ?? 0);
  }
  return max + 1;
}

export function folderLayerState(
  projects: Project[],
  folderId: string,
  activeId: string | null | undefined,
  isOn: (p: Project, activeId: string | null | undefined) => boolean,
): "all" | "none" | "some" {
  const members = projects.filter((p) => p.layerFolderId === folderId);
  if (!members.length) return "none";
  const onCount = members.filter((p) => isOn(p, activeId)).length;
  if (onCount === 0) return "none";
  if (onCount === members.length) return "all";
  return "some";
}
