import { create } from "zustand";
import { uid } from "@/lib/utils";
import type {
  AppSettings,
  CustomChecklist,
  DeletedTask,
  KanbanColumnId,
  Note,
  Project,
  Tag,
  Task,
  TaskGroup,
  TaskStatus,
  ViewType,
} from "@/lib/types";
import { DEFAULT_SETTINGS } from "@/lib/types";

export const PROJECT_ID = "p_main";

export type OutlineImportAnalysis = {
  stats: {
    newTasks: number;
    updatedTasks: number;
    skippedTags: number;
    skippedGroups: number;
  };
  tagsToCreate: unknown[];
  groupsToCreate: unknown[];
  conflicts: OutlineTaskConflict[];
};

export type OutlineTaskConflict = {
  taskId: string;
  name: string;
  existingName: string;
  existingCreatedAt: string;
  fileExportedAt: string;
  incoming: { createdAt?: string | null };
};

type UncompleteWarning = {
  taskId: string;
  taskName: string;
  dependents: { id: string; name: string; column: KanbanColumnId }[];
  next: { kind: "status"; status: TaskStatus };
} | null;

type OutlineMeta = {
  exportedAt: string | null;
  versionNote: string | null;
  preamble: string;
  groupBodies: Record<string, string>;
};

type Store = {
  projects: Project[];
  layerFolders: [];
  tags: Tag[];
  groups: TaskGroup[];
  tasks: Task[];
  deletedTasks: DeletedTask[];
  notes: Note[];
  customChecklists: CustomChecklist[];
  settings: AppSettings;
  activeProjectId: string | null;
  activeView: ViewType;
  selectedTaskId: string | null;
  selectedTaskIds: string[];
  selectedNoteId: string | null;
  sidebarOpen: boolean;
  graphScopeGroupId: string | null;
  graphEgoTaskId: string | null;
  graphShowAll: boolean;
  checklistFilterTaskId: string | null;
  calendarOpenDay: string | null;
  calendarDetailOpen: boolean;
  outlineNudgeGroups: number;
  uncompleteWarning: UncompleteWarning;
  outlineMeta: OutlineMeta;
  diskRevision: number;
  setView: (view: ViewType) => void;
  setSidebarOpen: (open: boolean) => void;
  selectTask: (id: string | null) => void;
  selectTasks: (ids: string[]) => void;
  toggleTaskSelection: (id: string) => void;
  clearTaskSelection: () => void;
  selectNote: (id: string | null) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  updateTask: (id: string, partial: Partial<Task>) => void;
  updateTasks: (ids: string[], partial: Partial<Task>) => void;
  setTaskStatus: (id: string, status: TaskStatus) => void;
  setTasksStatus: (ids: string[], status: TaskStatus) => void;
  setTaskGraphPos: (id: string, x: number | null, y: number | null) => void;
  setGroupGraphPos: (id: string, x: number | null, y: number | null) => void;
  updateGroup: (id: string, partial: Partial<TaskGroup>) => void;
  deleteGroup: (id: string) => void;
  moveTaskKanban: (id: string, column: KanbanColumnId) => void;
  createTask: (
    projectId: string,
    partial?: Partial<Task>,
    opts?: { select?: boolean },
  ) => string | null;
  deleteTask: (id: string) => void;
  deleteTasks: (ids: string[]) => void;
  reorderTasks: (ids: string[]) => void;
  createNote: (projectId: string, title?: string) => string;
  updateNote: (id: string, partial: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  createTag: (projectId: string, name: string) => string;
  updateTag: (id: string, partial: Partial<Tag>) => void;
  deleteTag: (id: string) => void;
  reorderTags: (projectId: string, ids: string[]) => void;
  createCustomChecklist: (projectId: string, name: string, taskIds: string[]) => string;
  attachCompletionImage: (id: string, dataUrl: string | null) => void;
  setGraphScopeGroupId: (id: string | null) => void;
  setGraphEgoTaskId: (id: string | null) => void;
  setGraphShowAll: (show: boolean) => void;
  openEgoGraph: (taskId: string) => void;
  openGroupGraph: (groupId: string) => void;
  openTaskChecklist: (taskId: string) => void;
  openCalendarDetail: (taskId: string) => void;
  closeCalendarDetail: () => void;
  setCalendarOpenDay: (day: string | null) => void;
  openEditOutline: () => void;
  requestGroupNudge: () => void;
  toggleCollapsedGroup: (id: string) => void;
  toggleCollapsedProject: (id: string) => void;
  updateProject: (id: string, partial: Partial<Project>) => void;
  confirmUncompleteWarning: () => void;
  cancelUncompleteWarning: () => void;
  importSave: (data: unknown, opts?: { prefer?: string }) => { projectId: string };
  analyzeOutlineImport: (projectId: string, data: unknown) => OutlineImportAnalysis;
  applyOutlineImportBase: (analysis: OutlineImportAnalysis) => void;
  applyOutlineImportOverwrite: (
    analysis: OutlineImportAnalysis,
    conflict: OutlineTaskConflict,
  ) => void;
};

function withStatus(task: Task, status: TaskStatus): Task {
  return {
    ...task,
    status,
    completedAt: status === "completed" ? new Date().toISOString() : null,
    kanbanColumn: status === "completed" ? "done" : task.kanbanColumn === "done" ? "todo" : task.kanbanColumn,
  };
}

function bump(partial: Partial<Store>): Partial<Store> {
  return { ...partial, diskRevision: (useStore.getState().diskRevision ?? 0) + 1 };
}

export const useStore = create<Store>()((set, get) => ({
  projects: [],
  layerFolders: [],
  tags: [],
  groups: [],
  tasks: [],
  deletedTasks: [],
  notes: [],
  customChecklists: [],
  settings: { ...DEFAULT_SETTINGS },
  activeProjectId: null,
  activeView: "list",
  selectedTaskId: null,
  selectedTaskIds: [],
  selectedNoteId: null,
  sidebarOpen: false,
  graphScopeGroupId: null,
  graphEgoTaskId: null,
  graphShowAll: false,
  checklistFilterTaskId: null,
  calendarOpenDay: null,
  calendarDetailOpen: false,
  outlineNudgeGroups: 0,
  uncompleteWarning: null,
  outlineMeta: { exportedAt: null, versionNote: null, preamble: "", groupBodies: {} },
  diskRevision: 0,
  setView: (view) => set({ activeView: view }),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  selectTask: (id) => set({ selectedTaskId: id, selectedTaskIds: id ? [id] : [] }),
  selectTasks: (ids) => set({ selectedTaskIds: ids, selectedTaskId: ids[0] ?? null }),
  toggleTaskSelection: (id) =>
    set((state) => {
      const has = state.selectedTaskIds.includes(id);
      const selectedTaskIds = has
        ? state.selectedTaskIds.filter((item) => item !== id)
        : [...state.selectedTaskIds, id];
      return { selectedTaskIds, selectedTaskId: selectedTaskIds[0] ?? null };
    }),
  clearTaskSelection: () => set({ selectedTaskId: null, selectedTaskIds: [] }),
  selectNote: (id) => set({ selectedNoteId: id }),
  updateSettings: (partial) =>
    set((state) => bump({ settings: { ...state.settings, ...partial } })),
  updateTask: (id, partial) =>
    set((state) =>
      bump({
        tasks: state.tasks.map((task) => (task.id === id ? { ...task, ...partial, id } : task)),
      }),
    ),
  updateTasks: (ids, partial) =>
    set((state) =>
      bump({
        tasks: state.tasks.map((task) => (ids.includes(task.id) ? { ...task, ...partial, id: task.id } : task)),
      }),
    ),
  setTaskStatus: (id, status) =>
    set((state) =>
      bump({ tasks: state.tasks.map((task) => (task.id === id ? withStatus(task, status) : task)) }),
    ),
  setTasksStatus: (ids, status) =>
    set((state) =>
      bump({
        tasks: state.tasks.map((task) => (ids.includes(task.id) ? withStatus(task, status) : task)),
      }),
    ),
  setTaskGraphPos: (id, x, y) =>
    set((state) =>
      bump({
        tasks: state.tasks.map((task) => (task.id === id ? { ...task, graphX: x, graphY: y } : task)),
      }),
    ),
  setGroupGraphPos: (id, x, y) =>
    set((state) =>
      bump({
        groups: state.groups.map((group) => (group.id === id ? { ...group, graphX: x, graphY: y } : group)),
      }),
    ),
  updateGroup: (id, partial) =>
    set((state) =>
      bump({
        groups: state.groups.map((group) => (group.id === id ? { ...group, ...partial, id } : group)),
      }),
    ),
  deleteGroup: (id) =>
    set((state) => bump({ groups: state.groups.filter((group) => group.id !== id && group.parentId !== id) })),
  moveTaskKanban: (id, column) =>
    set((state) =>
      bump({
        tasks: state.tasks.map((task) =>
          task.id === id
            ? {
                ...task,
                kanbanColumn: column,
                status: column === "done" ? "completed" : "active",
                completedAt: column === "done" ? new Date().toISOString() : null,
              }
            : task,
        ),
      }),
    ),
  createTask: (projectId, partial, opts) => {
    const groups = get().groups.filter((group) => group.projectId === projectId);
    const groupId =
      partial?.groupId && groups.some((group) => group.id === partial.groupId)
        ? partial.groupId
        : groups[0]?.id;
    if (!groupId) return null;
    const id = uid("t_");
    const task: Task = {
      id,
      projectId,
      name: partial?.name ?? "Untitled",
      description: partial?.description ?? "",
      status: "active",
      tagIds: partial?.tagIds ?? [],
      groupId,
      dependsOnIds: partial?.dependsOnIds ?? [],
      utilizeIds: partial?.utilizeIds ?? [],
      mayUtilizeIds: partial?.mayUtilizeIds ?? [],
      createdAt: new Date().toISOString(),
      completedAt: null,
      dueDate: partial?.dueDate ?? null,
      order: get().tasks.length,
      kanbanColumn: partial?.kanbanColumn ?? "todo",
      completionImage: null,
      graphX: null,
      graphY: null,
      focusSeconds: 0,
    };
    set((state) =>
      bump({
        tasks: [...state.tasks, task],
        ...(opts?.select === false ? {} : { selectedTaskId: id, selectedTaskIds: [id] }),
      }),
    );
    return id;
  },
  deleteTask: (id) => set((state) => bump({ tasks: state.tasks.filter((task) => task.id !== id) })),
  deleteTasks: (ids) =>
    set((state) => bump({ tasks: state.tasks.filter((task) => !ids.includes(task.id)) })),
  reorderTasks: (ids) =>
    set((state) => {
      const rank = new Map(ids.map((id, index) => [id, index]));
      return bump({
        tasks: state.tasks.map((task) => (rank.has(task.id) ? { ...task, order: rank.get(task.id)! } : task)),
      });
    }),
  createNote: (projectId, title = "Untitled") => {
    const id = uid("n_");
    const now = new Date().toISOString();
    set((state) =>
      bump({
        notes: [
          ...state.notes,
          {
            id,
            projectId,
            title,
            content: "",
            taskIds: [],
            groupIds: [],
            tagIds: [],
            createdAt: now,
            updatedAt: now,
          },
        ],
        selectedNoteId: id,
      }),
    );
    return id;
  },
  updateNote: (id, partial) =>
    set((state) =>
      bump({
        notes: state.notes.map((note) =>
          note.id === id ? { ...note, ...partial, id, updatedAt: new Date().toISOString() } : note,
        ),
      }),
    ),
  deleteNote: (id) =>
    set((state) =>
      bump({
        notes: state.notes.filter((note) => note.id !== id),
        selectedNoteId: state.selectedNoteId === id ? null : state.selectedNoteId,
      }),
    ),
  createTag: (projectId, name) => {
    const id = uid("tag_");
    set((state) =>
      bump({
        tags: [...state.tags, { id, projectId, name, color: "#8fa3b8" }],
      }),
    );
    return id;
  },
  updateTag: (id, partial) =>
    set((state) =>
      bump({ tags: state.tags.map((tag) => (tag.id === id ? { ...tag, ...partial, id } : tag)) }),
    ),
  deleteTag: (id) => set((state) => bump({ tags: state.tags.filter((tag) => tag.id !== id) })),
  reorderTags: (_projectId, ids) =>
    set((state) => {
      const rank = new Map(ids.map((id, index) => [id, index]));
      const tags = [...state.tags].sort(
        (left, right) => (rank.get(left.id) ?? 0) - (rank.get(right.id) ?? 0),
      );
      return bump({ tags });
    }),
  createCustomChecklist: (projectId, name, taskIds) => {
    const trimmed = name.trim();
    const unique = [...new Set(taskIds.filter(Boolean))];
    if (!trimmed || unique.length === 0) return "";
    const id = uid("cl_");
    const now = new Date().toISOString();
    set((state) =>
      bump({
        customChecklists: [
          ...state.customChecklists,
          { id, projectId, name: trimmed, taskIds: unique, createdAt: now, updatedAt: now },
        ],
      }),
    );
    return id;
  },
  attachCompletionImage: (id, dataUrl) =>
    set((state) =>
      bump({
        tasks: state.tasks.map((task) => (task.id === id ? { ...task, completionImage: dataUrl } : task)),
      }),
    ),
  setGraphScopeGroupId: (id) => set({ graphScopeGroupId: id, graphEgoTaskId: null, graphShowAll: false }),
  setGraphEgoTaskId: (id) => set({ graphEgoTaskId: id, graphScopeGroupId: null, graphShowAll: false }),
  setGraphShowAll: (show) => set({ graphShowAll: show, graphEgoTaskId: null, graphScopeGroupId: null }),
  openEgoGraph: (taskId) =>
    set({ activeView: "graph", graphEgoTaskId: taskId, graphScopeGroupId: null, graphShowAll: false }),
  openGroupGraph: (groupId) =>
    set({ activeView: "graph", graphScopeGroupId: groupId, graphEgoTaskId: null, graphShowAll: false }),
  openTaskChecklist: (taskId) => set({ activeView: "checklists", checklistFilterTaskId: taskId }),
  openCalendarDetail: (taskId) =>
    set({ calendarDetailOpen: true, selectedTaskId: taskId, selectedTaskIds: [taskId] }),
  closeCalendarDetail: () => set({ calendarDetailOpen: false }),
  setCalendarOpenDay: (day) => set({ calendarOpenDay: day }),
  openEditOutline: () => {},
  requestGroupNudge: () => set((state) => ({ outlineNudgeGroups: state.outlineNudgeGroups + 1 })),
  toggleCollapsedGroup: (id) =>
    set((state) => {
      const current = state.settings.collapsedGroupIds ?? [];
      const collapsedGroupIds = current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id];
      return { settings: { ...state.settings, collapsedGroupIds } };
    }),
  toggleCollapsedProject: (id) =>
    set((state) => {
      const current = state.settings.collapsedProjectIds ?? [];
      const collapsedProjectIds = current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id];
      return { settings: { ...state.settings, collapsedProjectIds } };
    }),
  updateProject: (id, partial) =>
    set((state) => ({
      projects: state.projects.map((project) => (project.id === id ? { ...project, ...partial } : project)),
    })),
  confirmUncompleteWarning: () => set({ uncompleteWarning: null }),
  cancelUncompleteWarning: () => set({ uncompleteWarning: null }),
  importSave: () => ({ projectId: PROJECT_ID }),
  analyzeOutlineImport: () => ({
    stats: { newTasks: 0, updatedTasks: 0, skippedTags: 0, skippedGroups: 0 },
    tagsToCreate: [],
    groupsToCreate: [],
    conflicts: [],
  }),
  applyOutlineImportBase: () => {},
  applyOutlineImportOverwrite: () => {},
}));

void PROJECT_ID;
