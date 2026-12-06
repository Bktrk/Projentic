import { useMemo } from "react";
import { useStore } from "./store";
import type { DeletedTask, Note, Project, Tag, Task, TaskGroup } from "./types";
import { flattenLayerProjectOrder } from "./layer-folders";

export function projectLayerOn(
  p: Project,
  activeId: string | null | undefined,
): boolean {
  if (typeof p.layerOn === "boolean") return p.layerOn;
  if (!activeId) return true;
  return p.id === activeId;
}

export function useOnLayerProjectIds(): Set<string> {
  const projects = useStore((s) => s.projects);
  const activeId = useStore((s) => s.activeProjectId);
  return useMemo(() => {
    const ids = projects
      .filter((p) => projectLayerOn(p, activeId))
      .map((p) => p.id);
    if (ids.length) return new Set(ids);
    // Legacy saves with no layerOn flags → focused project is the layer.
    // Once any layerOn is set, empty is allowed (all layers hidden).
    const anyExplicit = projects.some((p) => typeof p.layerOn === "boolean");
    if (!anyExplicit && activeId) return new Set([activeId]);
    return new Set();
  }, [projects, activeId]);
}

export function useOnLayerProjects(): Project[] {
  const projects = useStore((s) => s.projects);
  const folders = useStore((s) => s.layerFolders ?? []);
  const activeId = useStore((s) => s.activeProjectId);
  return useMemo(() => {
    const ordered = flattenLayerProjectOrder(projects, folders);
    return ordered.filter((p) => projectLayerOn(p, activeId));
  }, [projects, folders, activeId]);
}

/** Tasks from every layer that is on (outline Layers walk). */
export function useLayerTasks(): Task[] {
  const tasks = useStore((s) => s.tasks);
  const projects = useOnLayerProjects();
  const onIds = useOnLayerProjectIds();
  return useMemo(() => {
    const order = new Map(projects.map((p, i) => [p.id, i]));
    return tasks
      .filter((t) => onIds.has(t.projectId))
      .slice()
      .sort((a, b) => {
        const pa = order.get(a.projectId) ?? 0;
        const pb = order.get(b.projectId) ?? 0;
        if (pa !== pb) return pa - pb;
        return a.order - b.order;
      });
  }, [tasks, onIds, projects]);
}

export function useLayerGroups(): TaskGroup[] {
  const groups = useStore((s) => s.groups);
  const projects = useOnLayerProjects();
  const onIds = useOnLayerProjectIds();
  return useMemo(() => {
    const order = new Map(projects.map((p, i) => [p.id, i]));
    return groups
      .filter((g) => onIds.has(g.projectId))
      .slice()
      .sort((a, b) => {
        const pa = order.get(a.projectId) ?? 0;
        const pb = order.get(b.projectId) ?? 0;
        if (pa !== pb) return pa - pb;
        return a.order - b.order;
      });
  }, [groups, onIds, projects]);
}

export function useLayerTags(): Tag[] {
  const tags = useStore((s) => s.tags);
  const onIds = useOnLayerProjectIds();
  return useMemo(
    () => tags.filter((t) => onIds.has(t.projectId)),
    [tags, onIds],
  );
}

export function useLayerNotes(): Note[] {
  const notes = useStore((s) => s.notes);
  const onIds = useOnLayerProjectIds();
  return useMemo(
    () =>
      notes
        .filter((n) => onIds.has(n.projectId))
        .slice()
        .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1)),
    [notes, onIds],
  );
}

export function useLayerDeletedTasks(): DeletedTask[] {
  const deletedTasks = useStore((s) => s.deletedTasks);
  const onIds = useOnLayerProjectIds();
  return useMemo(
    () =>
      deletedTasks
        .filter((t) => onIds.has(t.projectId))
        .slice()
        .sort((a, b) => (b.deletedAt > a.deletedAt ? 1 : -1)),
    [deletedTasks, onIds],
  );
}

export function useProjectTasks(projectId: string | null | undefined): Task[] {
  const tasks = useStore((s) => s.tasks);
  return useMemo(() => {
    if (!projectId) return [];
    return tasks
      .filter((t) => t.projectId === projectId)
      .slice()
      .sort((a, b) => a.order - b.order);
  }, [tasks, projectId]);
}

export function useProjectDeletedTasks(
  projectId: string | null | undefined,
): DeletedTask[] {
  const deletedTasks = useStore((s) => s.deletedTasks);
  return useMemo(() => {
    if (!projectId) return [];
    return deletedTasks
      .filter((t) => t.projectId === projectId)
      .slice()
      .sort((a, b) => (b.deletedAt > a.deletedAt ? 1 : -1));
  }, [deletedTasks, projectId]);
}

export function useProjectTags(projectId: string | null | undefined): Tag[] {
  const tags = useStore((s) => s.tags);
  return useMemo(() => {
    if (!projectId) return [];
    return tags.filter((t) => t.projectId === projectId);
  }, [tags, projectId]);
}

export function useProjectGroups(
  projectId: string | null | undefined,
): TaskGroup[] {
  const groups = useStore((s) => s.groups);
  return useMemo(() => {
    if (!projectId) return [];
    return groups
      .filter((g) => g.projectId === projectId)
      .slice()
      .sort((a, b) => a.order - b.order);
  }, [groups, projectId]);
}

/** Partition items that have `projectId` into on-layer project order. */
export function partitionByProject<T extends { projectId: string }>(
  items: T[],
  projects: Project[],
): { project: Project; items: T[] }[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    if (!byId.has(item.projectId)) continue;
    const list = buckets.get(item.projectId);
    if (list) list.push(item);
    else buckets.set(item.projectId, [item]);
  }
  return projects
    .filter((p) => buckets.has(p.id))
    .map((project) => ({ project, items: buckets.get(project.id)! }));
}

export function useProjectNotes(projectId: string | null | undefined): Note[] {
  const notes = useStore((s) => s.notes);
  return useMemo(() => {
    if (!projectId) return [];
    return notes
      .filter((n) => n.projectId === projectId)
      .slice()
      .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
  }, [notes, projectId]);
}

export function useActiveProject() {
  const projectId = useStore((s) => s.activeProjectId);
  const projects = useStore((s) => s.projects);
  return useMemo(
    () => projects.find((p) => p.id === projectId) ?? null,
    [projects, projectId],
  );
}

export function useSelectedTask(): Task | null {
  const id = useStore((s) => s.selectedTaskId);
  const tasks = useStore((s) => s.tasks);
  return useMemo(
    () => (id ? (tasks.find((t) => t.id === id) ?? null) : null),
    [id, tasks],
  );
}
