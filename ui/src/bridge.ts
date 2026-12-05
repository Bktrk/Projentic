import type { AppSettings, CustomChecklist, Note, Project, Tag, Task, TaskGroup } from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/types";
import { PROJECT_ID, useStore } from "@/lib/store";

export type RustOutline = {
  projectName: string;
  exportedAt: string | null;
  versionNote: string | null;
  preamble: string;
  groups: Array<{
    id: string;
    name: string;
    parentId: string | null;
    color: string;
    body: string;
    dependsOnIds: string[];
    order: number;
    graphX?: number | null;
    graphY?: number | null;
  }>;
  tags: Array<{ id: string; name: string; color: string }>;
  tasks: Array<{
    id: string;
    name: string;
    description: string;
    status: "active" | "completed";
    kanbanColumn: "todo" | "in_progress" | "done";
    tagIds: string[];
    groupId: string;
    dependsOnIds: string[];
    utilizeIds: string[];
    mayUtilizeIds: string[];
    order: number;
    dueDate?: string | null;
    graphX?: number | null;
    graphY?: number | null;
  }>;
  notes: Array<{
    id: string;
    title: string;
    content: string;
    taskIds: string[];
    groupIds: string[];
    tagIds: string[];
  }>;
  checklists?: Array<{
    id: string;
    name: string;
    taskIds: string[];
    createdAt: string;
    updatedAt: string;
  }>;
  graph?: {
    layout: string;
    grow: string;
    lockOnMove: boolean;
    edgeWidth: number;
    edgeFade: number;
    edgeGroupColor: boolean;
    push: number;
    pull: number;
    spacing: number;
    center: number;
    flow: number;
    mult: number;
    jostleKick: number;
    jostleDir: string;
    viewLayer: number;
    depthReachBack: number;
    depthReachAhead: number;
  };
};

export function applyRustOutline(outline: RustOutline, path: string) {
  const now = outline.exportedAt ?? new Date().toISOString();
  const project: Project = {
    id: PROJECT_ID,
    name: outline.projectName,
    description: outline.preamble,
    createdAt: now,
    layerOn: true,
    sourcePath: path,
    order: 0,
  };
  const groups: TaskGroup[] = outline.groups.map((group) => ({
    id: group.id,
    projectId: PROJECT_ID,
    name: group.name,
    parentId: group.parentId,
    color: group.color,
    dependsOnIds: group.dependsOnIds,
    order: group.order,
    graphX: group.graphX ?? null,
    graphY: group.graphY ?? null,
  }));
  const tasks: Task[] = outline.tasks.map((task) => ({
    id: task.id,
    projectId: PROJECT_ID,
    name: task.name,
    description: task.description,
    status: task.status,
    tagIds: task.tagIds,
    groupId: task.groupId,
    dependsOnIds: task.dependsOnIds,
    utilizeIds: task.utilizeIds,
    mayUtilizeIds: task.mayUtilizeIds,
    createdAt: now,
    completedAt: task.status === "completed" ? now : null,
    dueDate: task.dueDate ?? null,
    order: task.order,
    kanbanColumn: task.kanbanColumn,
    completionImage: null,
    graphX: task.graphX ?? null,
    graphY: task.graphY ?? null,
    focusSeconds: 0,
  }));
  const notes: Note[] = outline.notes.map((note) => ({
    id: note.id,
    projectId: PROJECT_ID,
    title: note.title,
    content: note.content,
    taskIds: note.taskIds,
    groupIds: note.groupIds,
    tagIds: note.tagIds,
    createdAt: now,
    updatedAt: now,
  }));
  const tags: Tag[] = outline.tags.map((tag) => ({ ...tag, projectId: PROJECT_ID }));
  const customChecklists: CustomChecklist[] = (outline.checklists ?? []).map((checklist) => ({
    id: checklist.id,
    projectId: PROJECT_ID,
    name: checklist.name,
    taskIds: checklist.taskIds,
    createdAt: checklist.createdAt,
    updatedAt: checklist.updatedAt,
  }));
  const graph = outline.graph;
  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(graph
      ? {
          graphLayout: graph.layout === "placed" ? "placed" : "force",
          graphGrow: graph.grow as AppSettings["graphGrow"],
          graphLockOnMove: graph.lockOnMove,
          graphEdgeWidth: graph.edgeWidth,
          graphEdgeFade: graph.edgeFade,
          graphEdgeGroupColor: graph.edgeGroupColor,
          graphViewLayer: graph.viewLayer,
          graphDepthReachBack: graph.depthReachBack,
          graphDepthReachAhead: graph.depthReachAhead,
          graphForces: {
            push: graph.push,
            pull: graph.pull,
            spacing: graph.spacing,
            center: graph.center,
            flow: graph.flow,
            mult: graph.mult,
          },
          graphJostle: {
            kick: graph.jostleKick,
            dir: graph.jostleDir as AppSettings["graphJostle"]["dir"],
          },
        }
      : {}),
  };
  const state = useStore.getState();
  useStore.setState({
    projects: [project],
    activeProjectId: PROJECT_ID,
    groups,
    tasks,
    notes,
    tags,
    customChecklists,
    settings: {
      ...settings,
      collapsedGroupIds: state.settings.collapsedGroupIds,
      sidebarWidth: state.settings.sidebarWidth,
      sidePanelWidth: state.settings.sidePanelWidth,
    },
    outlineMeta: {
      exportedAt: outline.exportedAt,
      versionNote: outline.versionNote,
      preamble: outline.preamble,
      groupBodies: Object.fromEntries(outline.groups.map((group) => [group.id, group.body ?? ""])),
    },
    selectedTaskId: state.selectedTaskId && tasks.some((task) => task.id === state.selectedTaskId)
      ? state.selectedTaskId
      : (tasks.find((task) => task.status === "active")?.id ?? tasks[0]?.id ?? null),
  });
}

export function storeToRustOutline(): RustOutline {
  const state = useStore.getState();
  const settings = state.settings;
  return {
    projectName: state.projects[0]?.name ?? "Untitled",
    exportedAt: state.outlineMeta.exportedAt,
    versionNote: state.outlineMeta.versionNote,
    preamble: state.outlineMeta.preamble,
    groups: state.groups.map((group) => ({
      id: group.id,
      name: group.name,
      parentId: group.parentId,
      color: group.color ?? "#8fa3b8",
      body: state.outlineMeta.groupBodies[group.id] ?? "",
      dependsOnIds: group.dependsOnIds,
      order: group.order,
      graphX: group.graphX,
      graphY: group.graphY,
    })),
    tags: state.tags.map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
    tasks: state.tasks.map((task) => ({
      id: task.id,
      name: task.name,
      description: task.description,
      status: task.status,
      kanbanColumn: task.kanbanColumn,
      tagIds: task.tagIds,
      groupId: task.groupId,
      dependsOnIds: task.dependsOnIds,
      utilizeIds: task.utilizeIds,
      mayUtilizeIds: task.mayUtilizeIds,
      order: task.order,
      dueDate: task.dueDate,
      graphX: task.graphX,
      graphY: task.graphY,
    })),
    notes: state.notes.map((note) => ({
      id: note.id,
      title: note.title,
      content: note.content,
      taskIds: note.taskIds,
      groupIds: note.groupIds,
      tagIds: note.tagIds,
    })),
    checklists: state.customChecklists.map((checklist) => ({
      id: checklist.id,
      name: checklist.name,
      taskIds: checklist.taskIds,
      createdAt: checklist.createdAt,
      updatedAt: checklist.updatedAt,
    })),
    graph: {
      layout: settings.graphLayout,
      grow: settings.graphGrow,
      lockOnMove: settings.graphLockOnMove,
      edgeWidth: settings.graphEdgeWidth,
      edgeFade: settings.graphEdgeFade,
      edgeGroupColor: settings.graphEdgeGroupColor,
      push: settings.graphForces.push,
      pull: settings.graphForces.pull,
      spacing: settings.graphForces.spacing,
      center: settings.graphForces.center,
      flow: settings.graphForces.flow,
      mult: settings.graphForces.mult,
      jostleKick: settings.graphJostle.kick,
      jostleDir: settings.graphJostle.dir,
      viewLayer: settings.graphViewLayer,
      depthReachBack: settings.graphDepthReachBack,
      depthReachAhead: settings.graphDepthReachAhead,
    },
  };
}
