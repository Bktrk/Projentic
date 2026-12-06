import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { allowAppDataWrites, tauriAppStorage } from "./desktop-storage";
import { resolveNoteLinksForImport } from "./note-links";
import type {
  AccentPalette,
  AppData,
  AppSettings,
  CustomChecklist,
  DeletedTask,
  IndexKind,
  KanbanColumnId,
  LayerFolder,
  Note,
  Project,
  Story,
  StoryEvent,
  StoryIndexEntry,
  Tag,
  Task,
  TaskGroup,
  TaskStatus,
  ThemeMode,
  ViewType,
  StoriesView,
  PomodoroState,
  PomodoroSettings,
} from "./types";
import {
  DEFAULT_POMODORO_SETTINGS,
  DEFAULT_POMODORO_STATE,
  DEFAULT_NAV_ORDER,
  DEFAULT_SETTINGS,
  normalizeAppSettings,
  normalizeAppearance,
  normalizeProjectSettings,
  persistAppGraphForces,
  stripAppAppearance,
  pickDistinctColor,
  pickChildGroupColor,
  groupColor,
  colorFromId,
  hslOffsetBetween,
  migrateGroupColorOffsets,
  ensureProjectColors,
  ensureLayerFolderColors,
  layerFolderColor,
  nestProjectUnderFolder,
  projectColor,
  unnestProjectFromFolder,
  MAX_GROUPS_PER_PROJECT,
} from "./types";
import { nextRootOrder } from "./layer-folders";
import { unwatchOpenedFile } from "./watched-file";
import { todayISO, uid, safeImageSrc } from "./utils";
import {
  canCompleteTask,
  inProgressDependents,
  reduceAllTaskDependencies,
  reduceDependsOn,
  type UncompleteWarning,
} from "./deps";
import { canAddSubgroup, canMoveGroup } from "./group-tree";
import { isRecognizedSave, stripDangerousKeys } from "./save-io";

function withTaskStatus(t: Task, status: TaskStatus): Task {
  return {
    ...t,
    status,
    completedAt: status === "completed" ? new Date().toISOString() : null,
    kanbanColumn:
      status === "completed"
        ? "done"
        : t.kanbanColumn === "done"
          ? "todo"
          : t.kanbanColumn,
  };
}
import { customChecklistGoalId } from "./checklists";
import { normalizeForceParams, normalizeJostleParams } from "./graph-forces";
import {
  eventLinkText,
  mentionedIndexIds,
  mergeIndexIds,
  migrateStoryEvents,
} from "./story-data";

const STORAGE_KEY = "bp-data";
const DATA_VERSION = 16;

function projectLayerOn(p: Project, activeId: string | null): boolean {
  if (typeof p.layerOn === "boolean") return p.layerOn;
  if (!activeId) return true;
  return p.id === activeId;
}

function onLayerProjectIds(
  projects: Project[],
  activeId: string | null,
): Set<string> {
  const ids = projects
    .filter((p) => projectLayerOn(p, activeId))
    .map((p) => p.id);
  if (ids.length) return new Set(ids);
  if (activeId) return new Set([activeId]);
  return new Set();
}

export interface OutlineExportPayload {
  format: "bpmanager-outline";
  version: 1 | 2;
  exportedAt: string;
  projectName?: string;
  /** Intro between the header and the first group. Not shown. */
  preamble?: string;
  /** `_Version:` text. Not shown. */
  versionNote?: string;
  groups: Array<{
    id: string;
    name: string;
    parentId: string | null;
    color: string | null;
    colorOffset?: { h: number; s: number; l: number } | null;
    dependsOnIds: string[];
    order: number;
    graphX?: number | null;
    graphY?: number | null;
    body?: string;
  }>;
  tags: Array<{ id: string; name: string; color: string }>;
  tasks: Array<{
    id: string;
    name: string;
    description?: string;
    status?: TaskStatus;
    tagIds?: string[];
    groupId: string;
    dependsOnIds?: string[];
    utilizeIds?: string[];
    mayUtilizeIds?: string[];
    dueDate?: string | null;
    kanbanColumn?: KanbanColumnId;
    createdAt?: string;
    order?: number;
    graphX?: number | null;
    graphY?: number | null;
  }>;
  deletedTasks?: Array<{
    id: string;
    name: string;
    description?: string;
    status?: TaskStatus;
    tagIds?: string[];
    groupId: string;
    dependsOnIds?: string[];
    utilizeIds?: string[];
    mayUtilizeIds?: string[];
    dueDate?: string | null;
    kanbanColumn?: KanbanColumnId;
    createdAt?: string;
    order?: number;
    graphX?: number | null;
    graphY?: number | null;
    deletedAt: string;
  }>;
  notes?: Array<{
    id: string;
    title: string;
    content: string;
    taskIds?: string[];
    groupIds?: string[];
    tagIds?: string[];
  }>;
  appearance?: {
    theme?: AppSettings["theme"];
    accent?: AppSettings["accent"];
    customAccent?: string | null;
    tintStrength?: number;
  };
  settings?: Partial<AppSettings>;
}

function liveSettings(
  projects: Project[],
  projectId: string | null,
  global: AppSettings,
): AppSettings {
  const project = projects.find((p) => p.id === projectId);
  // Project owns nav/graph/etc.; theme/chrome + force prefs stay on the app.
  return {
    ...normalizeProjectSettings(project?.settings ?? global, global),
    ...normalizeAppearance(global, global),
    ...persistAppGraphForces(global),
    privacyNoticeDismissed: global.privacyNoticeDismissed,
  };
}

function stampProjectSettings(
  projects: Project[],
  projectId: string | null,
  settings: AppSettings,
): Project[] {
  if (!projectId) return projects;
  const projectOnly = {
    ...stripAppAppearance(settings),
  } as AppSettings;
  return projects.map((p) =>
    p.id === projectId ? { ...p, settings: projectOnly } : p,
  );
}

function migrateProjectsSettings(
  projects: Project[],
  fallback: AppSettings,
): Project[] {
  return ensureProjectColors(
    projects.map((p) => ({
      ...p,
      settings: {
        ...stripAppAppearance(
          normalizeProjectSettings(p.settings ?? fallback, fallback),
        ),
      } as AppSettings,
    })),
  );
}

/** App-wide appearance blob (theme/chrome). Never taken from a project. */
function persistAppAppearance(settings: AppSettings) {
  return normalizeAppearance(settings, settings);
}

/**
 * Resolve appearance from the top-level settings JSON, with a one-time lift
 * from legacy project.settings that still carried theme/chrome.
 */
function resolvePersistedAppearance(
  rawSettings: Partial<AppSettings> | null | undefined,
  projects: Project[] | undefined,
  fallback: AppSettings,
) {
  const fromTop = normalizeAppearance(rawSettings, fallback);
  const topHadTheme =
    rawSettings?.theme === "light" || rawSettings?.theme === "dark";
  if (topHadTheme) return fromTop;
  for (const proj of projects ?? []) {
    const ps = proj.settings as Partial<AppSettings> | undefined;
    if (ps?.theme === "light" || ps?.theme === "dark") {
      return normalizeAppearance(ps, { ...fromTop, ...fallback });
    }
  }
  return fromTop;
}

/** Force prefs from top-level settings, with a one-time lift from projects. */
function resolvePersistedGraphForces(
  rawSettings: Partial<AppSettings> | null | undefined,
  projects: Project[] | undefined,
  fallback: AppSettings,
) {
  if (rawSettings?.graphForces) {
    return persistAppGraphForces({ ...fallback, ...rawSettings });
  }
  for (const proj of projects ?? []) {
    const ps = proj.settings as Partial<AppSettings> | undefined;
    if (ps?.graphForces) {
      return persistAppGraphForces({ ...fallback, ...ps });
    }
  }
  return persistAppGraphForces(fallback);
}

/** Ensure folder colors + nest member tints like child task groups. */
function migrateLayerFolders(
  folders: LayerFolder[] | undefined | null,
  projects: Project[],
): { layerFolders: LayerFolder[]; projects: Project[] } {
  const rawFolders = folders ?? [];
  const layerFolders = ensureLayerFolderColors(rawFolders, projects);
  const nextProjects = projects.map((p) => {
    if (!p.layerFolderId) {
      return { ...p, colorOffset: null };
    }
    const folder = layerFolders.find((f) => f.id === p.layerFolderId);
    if (!folder) {
      return unnestProjectFromFolder(
        { ...p, layerFolderId: null },
        layerFolders,
      );
    }
    if (p.colorOffset != null) {
      return { ...p, color: null };
    }
    // Legacy nested projects with absolute color → follow folder exactly.
    return {
      ...p,
      color: null,
      colorOffset: null,
    };
  });
  return { layerFolders, projects: ensureProjectColors(nextProjects) };
}

export type OutlineTaskConflict = {
  incoming: OutlineExportPayload["tasks"][number];
  existingId: string;
  existingName: string;
  existingCreatedAt?: string;
  fileExportedAt?: string;
};

export type OutlineImportAnalysis = {
  projectId: string;
  payload: OutlineExportPayload;
  groupIdMap: Record<string, string>;
  tagIdMap: Record<string, string>;
  taskIdMap: Record<string, string>;
  groupsToCreate: OutlineExportPayload["groups"];
  tagsToCreate: OutlineExportPayload["tags"];
  conflicts: OutlineTaskConflict[];
  stats: {
    newTasks: number;
    skippedTags: number;
    skippedGroups: number;
  };
};

export interface StoryExportPayload {
  format: "bpstories-timeline";
  version: 1;
  exportedAt: string;
  storyName: string;
  events: Array<{
    name: string;
    description: string;
    era: string;
    year: number | null;
    month: number | null;
    day: number | null;
    order: number;
    indexNames: string[];
  }>;
  indexEntries: Array<{
    name: string;
    kind: IndexKind;
    description: string;
    order: number;
  }>;
}

const INDEX_KIND_IDS = new Set<IndexKind>(["place", "creature", "object"]);

function asIndexKind(v: unknown): IndexKind {
  return INDEX_KIND_IDS.has(v as IndexKind) ? (v as IndexKind) : "object";
}

function savedGraphPos(
  x: unknown,
  y: unknown,
): { x: number; y: number } | null {
  if (typeof x !== "number" || typeof y !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function remapImportedIds(
  ids: string[] | undefined,
  map: Record<string, string>,
): string[] {
  return [
    ...new Set(
      (ids ?? [])
        .map((id) => map[id])
        .filter((id): id is string => !!id),
    ),
  ];
}

function isOutlineExport(raw: unknown): raw is OutlineExportPayload {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (o.format === "bpmanager-outline") return true;
  if (o.format === "bpstories-timeline") return false;
  if (Array.isArray(o.projects)) return false;
  return Array.isArray(o.groups) && Array.isArray(o.tasks);
}

function isFullSave(raw: unknown): raw is AppData {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  return Array.isArray(o.projects) && typeof o.version === "number";
}

function isStoryExport(raw: unknown): raw is StoryExportPayload {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  if (o.format === "bpstories-timeline") return true;
  if (o.format === "bpmanager-outline") return false;
  if (Array.isArray(o.projects)) return false;
  const events = o.events ?? o.storyEvents;
  const entries = o.indexEntries ?? o.storyIndexEntries;
  return Array.isArray(events) && Array.isArray(entries);
}

type LegacyTask = Task & { parentId?: string | null };

function emptyTask(
  projectId: string,
  groupId: string,
  name: string,
  order: number,
): Task {
  const now = new Date().toISOString();
  return {
    id: uid("t_"),
    projectId,
    name,
    description: "",
    status: "active",
    tagIds: [],
    groupId,
    dependsOnIds: [],
    utilizeIds: [],
    mayUtilizeIds: [],
    createdAt: now,
    completedAt: null,
    dueDate: null,
    order,
    kanbanColumn: "todo",
    completionImage: null,
    graphX: null,
    graphY: null,
    focusSeconds: 0,
  };
}

function migrateTasksAndGroups(
  projects: Project[],
  groups: TaskGroup[],
  tasks: LegacyTask[],
): { groups: TaskGroup[]; tasks: Task[] } {
  const nextGroups = migrateGroupColorOffsets(
    groups.map((g) => ({
      ...g,
      parentId: g.parentId ?? null,
      color: g.color ?? null,
      colorOffset: g.colorOffset ?? null,
      dependsOnIds: g.dependsOnIds ?? [],
      graphX: g.graphX ?? null,
      graphY: g.graphY ?? null,
    })),
  );
  const firstGroup = new Map<string, string>();
  for (const g of nextGroups) {
    if (!firstGroup.has(g.projectId)) firstGroup.set(g.projectId, g.id);
  }
  const nextTasks: Task[] = tasks.map((t) => {
    const groupId =
      t.groupId && nextGroups.some((g) => g.id === t.groupId)
        ? t.groupId
        : (firstGroup.get(t.projectId) ?? t.groupId);
    return {
      ...t,
      groupId,
      tagIds: t.tagIds ?? [],
      dependsOnIds: t.dependsOnIds ?? [],
      utilizeIds: t.utilizeIds ?? [],
      mayUtilizeIds: t.mayUtilizeIds ?? [],
      graphX: t.graphX ?? null,
      graphY: t.graphY ?? null,
      focusSeconds: t.focusSeconds ?? 0,
      completionImage: t.completionImage ?? null,
      kanbanColumn: t.kanbanColumn ?? "todo",
    };
  });
  return { groups: nextGroups, tasks: nextTasks };
}

function seedData(): AppData {
  return {
    version: DATA_VERSION,
    projects: [],
    layerFolders: [],
    tags: [],
    groups: [],
    tasks: [],
    deletedTasks: [],
    notes: [],
    customChecklists: [],
    stories: [],
    storyEvents: [],
    storyIndexEntries: [],
    settings: { ...DEFAULT_SETTINGS },
    activeProjectId: null,
    activeStoryId: null,
    activeView: "list",
    storiesView: "timeline",
    selectedTaskId: null,
    selectedNoteId: null,
    selectedIndexId: null,
    sidebarOpen: true,
    pomodoro: { ...DEFAULT_POMODORO_STATE },
  };
}

const DEMO_PROJECT_IDS = new Set(["p_demo", "p_life"]);

function withoutDemoProjects<T extends { projectId?: string; id?: string }>(
  items: T[],
  projectKey: "projectId" | "id" = "projectId",
): T[] {
  return items.filter((item) => {
    const id = projectKey === "id" ? item.id : item.projectId;
    return !id || !DEMO_PROJECT_IDS.has(id);
  });
}

function phaseDurationSec(phase: PomodoroState["phase"], settings: PomodoroSettings) {
  if (phase === "work") return settings.workMinutes * 60;
  if (phase === "short_break") return settings.shortBreakMinutes * 60;
  return settings.longBreakMinutes * 60;
}

function advancePomodoro(
  state: PomodoroState,
  settings: PomodoroSettings,
  skip: boolean,
): PomodoroState {
  let phase = state.phase;
  let workSessionsCompleted = state.workSessionsCompleted;
  if (phase === "work") {
    workSessionsCompleted += 1;
    phase =
      workSessionsCompleted % settings.sessionsUntilLongBreak === 0
        ? "long_break"
        : "short_break";
    if (phase === "long_break") workSessionsCompleted = 0;
  } else {
    phase = "work";
  }
  if (skip && state.phase !== "work") {
    phase = "work";
  }
  return {
    ...state,
    phase,
    workSessionsCompleted,
    running: false,
    endsAt: null,
    remainingSec: phaseDurationSec(phase, settings),
  };
}

function linkedChecklistStillValid(
  linkedId: string | null,
  taskIds: Set<string>,
  customChecklists: CustomChecklist[],
): string | null {
  if (!linkedId) return null;
  if (linkedId.startsWith("custom:")) {
    const clId = linkedId.slice(7);
    const cl = customChecklists.find((c) => c.id === clId);
    if (!cl) return null;
    const goalId = customChecklistGoalId(cl);
    return goalId && taskIds.has(goalId) ? linkedId : null;
  }
  return taskIds.has(linkedId) ? linkedId : null;
}

function pruneCustomChecklists(
  lists: CustomChecklist[],
  removedTaskIds: Set<string>,
): CustomChecklist[] {
  return lists
    .map((cl) => ({
      ...cl,
      taskIds: cl.taskIds.filter((id) => !removedTaskIds.has(id)),
      updatedAt: new Date().toISOString(),
    }))
    .filter((cl) => cl.taskIds.length > 0);
}

function creditFocusToChecklist(
  tasks: Task[],
  linkedId: string | null,
  seconds: number,
  customChecklists: CustomChecklist[] = [],
): Task[] {
  if (!linkedId || seconds <= 0) return tasks;
  if (linkedId.startsWith("custom:")) {
    const cl = customChecklists.find((c) => c.id === linkedId.slice(7));
    if (!cl) return tasks;
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const steps = cl.taskIds
      .map((id) => byId.get(id))
      .filter((t): t is Task => !!t);
    const target =
      steps.find((t) => t.status !== "completed") ?? steps[steps.length - 1];
    if (!target) return tasks;
    return tasks.map((t) =>
      t.id === target.id
        ? { ...t, focusSeconds: (t.focusSeconds ?? 0) + seconds }
        : t,
    );
  }
  const goal = tasks.find((t) => t.id === linkedId);
  if (!goal) return tasks;
  const nextOpen =
    goal.status !== "completed"
      ? goal
      : tasks.find(
          (t) =>
            t.projectId === goal.projectId &&
            goal.dependsOnIds.includes(t.id) &&
            t.status !== "completed",
        );
  const target = nextOpen ?? goal;
  return tasks.map((t) =>
    t.id === target.id
      ? { ...t, focusSeconds: (t.focusSeconds ?? 0) + seconds }
      : t,
  );
}

type Store = AppData & {
  graphScopeGroupId: string | null;
  graphEgoTaskId: string | null;
  graphShowAll: boolean;
  checklistFilterTaskId: string | null;
  selectedTaskIds: string[];
  calendarDetailOpen: boolean;
  /** Calendar tab: which day popup is open (survives details-rail remount). */
  calendarOpenDay: string | null;
  editOutlineOpen: boolean;
  editTimelineOpen: boolean;
  selectedEventId: string | null;
  outlineNudgeGroups: boolean;
  uncompleteWarning: UncompleteWarning | null;
  setGraphScopeGroupId: (id: string | null) => void;
  setGraphEgoTaskId: (id: string | null) => void;
  setGraphShowAll: (v: boolean) => void;
  openEgoGraph: (taskId: string) => void;
  openGroupGraph: (groupId: string) => void;
  openTaskChecklist: (taskId: string) => void;
  createProject: (
    name: string,
    description?: string,
    opts?: { focus?: boolean; layerOn?: boolean },
  ) => string;
  renameProject: (id: string, name: string) => void;
  updateProject: (
    id: string,
    partial: Partial<
      Pick<
        Project,
        | "name"
        | "description"
        | "color"
        | "sourcePath"
        | "markdownExportedAt"
        | "markdownVersion"
      >
    >,
  ) => void;
  deleteProject: (id: string) => void;
  setActiveProject: (id: string) => void;
  setProjectLayerOn: (id: string, layerOn: boolean) => void;
  createLayerFolder: (name?: string, projectIds?: string[]) => string;
  renameLayerFolder: (id: string, name: string) => void;
  updateLayerFolder: (
    id: string,
    partial: Partial<Pick<LayerFolder, "name" | "color">>,
  ) => void;
  deleteLayerFolder: (id: string) => void;
  /** Pull projects out of their layer folders; dissolve folders left with <2. */
  ungroupProjects: (projectIds: string[]) => void;
  setLayerFolderCollapsed: (id: string, collapsed: boolean) => void;
  setLayerFolderOn: (id: string, layerOn: boolean) => void;
  moveProjectInLayers: (
    projectId: string,
    target: {
      folderId: string | null;
      beforeId?: string | null;
      afterId?: string | null;
      /** Drop onto a lone root project → create/join folder */
      groupWithProjectId?: string | null;
    },
  ) => void;
  reorderLayerFolder: (
    folderId: string,
    beforeId?: string | null,
    afterId?: string | null,
  ) => void;
  mergeOnLayers: (opts?: {
    keepFocused?: boolean;
    deleteSources?: boolean;
    name?: string;
    /** Merge these projects instead of whatever layers are currently on */
    projectIds?: string[];
  }) => string | null;
  createStory: (name: string) => string;
  renameStory: (id: string, name: string) => void;
  deleteStory: (id: string) => void;
  setActiveStory: (id: string | null) => void;
  setView: (view: ViewType) => void;
  setStoriesView: (view: StoriesView) => void;
  selectTask: (id: string | null) => void;
  selectTasks: (ids: string[]) => void;
  toggleTaskSelection: (id: string) => void;
  clearTaskSelection: () => void;
  openCalendarDetail: (id: string) => void;
  closeCalendarDetail: () => void;
  setCalendarOpenDay: (day: string | null) => void;
  openEditOutline: () => void;
  closeEditOutline: () => void;
  setEditOutlineOpen: (open: boolean) => void;
  requestGroupNudge: () => void;
  clearOutlineNudge: () => void;
  updateTasks: (ids: string[], partial: Partial<Task>) => void;
  selectNote: (id: string | null) => void;
  setSidebarOpen: (open: boolean) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  toggleCollapsedGroup: (id: string) => void;
  toggleCollapsedProject: (id: string) => void;
  setTheme: (theme: ThemeMode) => void;
  setAccent: (accent: AccentPalette) => void;
  createTag: (projectId: string, name: string, color?: string) => string;
  updateTag: (id: string, partial: Partial<Tag>) => void;
  deleteTag: (id: string) => void;
  reorderTags: (projectId: string, ids: string[]) => void;
  createGroup: (
    projectId: string,
    name: string,
    parentId?: string | null,
  ) => string | null;
  updateGroup: (id: string, partial: Partial<TaskGroup>) => void;
  deleteGroup: (id: string) => void;
  moveGroup: (id: string, parentId: string | null, order?: number) => boolean;
  setGroupGraphPos: (id: string, x: number | null, y: number | null) => void;
  createTask: (
    projectId: string,
    partial: Partial<Task> & { name: string },
    opts?: { select?: boolean },
  ) => string | null;
  updateTask: (id: string, partial: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  deleteTasks: (ids: string[]) => void;
  reorderTasks: (ids: string[]) => void;
  setTaskStatus: (id: string, status: TaskStatus) => void;
  setTasksStatus: (ids: string[], status: TaskStatus) => void;
  moveTaskKanban: (id: string, column: KanbanColumnId, order?: number) => void;
  setTaskGraphPos: (id: string, x: number | null, y: number | null) => void;
  attachCompletionImage: (id: string, dataUrl: string | null) => void;
  createNote: (projectId: string, title?: string) => string;
  updateNote: (id: string, partial: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  createCustomChecklist: (
    projectId: string,
    name: string,
    taskIds: string[],
  ) => string;
  deleteCustomChecklist: (id: string) => void;
  permanentlyDeleteTask: (id: string) => void;
  permanentlyDeleteAll: (projectId: string) => void;
  recoverTask: (id: string) => void;
  recoverAllDeleted: (projectId: string) => void;
  confirmUncompleteWarning: () => void;
  cancelUncompleteWarning: () => void;
  updatePomodoroSettings: (partial: Partial<PomodoroSettings>) => void;
  pomodoroStart: () => void;
  pomodoroPause: () => void;
  pomodoroReset: () => void;
  pomodoroSkip: () => void;
  pomodoroSetPhase: (phase: PomodoroState["phase"]) => void;
  pomodoroTick: () => void;
  pomodoroLinkChecklist: (goalTaskId: string | null) => void;
  selectIndexEntry: (id: string | null) => void;
  selectStoryEvent: (id: string | null) => void;
  openStoryEvent: (id: string) => void;
  openEditTimeline: () => void;
  closeEditTimeline: () => void;
  setEditTimelineOpen: (open: boolean) => void;
  createStoryEvent: (storyId: string, name: string) => string;
  updateStoryEvent: (id: string, partial: Partial<StoryEvent>) => void;
  deleteStoryEvent: (id: string) => void;
  reorderStoryEvents: (storyId: string, ids: string[]) => void;
  createIndexEntry: (storyId: string, name: string, kind: IndexKind) => string;
  updateIndexEntry: (id: string, partial: Partial<StoryIndexEntry>) => void;
  deleteIndexEntry: (id: string) => void;
  reorderIndexEntries: (storyId: string, ids: string[]) => void;
  exportData: () => AppData;
  importData: (data: AppData) => void;
  importSave: (
    raw: unknown,
    opts?: { intoStoryId?: string | null; prefer?: "project" | "story" },
  ) => {
    kind: "full" | "story" | "outline";
    projectId: string | null;
    storyId?: string;
  };
  importFullSaveAsNew: (
    raw: AppData,
    prefer?: "project" | "story",
  ) => {
    kind: "full";
    projectId: string | null;
    storyId?: string;
  };
  exportOutline: (projectId: string) => OutlineExportPayload;
  exportStory: (storyId: string) => StoryExportPayload;
  importStoryFile: (
    raw: unknown,
    opts?: { intoStoryId?: string | null },
  ) => { storyId: string };
  analyzeOutlineImport: (
    projectId: string,
    data: OutlineExportPayload,
  ) => OutlineImportAnalysis;
  applyOutlineImportBase: (analysis: OutlineImportAnalysis) => void;
  applyOutlineImportOverwrite: (
    analysis: OutlineImportAnalysis,
    conflict: OutlineTaskConflict,
  ) => void;
  resetDemo: () => void;
};

const initial = seedData();

function applyUncomplete(
  tasks: Task[],
  warning: UncompleteWarning,
): Task[] {
  return tasks.map((t) => {
    if (t.id !== warning.taskId) return t;
    if (warning.next.kind === "status") {
      return {
        ...t,
        status: warning.next.status,
        completedAt: null,
        kanbanColumn: t.kanbanColumn === "done" ? "in_progress" : t.kanbanColumn,
      };
    }
    return {
      ...t,
      status: warning.next.column === "done" ? "completed" : "active",
      completedAt: warning.next.column === "done" ? new Date().toISOString() : null,
      kanbanColumn: warning.next.column,
    };
  });
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initial,
      deletedTasks: initial.deletedTasks ?? [],
      customChecklists: initial.customChecklists ?? [],
      stories: initial.stories ?? [],
      storyEvents: initial.storyEvents ?? [],
      storyIndexEntries: initial.storyIndexEntries ?? [],
      activeStoryId: initial.activeStoryId ?? null,
      selectedTaskIds: [],
      selectedIndexId: null,
      selectedEventId: null,
      calendarDetailOpen: false,
      calendarOpenDay: null,
      editOutlineOpen: false,
      editTimelineOpen: false,
      outlineNudgeGroups: false,
      uncompleteWarning: null,
      graphScopeGroupId: null,
      graphEgoTaskId: null,
      graphShowAll: true,
      checklistFilterTaskId: null,
      pomodoro: initial.pomodoro ?? { ...DEFAULT_POMODORO_STATE },

      setGraphScopeGroupId: (id) =>
        set({ graphScopeGroupId: id, graphEgoTaskId: null }),
      setGraphEgoTaskId: (id) => set({ graphEgoTaskId: id }),
      setGraphShowAll: (v) => set({ graphShowAll: v }),
      openEgoGraph: (taskId) => {
        const task = get().tasks.find((t) => t.id === taskId);
        set({
          graphEgoTaskId: taskId,
          activeView: "graph",
          selectedTaskId: taskId,
          selectedTaskIds: [taskId],
          graphScopeGroupId: task?.groupId ?? get().graphScopeGroupId,
          graphShowAll: false,
        });
      },
      openGroupGraph: (groupId) =>
        set({
          graphScopeGroupId: groupId,
          graphEgoTaskId: null,
          graphShowAll: false,
          activeView: "graph",
        }),
      openTaskChecklist: (taskId) => {
        set({
          activeView: "checklists",
          selectedTaskId: taskId,
          selectedTaskIds: [taskId],
          checklistFilterTaskId: taskId,
        });
      },

      createProject: (name, description = "", opts) => {
        const id = uid("p_");
        const focus = opts?.focus !== false;
        const alone = get().projects.length === 0;
        const layerOn = opts?.layerOn ?? true;
        const live = get().settings;
        const settings = {
          ...normalizeProjectSettings(live, live),
          ...normalizeAppearance(live, live),
          privacyNoticeDismissed: live.privacyNoticeDismissed,
        };
        const color = pickDistinctColor(
          get().projects.map((p) => p.color || colorFromId(p.id)),
          id,
        );
        const order = nextRootOrder(
          get().projects,
          get().layerFolders ?? [],
        );
        const project: Project = {
          id,
          name: name.trim() || "Untitled",
          description,
          createdAt: new Date().toISOString(),
          color,
          settings: {
            ...stripAppAppearance(settings),
          } as AppSettings,
          layerOn: alone ? true : layerOn,
          layerFolderId: null,
          order,
        };
        set((s) => ({
          projects: [
            ...stampProjectSettings(s.projects, s.activeProjectId, s.settings),
            project,
          ],
          ...(focus
            ? {
                activeProjectId: id,
                settings,
                activeView: settings.defaultView,
                selectedTaskId: null,
                selectedTaskIds: [],
                selectedNoteId: null,
                graphScopeGroupId: null,
                graphEgoTaskId: null,
              }
            : {}),
        }));
        return id;
      },
      renameProject: (id, name) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === id ? { ...p, name: name.trim() || p.name } : p,
          ),
        })),
      updateProject: (id, partial) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== id) return p;
            const next = { ...p };
            if (typeof partial.name === "string") {
              next.name = partial.name.trim() || p.name;
            }
            if (typeof partial.description === "string") {
              next.description = partial.description;
            }
            if (partial.color !== undefined) {
              // Nested projects follow the folder — store as colorOffset (child groups).
              if (p.layerFolderId) {
                const folder = (s.layerFolders ?? []).find(
                  (f) => f.id === p.layerFolderId,
                );
                if (folder && partial.color) {
                  next.color = null;
                  next.colorOffset = hslOffsetBetween(
                    layerFolderColor(folder),
                    partial.color,
                  );
                }
              } else {
                next.color = partial.color;
                next.colorOffset = null;
              }
            }
            if (partial.sourcePath !== undefined) {
              next.sourcePath = partial.sourcePath;
            }
            return next;
          }),
        })),
      setProjectLayerOn: (id, layerOn) => {
        set((s) => {
          const projects = s.projects.map((p) =>
            p.id === id ? { ...p, layerOn } : p,
          );
          // Turning off the focused layer: hop focus to another on-layer project
          // if one exists. Never force a layer back on.
          if (
            !layerOn &&
            s.activeProjectId === id
          ) {
            const next = projects.find(
              (p) => p.id !== id && p.layerOn === true,
            );
            if (next) {
              return {
                projects,
                activeProjectId: next.id,
                settings: liveSettings(projects, next.id, s.settings),
                selectedTaskId: null,
                selectedTaskIds: [],
                selectedNoteId: null,
              };
            }
          }
          return { projects };
        });
      },
      createLayerFolder: (name, projectIds) => {
        const ids = (projectIds ?? []).filter(Boolean);
        if (ids.length < 2) return "";
        const id = uid("lf_");
        set((s) => {
          const folders = s.layerFolders ?? [];
          const order = nextRootOrder(s.projects, folders);
          const used = [
            ...folders.map((f) => layerFolderColor(f)),
            ...s.projects
              .filter((p) => !p.layerFolderId && !ids.includes(p.id))
              .map((p) => projectColor(p, folders)),
          ];
          const seed = s.projects.find((p) => p.id === ids[0]);
          const color = seed
            ? projectColor(seed, folders)
            : pickDistinctColor(used, id);
          const folder: LayerFolder = {
            id,
            name: name?.trim() || "Layer group",
            order,
            collapsed: false,
            color,
          };
          let projects = s.projects.map((p) => {
            const idx = ids.indexOf(p.id);
            if (idx < 0) return p;
            return {
              ...nestProjectUnderFolder(p, folder, folders),
              order: idx,
              layerOn: false,
            };
          });
          const nextFolders = [...folders, folder].filter(
            (f) =>
              f.id === id || projects.some((x) => x.layerFolderId === f.id),
          );
          // Focus may sit in the new group — hop to another on-layer (or any) outside it.
          if (
            s.activeProjectId &&
            ids.includes(s.activeProjectId)
          ) {
            const next =
              projects.find(
                (p) => !ids.includes(p.id) && p.layerOn === true,
              ) ?? projects.find((p) => !ids.includes(p.id));
            if (next) {
              return {
                layerFolders: nextFolders,
                projects,
                activeProjectId: next.id,
                settings: liveSettings(projects, next.id, s.settings),
                selectedTaskId: null,
                selectedTaskIds: [],
                selectedNoteId: null,
              };
            }
          }
          return {
            layerFolders: nextFolders,
            projects,
          };
        });
        return id;
      },
      renameLayerFolder: (id, name) =>
        set((s) => ({
          layerFolders: (s.layerFolders ?? []).map((f) =>
            f.id === id ? { ...f, name: name.trim() || f.name } : f,
          ),
        })),
      updateLayerFolder: (id, partial) =>
        set((s) => ({
          layerFolders: (s.layerFolders ?? []).map((f) => {
            if (f.id !== id) return f;
            const next = { ...f };
            if (typeof partial.name === "string") {
              next.name = partial.name.trim() || f.name;
            }
            if (partial.color !== undefined) {
              next.color = partial.color;
            }
            return next;
          }),
        })),
      deleteLayerFolder: (id) =>
        set((s) => {
          const folders = s.layerFolders ?? [];
          const remaining = folders.filter((f) => f.id !== id);
          const members = s.projects
            .filter((p) => p.layerFolderId === id)
            .slice()
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          let nextOrder = nextRootOrder(
            s.projects.filter((p) => p.layerFolderId !== id),
            remaining,
          );
          const orderMap = new Map<string, number>();
          for (const p of members) {
            orderMap.set(p.id, nextOrder++);
          }
          return {
            layerFolders: remaining,
            projects: s.projects.map((p) => {
              if (p.layerFolderId !== id) return p;
              const unnested = unnestProjectFromFolder(p, folders);
              return {
                ...unnested,
                order: orderMap.get(p.id) ?? p.order,
              };
            }),
          };
        }),
      ungroupProjects: (projectIds) => {
        const ids = new Set(projectIds.filter(Boolean));
        if (!ids.size) return;
        set((s) => {
          let folders = [...(s.layerFolders ?? [])];
          let projects = s.projects.map((p) => {
            if (!ids.has(p.id) || !p.layerFolderId) return p;
            return unnestProjectFromFolder(p, folders);
          });
          // Assign root order to freshly unnested projects
          let nextOrder = nextRootOrder(
            projects.filter((p) => !p.layerFolderId && !ids.has(p.id)),
            folders,
          );
          projects = projects.map((p) => {
            if (!ids.has(p.id) || p.layerFolderId) return p;
            return { ...p, order: nextOrder++ };
          });
          // Dissolve folders left with fewer than 2 members
          const counts = new Map<string, number>();
          for (const p of projects) {
            if (!p.layerFolderId) continue;
            counts.set(p.layerFolderId, (counts.get(p.layerFolderId) ?? 0) + 1);
          }
          const dissolve = new Set(
            folders.filter((f) => (counts.get(f.id) ?? 0) < 2).map((f) => f.id),
          );
          if (dissolve.size) {
            let rootOrder = nextRootOrder(
              projects.filter((p) => !p.layerFolderId),
              folders.filter((f) => !dissolve.has(f.id)),
            );
            projects = projects.map((p) => {
              if (!p.layerFolderId || !dissolve.has(p.layerFolderId)) return p;
              const unnested = unnestProjectFromFolder(p, folders);
              return { ...unnested, order: rootOrder++ };
            });
            folders = folders.filter((f) => !dissolve.has(f.id));
          } else {
            folders = folders.filter((f) => (counts.get(f.id) ?? 0) > 0);
          }
          return { projects, layerFolders: folders };
        });
      },
      setLayerFolderCollapsed: (id, collapsed) =>
        set((s) => ({
          layerFolders: (s.layerFolders ?? []).map((f) =>
            f.id === id ? { ...f, collapsed } : f,
          ),
        })),
      setLayerFolderOn: (id, layerOn) => {
        set((s) => {
          const projects = s.projects.map((p) =>
            p.layerFolderId === id ? { ...p, layerOn } : p,
          );
          // Turning a group off may hide the focused project — hop focus to
          // another layer that is still on. Do not force any member back on.
          if (
            !layerOn &&
            s.activeProjectId &&
            projects.some(
              (p) => p.id === s.activeProjectId && p.layerFolderId === id,
            )
          ) {
            const next = projects.find(
              (p) => p.id !== s.activeProjectId && p.layerOn === true,
            );
            if (next) {
              return {
                projects,
                activeProjectId: next.id,
                settings: liveSettings(projects, next.id, s.settings),
                selectedTaskId: null,
                selectedTaskIds: [],
                selectedNoteId: null,
              };
            }
          }
          return { projects };
        });
      },
      moveProjectInLayers: (projectId, target) => {
        set((s) => {
          let folders = [...(s.layerFolders ?? [])];
          let projects = s.projects.map((p) => ({ ...p }));
          const drag = projects.find((p) => p.id === projectId);
          if (!drag) return s;

          const prune = () => {
            folders = folders.filter((f) =>
              projects.some((p) => p.layerFolderId === f.id),
            );
          };

          if (target.groupWithProjectId) {
            const otherId = target.groupWithProjectId;
            const other = projects.find((p) => p.id === otherId);
            if (!other || other.id === drag.id) return s;
            if (other.layerFolderId) {
              const fid = other.layerFolderId;
              const folder = folders.find((f) => f.id === fid);
              if (!folder) return s;
              const maxOrder = Math.max(
                -1,
                ...projects
                  .filter((p) => p.layerFolderId === fid)
                  .map((p) => p.order ?? 0),
              );
              projects = projects.map((p) =>
                p.id === drag.id
                  ? {
                      ...nestProjectUnderFolder(p, folder, folders),
                      order: maxOrder + 1,
                    }
                  : p,
              );
              prune();
              return { projects, layerFolders: folders };
            }
            const fid = uid("lf_");
            const order = Math.min(drag.order ?? 0, other.order ?? 0);
            const used = [
              ...folders.map((f) => layerFolderColor(f)),
              ...projects
                .filter(
                  (p) =>
                    !p.layerFolderId && p.id !== drag.id && p.id !== other.id,
                )
                .map((p) => projectColor(p, folders)),
            ];
            const folder: LayerFolder = {
              id: fid,
              name: "Layer group",
              order,
              collapsed: false,
              color: pickDistinctColor(used, fid),
            };
            folders.push(folder);
            projects = projects.map((p) => {
              if (p.id === other.id) {
                return nestProjectUnderFolder(
                  { ...p, order: 0 },
                  folder,
                  folders,
                );
              }
              if (p.id === drag.id) {
                return nestProjectUnderFolder(
                  { ...p, order: 1 },
                  folder,
                  folders,
                );
              }
              return p;
            });
            prune();
            return { projects, layerFolders: folders };
          }

          const folderId = target.folderId;

          // Root: projects and folders share one interleaved order axis
          if (folderId == null) {
            type Root = {
              kind: "folder" | "project";
              id: string;
              order: number;
            };
            const roots: Root[] = [
              ...folders.map((f) => ({
                kind: "folder" as const,
                id: f.id,
                order: f.order,
              })),
              ...projects
                .filter((p) => !p.layerFolderId && p.id !== projectId)
                .map((p) => ({
                  kind: "project" as const,
                  id: p.id,
                  order: p.order ?? 0,
                })),
            ].sort((a, b) => a.order - b.order);

            let insertAt = roots.length;
            if (target.beforeId) {
              const i = roots.findIndex((r) => r.id === target.beforeId);
              insertAt = i < 0 ? roots.length : i;
            } else if (target.afterId) {
              const i = roots.findIndex((r) => r.id === target.afterId);
              insertAt = i < 0 ? roots.length : i + 1;
            }
            roots.splice(insertAt, 0, {
              kind: "project",
              id: projectId,
              order: 0,
            });
            const orderMap = new Map(roots.map((r, i) => [r.id, i]));
            projects = projects.map((p) => {
              if (p.id === projectId) {
                const unnested = p.layerFolderId
                  ? unnestProjectFromFolder(p, folders)
                  : { ...p, layerFolderId: null, colorOffset: null };
                return {
                  ...unnested,
                  order: orderMap.get(p.id) ?? 0,
                };
              }
              if (!p.layerFolderId && orderMap.has(p.id)) {
                return { ...p, order: orderMap.get(p.id)! };
              }
              return p;
            });
            folders = folders.map((f) => ({
              ...f,
              order: orderMap.get(f.id) ?? f.order,
            }));
            prune();
            return { projects, layerFolders: folders };
          }

          const folder = folders.find((f) => f.id === folderId);
          if (!folder) return s;
          const siblings = projects
            .filter(
              (p) =>
                (p.layerFolderId ?? null) === folderId && p.id !== projectId,
            )
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

          let insertAt = siblings.length;
          if (target.beforeId) {
            const i = siblings.findIndex((p) => p.id === target.beforeId);
            insertAt = i < 0 ? siblings.length : i;
          } else if (target.afterId) {
            const i = siblings.findIndex((p) => p.id === target.afterId);
            insertAt = i < 0 ? siblings.length : i + 1;
          }

          const orderedIds = siblings.map((p) => p.id);
          orderedIds.splice(insertAt, 0, projectId);
          const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
          projects = projects.map((p) => {
            if (p.id === projectId) {
              return {
                ...nestProjectUnderFolder(p, folder, folders),
                order: orderMap.get(p.id) ?? 0,
              };
            }
            if (orderMap.has(p.id)) {
              return { ...p, order: orderMap.get(p.id) ?? 0 };
            }
            return p;
          });
          prune();
          return { projects, layerFolders: folders };
        });
      },
      reorderLayerFolder: (folderId, beforeId, afterId) => {
        set((s) => {
          const folders = [...(s.layerFolders ?? [])];
          const folder = folders.find((f) => f.id === folderId);
          if (!folder) return s;
          const rootProjects = s.projects.filter((p) => !p.layerFolderId);
          type Root = { kind: "folder" | "project"; id: string; order: number };
          const roots: Root[] = [
            ...folders.map((f) => ({
              kind: "folder" as const,
              id: f.id,
              order: f.order,
            })),
            ...rootProjects.map((p) => ({
              kind: "project" as const,
              id: p.id,
              order: p.order ?? 0,
            })),
          ].sort((a, b) => a.order - b.order);
          const without = roots.filter(
            (r) => !(r.kind === "folder" && r.id === folderId),
          );
          let insertAt = without.length;
          const anchor = beforeId
            ? without.findIndex((r) => r.id === beforeId)
            : afterId
              ? without.findIndex((r) => r.id === afterId)
              : -1;
          if (beforeId && anchor >= 0) insertAt = anchor;
          else if (afterId && anchor >= 0) insertAt = anchor + 1;
          without.splice(insertAt, 0, {
            kind: "folder",
            id: folderId,
            order: 0,
          });
          const orderMap = new Map(without.map((r, i) => [r.id, i]));
          return {
            layerFolders: folders.map((f) => ({
              ...f,
              order: orderMap.get(f.id) ?? f.order,
            })),
            projects: s.projects.map((p) =>
              !p.layerFolderId && orderMap.has(p.id)
                ? { ...p, order: orderMap.get(p.id)! }
                : p,
            ),
          };
        });
      },
      deleteProject: (id) => {
        const dropped = get().projects.find((p) => p.id === id)?.sourcePath;
        set((s) => {
          const projects = s.projects.filter((p) => p.id !== id);
          const layerFolders = (s.layerFolders ?? []).filter((f) =>
            projects.some((p) => p.layerFolderId === f.id),
          );
          const remainingTaskIds = new Set(
            s.tasks.filter((t) => t.projectId !== id).map((t) => t.id),
          );
          const customChecklists = (s.customChecklists ?? []).filter(
            (c) => c.projectId !== id,
          );
          const linkedChecklistId = linkedChecklistStillValid(
            s.pomodoro.linkedChecklistId,
            remainingTaskIds,
            customChecklists,
          );
          const nextActive =
            s.activeProjectId === id
              ? (projects[0]?.id ?? null)
              : s.activeProjectId;
          return {
            projects,
            layerFolders,
            activeProjectId: nextActive,
            settings:
              s.activeProjectId === id
                ? liveSettings(projects, nextActive, s.settings)
                : s.settings,
            activeView:
              s.activeProjectId === id
                ? liveSettings(projects, nextActive, s.settings).defaultView
                : s.activeView,
            tags: s.tags.filter((t) => t.projectId !== id),
            groups: s.groups.filter((g) => g.projectId !== id),
            tasks: s.tasks.filter((t) => t.projectId !== id),
            deletedTasks: (s.deletedTasks ?? []).filter(
              (t) => t.projectId !== id,
            ),
            notes: s.notes.filter((n) => n.projectId !== id),
            customChecklists,
            selectedTaskId: null,
            selectedTaskIds: [],
            selectedNoteId: null,
            graphScopeGroupId: null,
            graphEgoTaskId: null,
            pomodoro: { ...s.pomodoro, linkedChecklistId },
          };
        });
        if (dropped) void unwatchOpenedFile(dropped);
      },
      setActiveProject: (id) =>
        set((s) => {
          const projects = stampProjectSettings(
            s.projects,
            s.activeProjectId,
            s.settings,
          ).map((p) => (p.id === id ? { ...p, layerOn: true } : p));
          const settings = liveSettings(projects, id, s.settings);
          return {
            activeProjectId: id,
            projects,
            settings,
            activeView: settings.defaultView,
            selectedTaskId: null,
            selectedTaskIds: [],
            selectedNoteId: null,
            graphScopeGroupId: null,
            graphEgoTaskId: null,
          };
        }),

      mergeOnLayers: (opts) => {
        const snap = get();
        const requested = (opts?.projectIds ?? [])
          .filter(Boolean)
          .filter((id, i, arr) => arr.indexOf(id) === i)
          .filter((id) => snap.projects.some((p) => p.id === id));
        const onIds =
          requested.length >= 2
            ? requested
            : [...onLayerProjectIds(snap.projects, snap.activeProjectId)];
        if (onIds.length < 2) return null;
        let focused = snap.activeProjectId;
        if (!focused || !onIds.includes(focused)) {
          focused = onIds[0] ?? null;
        }
        if (!focused) return null;

        const keepFocused = opts?.keepFocused === true;
        const deleteSources = opts?.deleteSources === true;
        let targetId = focused;
        if (!keepFocused) {
          const baseName =
            opts?.name?.trim() ||
            `${snap.projects.find((p) => p.id === focused)?.name ?? "Project"} stack`;
          targetId = get().createProject(baseName, "", {
            focus: true,
            layerOn: true,
          });
        }

        const sources = onIds.filter((id) => id !== targetId);
        const remap = (ids: string[] | undefined, map: Map<string, string>) =>
          [
            ...new Set(
              (ids ?? [])
                .map((i) => map.get(i))
                .filter((x): x is string => !!x),
            ),
          ];

        for (const srcId of sources) {
          const cur = get();
          const srcName =
            cur.projects.find((p) => p.id === srcId)?.name ?? "Layer";
          const srcGroups = cur.groups
            .filter((g) => g.projectId === srcId)
            .slice()
            .sort((a, b) => a.order - b.order);
          const gMap = new Map<string, string>();
          const tMap = new Map<string, string>();
          const tagMap = new Map<string, string>();
          const nMap = new Map<string, string>();
          for (const g of srcGroups) gMap.set(g.id, uid("g_"));
          for (const t of cur.tags.filter((t) => t.projectId === srcId)) {
            tagMap.set(t.id, uid("tag_"));
          }
          for (const t of cur.tasks.filter((t) => t.projectId === srcId)) {
            tMap.set(t.id, uid("t_"));
          }
          for (const n of cur.notes.filter((n) => n.projectId === srcId)) {
            nMap.set(n.id, uid("n_"));
          }

          const wrapRootId = uid("g_");
          const maxRootOrder = Math.max(
            -1,
            ...cur.groups
              .filter((g) => g.projectId === targetId && !g.parentId)
              .map((g) => g.order),
          );
          const wrapGroup: TaskGroup = {
            id: wrapRootId,
            projectId: targetId,
            name: srcName,
            parentId: null,
            color: pickDistinctColor(
              cur.groups
                .filter((g) => g.projectId === targetId && !g.parentId)
                .map((g) => g.color || colorFromId(g.id)),
              wrapRootId,
            ),
            colorOffset: null,
            dependsOnIds: [],
            order: maxRootOrder + 1,
            graphX: null,
            graphY: null,
          };
          const newGroups: TaskGroup[] = srcGroups.map((g) => ({
            ...g,
            id: gMap.get(g.id)!,
            projectId: targetId,
            parentId: g.parentId
              ? (gMap.get(g.parentId) ?? wrapRootId)
              : wrapRootId,
            dependsOnIds: remap(g.dependsOnIds, gMap),
          }));
          const newTags: Tag[] = cur.tags
            .filter((t) => t.projectId === srcId)
            .map((t) => ({
              ...t,
              id: tagMap.get(t.id)!,
              projectId: targetId,
            }));
          const newTasks: Task[] = cur.tasks
            .filter((t) => t.projectId === srcId)
            .map((t) => ({
              ...t,
              id: tMap.get(t.id)!,
              projectId: targetId,
              groupId: gMap.get(t.groupId) ?? wrapRootId,
              tagIds: remap(t.tagIds, tagMap),
              dependsOnIds: remap(t.dependsOnIds, tMap),
              utilizeIds: remap(t.utilizeIds ?? [], tMap),
              mayUtilizeIds: remap(t.mayUtilizeIds ?? [], tMap),
            }));
          const newNotes: Note[] = cur.notes
            .filter((n) => n.projectId === srcId)
            .map((n) => ({
              ...n,
              id: nMap.get(n.id)!,
              projectId: targetId,
              taskIds: remap(n.taskIds ?? [], tMap),
              groupIds: remap(n.groupIds ?? [], gMap),
              tagIds: remap(n.tagIds ?? [], tagMap),
            }));

          set((state) => ({
            groups: [...state.groups, wrapGroup, ...newGroups],
            tags: [...state.tags, ...newTags],
            tasks: [...state.tasks, ...newTasks],
            notes: [...state.notes, ...newNotes],
          }));
        }

        if (deleteSources) {
          for (const srcId of sources) get().deleteProject(srcId);
        } else {
          for (const srcId of sources) get().setProjectLayerOn(srcId, false);
        }
        get().setProjectLayerOn(targetId, true);
        get().setActiveProject(targetId);
        return targetId;
      },

      createStory: (name) => {
        const id = uid("st_");
        const story: Story = {
          id,
          name: name.trim() || "Untitled",
          createdAt: new Date().toISOString(),
        };
        set((s) => ({
          stories: [...(s.stories ?? []), story],
          activeStoryId: id,
          storiesView: s.storiesView === "settings" ? "settings" : "timeline",
        }));
        return id;
      },
      renameStory: (id, name) =>
        set((s) => ({
          stories: (s.stories ?? []).map((st) =>
            st.id === id ? { ...st, name: name.trim() || st.name } : st,
          ),
        })),
      deleteStory: (id) =>
        set((s) => {
          const stories = (s.stories ?? []).filter((st) => st.id !== id);
          return {
            stories,
            activeStoryId:
              s.activeStoryId === id ? (stories[0]?.id ?? null) : s.activeStoryId,
            storyEvents: (s.storyEvents ?? []).filter((e) => e.storyId !== id),
            storyIndexEntries: (s.storyIndexEntries ?? []).filter(
              (e) => e.storyId !== id,
            ),
            selectedIndexId: null,
            selectedEventId: null,
            editTimelineOpen: false,
          };
        }),
      setActiveStory: (id) => set({ activeStoryId: id }),

      setView: (view) =>
        set((s) => {
          const next = DEFAULT_NAV_ORDER.includes(view) ? view : "list";
          return {
            activeView: next,
            calendarDetailOpen:
              next === "calendar" || next === "deps" ? s.calendarDetailOpen : false,
            calendarOpenDay: next === "calendar" ? s.calendarOpenDay : null,
          };
        }),
      setStoriesView: (view) => set({ storiesView: view }),
      selectTask: (id) =>
        set({
          selectedTaskId: id,
          selectedTaskIds: id ? [id] : [],
          selectedNoteId: null,
          calendarDetailOpen: false,
        }),
      selectTasks: (ids) =>
        set({
          selectedTaskIds: ids,
          selectedTaskId: ids.length === 1 ? ids[0] : ids[0] ?? null,
        }),
      toggleTaskSelection: (id) =>
        set((s) => {
          const has = s.selectedTaskIds.includes(id);
          const selectedTaskIds = has
            ? s.selectedTaskIds.filter((x) => x !== id)
            : [...s.selectedTaskIds, id];
          return {
            selectedTaskIds,
            selectedTaskId: selectedTaskIds[0] ?? null,
          };
        }),
      clearTaskSelection: () =>
        set({ selectedTaskId: null, selectedTaskIds: [], calendarDetailOpen: false }),
      openCalendarDetail: (id) =>
        set({
          selectedTaskId: id,
          selectedTaskIds: [id],
          selectedNoteId: null,
          calendarDetailOpen: true,
        }),
      closeCalendarDetail: () => set({ calendarDetailOpen: false }),
      setCalendarOpenDay: (day) => set({ calendarOpenDay: day }),
      openEditOutline: () => set({ editOutlineOpen: true }),
      closeEditOutline: () =>
        set({ editOutlineOpen: false, outlineNudgeGroups: false }),
      setEditOutlineOpen: (open) =>
        set({
          editOutlineOpen: open,
          ...(open ? {} : { outlineNudgeGroups: false }),
        }),
      requestGroupNudge: () =>
        set({ outlineNudgeGroups: true, editOutlineOpen: true }),
      clearOutlineNudge: () => set({ outlineNudgeGroups: false }),

      updateSettings: (partial) =>
        set((s) => ({
          settings: {
            ...s.settings,
            ...partial,
            privacyNoticeDismissed:
              partial.privacyNoticeDismissed ?? s.settings.privacyNoticeDismissed,
          },
        })),
      toggleCollapsedGroup: (id) =>
        set((s) => {
          const cur = s.settings.collapsedGroupIds ?? [];
          const next = cur.includes(id)
            ? cur.filter((x) => x !== id)
            : [...cur, id];
          return {
            settings: { ...s.settings, collapsedGroupIds: next },
          };
        }),
      toggleCollapsedProject: (id) =>
        set((s) => {
          const cur = s.settings.collapsedProjectIds ?? [];
          const next = cur.includes(id)
            ? cur.filter((x) => x !== id)
            : [...cur, id];
          return {
            settings: { ...s.settings, collapsedProjectIds: next },
          };
        }),
      setTheme: (theme) =>
        set((s) => ({
          settings: {
            ...s.settings,
            ...persistAppAppearance({ ...s.settings, theme }),
          },
        })),
      setAccent: (accent) =>
        set((s) => ({
          settings: {
            ...s.settings,
            ...persistAppAppearance({ ...s.settings, accent }),
          },
        })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      selectNote: (id) => set({ selectedNoteId: id }),

      createTag: (projectId, name, color) => {
        const id = uid("tag_");
        set((s) => {
          const used = s.tags.filter((t) => t.projectId === projectId).map((t) => t.color);
          const tag: Tag = {
            id,
            projectId,
            name: name.trim().toLowerCase(),
            color: color || pickDistinctColor(used, id),
          };
          return { tags: [...s.tags, tag] };
        });
        return id;
      },
      updateTag: (id, partial) =>
        set((s) => ({
          tags: s.tags.map((t) => (t.id === id ? { ...t, ...partial, id: t.id } : t)),
        })),
      deleteTag: (id) =>
        set((s) => ({
          tags: s.tags.filter((t) => t.id !== id),
          tasks: s.tasks.map((t) =>
            t.tagIds.includes(id)
              ? { ...t, tagIds: t.tagIds.filter((x) => x !== id) }
              : t,
          ),
          notes: s.notes.map((n) =>
            (n.tagIds ?? []).includes(id)
              ? { ...n, tagIds: (n.tagIds ?? []).filter((x) => x !== id) }
              : n,
          ),
        })),
      reorderTags: (projectId, ids) =>
        set((s) => {
          const rank = new Map(ids.map((id, i) => [id, i]));
          const rest = s.tags.filter((t) => t.projectId !== projectId);
          const mine = s.tags
            .filter((t) => t.projectId === projectId)
            .slice()
            .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
          return { tags: [...rest, ...mine] };
        }),

      createGroup: (projectId, name, parentId = null) => {
        const check = canAddSubgroup(get().groups, projectId, parentId);
        if (!check.ok) return null;
        if (get().groups.filter((g) => g.projectId === projectId).length >= MAX_GROUPS_PER_PROJECT) {
          return null;
        }
        const id = uid("g_");
        set((s) => {
          const siblings = s.groups.filter(
            (g) => g.projectId === projectId && (g.parentId ?? null) === parentId,
          );
          const parent = parentId
            ? s.groups.find((g) => g.id === parentId)
            : null;
          const parentHex = parent ? groupColor(parent.id, s.groups) : null;
          const color = parentHex
            ? null
            : pickDistinctColor(
                s.groups
                  .filter((g) => g.projectId === projectId && !g.parentId)
                  .map((g) => g.color || colorFromId(g.id)),
                id,
              );
          const colorOffset =
            parentHex
              ? hslOffsetBetween(
                  parentHex,
                  pickChildGroupColor(
                    parentHex,
                    siblings.map((g) => groupColor(g.id, s.groups)),
                  ),
                )
              : null;
          const group: TaskGroup = {
            id,
            projectId,
            name: name.trim() || "Untitled",
            parentId,
            color,
            colorOffset,
            dependsOnIds: [],
            order: siblings.length,
            graphX: null,
            graphY: null,
            body: "",
          };
          return { groups: [...s.groups, group] };
        });
        return id;
      },
      updateGroup: (id, partial) =>
        set((s) => ({
          groups: s.groups.map((g) => {
            if (g.id !== id) return g;
            const next = { ...g, ...partial, id: g.id, projectId: g.projectId };
            if (g.parentId) {
              next.color = null;
              next.colorOffset = g.colorOffset ?? next.colorOffset ?? null;
            } else {
              next.colorOffset = null;
            }
            return next;
          }),
        })),
      deleteGroup: (id) =>
        set((s) => {
          const drop = new Set<string>([id]);
          let grew = true;
          while (grew) {
            grew = false;
            for (const g of s.groups) {
              if (g.parentId && drop.has(g.parentId) && !drop.has(g.id)) {
                drop.add(g.id);
                grew = true;
              }
            }
          }
          const leftover = s.groups.filter((g) => !drop.has(g.id));
          const tasksGone = s.tasks.filter((t) => drop.has(t.groupId));
          const goneTaskIds = new Set(tasksGone.map((t) => t.id));
          const now = new Date().toISOString();
          return {
            groups: leftover,
            tasks: s.tasks.filter((t) => !drop.has(t.groupId)),
            notes: s.notes.map((n) => ({
              ...n,
              groupIds: (n.groupIds ?? []).filter((gid) => !drop.has(gid)),
              taskIds: (n.taskIds ?? []).filter((tid) => !goneTaskIds.has(tid)),
            })),
            deletedTasks: [
              ...(s.deletedTasks ?? []),
              ...tasksGone.map((t) => ({ ...t, deletedAt: now })),
            ],
          };
        }),
      moveGroup: (id, parentId, order) => {
        const s = get();
        const check = canMoveGroup(s.groups, id, parentId);
        if (!check.ok) return false;
        const current = s.groups.find((g) => g.id === id);
        if (!current) return false;
        const resolved = groupColor(id, s.groups);
        set({
          groups: s.groups.map((g) => {
            if (g.id !== id) return g;
            if (parentId) {
              const parentHex = groupColor(parentId, s.groups);
              const siblings = s.groups.filter(
                (x) =>
                  x.id !== id &&
                  x.projectId === g.projectId &&
                  (x.parentId ?? null) === parentId,
              );
              const shaded = pickChildGroupColor(
                parentHex,
                siblings.map((x) => groupColor(x.id, s.groups)),
              );
              return {
                ...g,
                parentId,
                color: null,
                colorOffset: hslOffsetBetween(parentHex, shaded),
                order: typeof order === "number" ? order : g.order,
              };
            }
            return {
              ...g,
              parentId: null,
              color: resolved,
              colorOffset: null,
              order: typeof order === "number" ? order : g.order,
            };
          }),
        });
        return true;
      },
      setGroupGraphPos: (id, x, y) =>
        set((s) => ({
          groups: s.groups.map((g) => (g.id === id ? { ...g, graphX: x, graphY: y } : g)),
        })),

      createTask: (projectId, partial, opts) => {
        const groups = get().groups.filter((g) => g.projectId === projectId);
        const groupId = partial.groupId && groups.some((g) => g.id === partial.groupId)
          ? partial.groupId
          : groups[0]?.id;
        if (!groupId) return null;
        const siblings = get().tasks.filter(
          (t) => t.projectId === projectId && t.groupId === groupId,
        );
        const task: Task = {
          ...emptyTask(projectId, groupId, partial.name, siblings.length),
          ...partial,
          projectId,
          groupId,
          dependsOnIds: reduceDependsOn(partial.dependsOnIds ?? [], get().tasks),
        };
        set((s) => ({
          tasks: [...s.tasks, task],
          ...(opts?.select === false
            ? {}
            : { selectedTaskId: task.id, selectedTaskIds: [task.id] }),
        }));
        return task.id;
      },
      updateTask: (id, partial) =>
        set((s) => ({
          tasks: reduceAllTaskDependencies(
            s.tasks.map((t) => {
              if (t.id !== id) return t;
              let projectId = t.projectId;
              if (typeof partial.projectId === "string") {
                projectId = partial.projectId;
              } else if (partial.groupId) {
                const g = s.groups.find((x) => x.id === partial.groupId);
                if (g) projectId = g.projectId;
              }
              const next = { ...t, ...partial, id: t.id, projectId };
              if (partial.dependsOnIds) {
                next.dependsOnIds = reduceDependsOn(
                  partial.dependsOnIds,
                  s.tasks,
                  t.id,
                );
              }
              return next;
            }),
          ),
        })),
      updateTasks: (ids, partial) =>
        set((s) => {
          const setIds = new Set(ids);
          let projectIdFromGroup: string | undefined;
          if (partial.groupId && !partial.projectId) {
            projectIdFromGroup = s.groups.find(
              (x) => x.id === partial.groupId,
            )?.projectId;
          }
          return {
            tasks: reduceAllTaskDependencies(
              s.tasks.map((t) => {
                if (!setIds.has(t.id)) return t;
                const next = { ...t, ...partial };
                if (partial.projectId) next.projectId = partial.projectId;
                else if (projectIdFromGroup) next.projectId = projectIdFromGroup;
                return next;
              }),
            ),
          };
        }),
      deleteTask: (id) =>
        set((s) => {
          const task = s.tasks.find((t) => t.id === id);
          if (!task) return s;
          const now = new Date().toISOString();
          const remaining = s.tasks
            .filter((t) => t.id !== id)
            .map((t) =>
              t.dependsOnIds.includes(id) ||
              (t.utilizeIds ?? []).includes(id) ||
              (t.mayUtilizeIds ?? []).includes(id)
                ? {
                    ...t,
                    dependsOnIds: t.dependsOnIds.filter((x) => x !== id),
                    utilizeIds: (t.utilizeIds ?? []).filter((x) => x !== id),
                    mayUtilizeIds: (t.mayUtilizeIds ?? []).filter(
                      (x) => x !== id,
                    ),
                  }
                : t,
            );
          const remainingIds = new Set(remaining.map((t) => t.id));
          const customChecklists = pruneCustomChecklists(
            s.customChecklists ?? [],
            new Set([id]),
          );
          return {
            tasks: remaining,
            customChecklists,
            notes: s.notes.map((n) =>
              (n.taskIds ?? []).includes(id)
                ? { ...n, taskIds: n.taskIds.filter((x) => x !== id) }
                : n,
            ),
            deletedTasks: [...(s.deletedTasks ?? []), { ...task, deletedAt: now }],
            selectedTaskId: s.selectedTaskId === id ? null : s.selectedTaskId,
            selectedTaskIds: s.selectedTaskIds.filter((x) => x !== id),
            pomodoro: {
              ...s.pomodoro,
              linkedChecklistId: linkedChecklistStillValid(
                s.pomodoro.linkedChecklistId,
                remainingIds,
                customChecklists,
              ),
            },
          };
        }),
      deleteTasks: (ids) => {
        for (const id of ids) get().deleteTask(id);
      },
      reorderTasks: (ids) =>
        set((s) => {
          const rank = new Map(ids.map((id, i) => [id, i]));
          return {
            tasks: s.tasks.map((t) =>
              rank.has(t.id) ? { ...t, order: rank.get(t.id)! } : t,
            ),
          };
        }),
      setTaskStatus: (id, status) => {
        const s = get();
        const task = s.tasks.find((t) => t.id === id);
        if (!task) return;
        if (status === "completed" && !canCompleteTask(task, s.tasks)) return;
        if (status === "active" && task.status === "completed") {
          const deps = inProgressDependents(id, s.tasks);
          if (deps.length) {
            set({
              uncompleteWarning: {
                taskId: id,
                taskName: task.name,
                dependents: deps.map((d) => ({
                  id: d.id,
                  name: d.name,
                  column: d.kanbanColumn,
                })),
                next: { kind: "status", status: "active" },
              },
            });
            return;
          }
        }
        set({
          tasks: s.tasks.map((t) =>
            t.id === id ? withTaskStatus(t, status) : t,
          ),
        });
      },
      setTasksStatus: (ids, status) => {
        const unique = [...new Set(ids.filter(Boolean))];
        if (unique.length === 0) return;
        if (unique.length === 1) {
          get().setTaskStatus(unique[0], status);
          return;
        }
        const s = get();
        const want = new Set(unique);
        let tasks = s.tasks;

        if (status === "completed") {
          const pending = new Set(
            unique.filter((id) => {
              const t = tasks.find((x) => x.id === id);
              return !!t && t.status !== "completed";
            }),
          );
          let progressed = true;
          while (progressed && pending.size) {
            progressed = false;
            for (const id of [...pending]) {
              const task = tasks.find((t) => t.id === id);
              if (!task) {
                pending.delete(id);
                continue;
              }
              if (!canCompleteTask(task, tasks)) continue;
              tasks = tasks.map((t) =>
                t.id === id ? withTaskStatus(t, "completed") : t,
              );
              pending.delete(id);
              progressed = true;
            }
          }
          set({ tasks });
          return;
        }

        const warnFor = unique.find((id) => {
          const task = tasks.find((t) => t.id === id);
          if (!task || task.status !== "completed") return false;
          return inProgressDependents(id, tasks).some((d) => !want.has(d.id));
        });
        if (warnFor) {
          const task = tasks.find((t) => t.id === warnFor)!;
          const deps = inProgressDependents(warnFor, tasks).filter(
            (d) => !want.has(d.id),
          );
          set({
            uncompleteWarning: {
              taskId: warnFor,
              taskName: task.name,
              dependents: deps.map((d) => ({
                id: d.id,
                name: d.name,
                column: d.kanbanColumn,
              })),
              next: { kind: "status", status: "active" },
            },
          });
          return;
        }

        set({
          tasks: tasks.map((t) =>
            want.has(t.id) ? withTaskStatus(t, "active") : t,
          ),
        });
      },
      moveTaskKanban: (id, column) => {
        const s = get();
        const task = s.tasks.find((t) => t.id === id);
        if (!task) return;
        if (task.status === "completed" && column !== "done") {
          const deps = inProgressDependents(id, s.tasks);
          if (deps.length) {
            set({
              uncompleteWarning: {
                taskId: id,
                taskName: task.name,
                dependents: deps.map((d) => ({
                  id: d.id,
                  name: d.name,
                  column: d.kanbanColumn,
                })),
                next: { kind: "kanban", column },
              },
            });
            return;
          }
        }
        if (column === "done" && !canCompleteTask(task, s.tasks)) return;
        set({
          tasks: s.tasks.map((t) =>
            t.id === id
              ? {
                  ...t,
                  kanbanColumn: column,
                  status: column === "done" ? "completed" : "active",
                  completedAt:
                    column === "done" ? new Date().toISOString() : null,
                }
              : t,
          ),
        });
      },
      setTaskGraphPos: (id, x, y) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, graphX: x, graphY: y } : t)),
        })),
      attachCompletionImage: (id, dataUrl) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === id
              ? { ...t, completionImage: dataUrl ? safeImageSrc(dataUrl) : null }
              : t,
          ),
        })),

      createNote: (projectId, title = "Untitled") => {
        const id = uid("n_");
        const now = new Date().toISOString();
        set((s) => ({
          notes: [
            ...s.notes,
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
        }));
        return id;
      },
      updateNote: (id, partial) =>
        set((s) => ({
          notes: s.notes.map((n) =>
            n.id === id
              ? { ...n, ...partial, id: n.id, updatedAt: new Date().toISOString() }
              : n,
          ),
        })),
      deleteNote: (id) =>
        set((s) => ({
          notes: s.notes.filter((n) => n.id !== id),
          selectedNoteId: s.selectedNoteId === id ? null : s.selectedNoteId,
        })),

      createCustomChecklist: (projectId, name, taskIds) => {
        const trimmed = name.trim();
        const uniq = [...new Set(taskIds.filter(Boolean))];
        if (!trimmed || uniq.length === 0) return "";
        const all = get().tasks;
        const valid = uniq.every(
          (id) => all.find((t) => t.id === id)?.projectId === projectId,
        );
        if (!valid) return "";
        const id = uid("cl_");
        const now = new Date().toISOString();
        set((s) => ({
          customChecklists: [
            ...(s.customChecklists ?? []),
            {
              id,
              projectId,
              name: trimmed,
              taskIds: uniq,
              createdAt: now,
              updatedAt: now,
            },
          ],
        }));
        return id;
      },
      deleteCustomChecklist: (id) =>
        set((s) => ({
          customChecklists: (s.customChecklists ?? []).filter((c) => c.id !== id),
          pomodoro: {
            ...s.pomodoro,
            linkedChecklistId:
              s.pomodoro.linkedChecklistId === `custom:${id}`
                ? null
                : s.pomodoro.linkedChecklistId,
          },
        })),

      permanentlyDeleteTask: (id) =>
        set((s) => ({
          deletedTasks: (s.deletedTasks ?? []).filter((t) => t.id !== id),
        })),
      permanentlyDeleteAll: (projectId) =>
        set((s) => ({
          deletedTasks: (s.deletedTasks ?? []).filter((t) => t.projectId !== projectId),
        })),
      recoverTask: (id) =>
        set((s) => {
          const found = (s.deletedTasks ?? []).find((t) => t.id === id);
          if (!found) return s;
          const { deletedAt: _d, ...rest } = found;
          return {
            tasks: [...s.tasks, rest],
            deletedTasks: (s.deletedTasks ?? []).filter((t) => t.id !== id),
          };
        }),
      recoverAllDeleted: (projectId) =>
        set((s) => {
          const mine = (s.deletedTasks ?? []).filter((t) => t.projectId === projectId);
          return {
            tasks: [
              ...s.tasks,
              ...mine.map(({ deletedAt: _d, ...rest }) => rest),
            ],
            deletedTasks: (s.deletedTasks ?? []).filter((t) => t.projectId !== projectId),
          };
        }),

      confirmUncompleteWarning: () =>
        set((s) => {
          if (!s.uncompleteWarning) return s;
          return {
            tasks: applyUncomplete(s.tasks, s.uncompleteWarning),
            uncompleteWarning: null,
          };
        }),
      cancelUncompleteWarning: () => set({ uncompleteWarning: null }),

      updatePomodoroSettings: (partial) =>
        set((s) => {
          const next = { ...s.settings.pomodoro, ...partial };
          const pomodoro = {
            ...s.pomodoro,
            remainingSec: s.pomodoro.running
              ? s.pomodoro.remainingSec
              : phaseDurationSec(s.pomodoro.phase, next),
          };
          const settings = { ...s.settings, pomodoro: next };
          return {
            settings,
            pomodoro,
          };
        }),
      pomodoroStart: () =>
        set((s) => {
          const remaining = Math.max(0, s.pomodoro.remainingSec);
          if (remaining <= 0) return s;
          return {
            pomodoro: {
              ...s.pomodoro,
              running: true,
              endsAt: Date.now() + remaining * 1000,
            },
          };
        }),
      pomodoroPause: () =>
        set((s) => {
          if (!s.pomodoro.running) return s;
          const left = s.pomodoro.endsAt
            ? Math.max(0, Math.ceil((s.pomodoro.endsAt - Date.now()) / 1000))
            : s.pomodoro.remainingSec;
          return {
            pomodoro: { ...s.pomodoro, running: false, endsAt: null, remainingSec: left },
          };
        }),
      pomodoroReset: () =>
        set((s) => ({
          pomodoro: {
            ...s.pomodoro,
            running: false,
            endsAt: null,
            remainingSec: phaseDurationSec(s.pomodoro.phase, s.settings.pomodoro),
          },
        })),
      pomodoroSkip: () =>
        set((s) => {
          const elapsed =
            s.pomodoro.phase === "work"
              ? Math.max(
                  0,
                  phaseDurationSec("work", s.settings.pomodoro) - s.pomodoro.remainingSec,
                )
              : 0;
          return {
            pomodoro: advancePomodoro(s.pomodoro, s.settings.pomodoro, true),
            tasks: creditFocusToChecklist(
              s.tasks,
              s.pomodoro.linkedChecklistId,
              elapsed,
              s.customChecklists ?? [],
            ),
          };
        }),
      pomodoroSetPhase: (phase) =>
        set((s) => ({
          pomodoro: {
            ...s.pomodoro,
            phase,
            running: false,
            endsAt: null,
            remainingSec: phaseDurationSec(phase, s.settings.pomodoro),
          },
        })),
      pomodoroTick: () => {
        const current = get();
        if (!current.pomodoro.running) return;
        const preview = current.pomodoro.endsAt
          ? Math.max(0, Math.ceil((current.pomodoro.endsAt - Date.now()) / 1000))
          : Math.max(0, current.pomodoro.remainingSec - 1);
        if (preview > 0 && preview === current.pomodoro.remainingSec) return;
        set((s) => {
          if (!s.pomodoro.running) return s;
          const left = s.pomodoro.endsAt
            ? Math.max(0, Math.ceil((s.pomodoro.endsAt - Date.now()) / 1000))
            : Math.max(0, s.pomodoro.remainingSec - 1);
          if (left > 0) {
            if (left === s.pomodoro.remainingSec) return s;
            return { pomodoro: { ...s.pomodoro, remainingSec: left } };
          }
          const credit =
            s.pomodoro.phase === "work"
              ? phaseDurationSec("work", s.settings.pomodoro)
              : 0;
          return {
            pomodoro: advancePomodoro(s.pomodoro, s.settings.pomodoro, false),
            tasks: creditFocusToChecklist(
              s.tasks,
              s.pomodoro.linkedChecklistId,
              credit,
              s.customChecklists ?? [],
            ),
          };
        });
      },
      pomodoroLinkChecklist: (goalTaskId) =>
        set((s) => ({ pomodoro: { ...s.pomodoro, linkedChecklistId: goalTaskId } })),

      selectIndexEntry: (id) => set({ selectedIndexId: id }),
      selectStoryEvent: (id) => set({ selectedEventId: id }),
      openStoryEvent: (id) =>
        set({
          selectedEventId: id,
          storiesView: "timeline",
        }),
      openEditTimeline: () => set({ editTimelineOpen: true }),
      closeEditTimeline: () => set({ editTimelineOpen: false }),
      setEditTimelineOpen: (open) => set({ editTimelineOpen: open }),

      createStoryEvent: (storyId, name) => {
        const id = uid("sev_");
        const now = new Date().toISOString();
        set((s) => {
          const list = (s.storyEvents ?? []).filter((e) => e.storyId === storyId);
          const event: StoryEvent = {
            id,
            storyId,
            name: name.trim() || "Untitled",
            description: "",
            era: "",
            year: null,
            month: null,
            day: null,
            order: list.length,
            indexIds: [],
            createdAt: now,
          };
          const entries = (s.storyIndexEntries ?? []).filter((e) => e.storyId === storyId);
          event.indexIds = mentionedIndexIds(eventLinkText(event), entries);
          return { storyEvents: [...(s.storyEvents ?? []), event] };
        });
        return id;
      },
      updateStoryEvent: (id, partial) =>
        set((s) => ({
          storyEvents: (s.storyEvents ?? []).map((e) => {
            if (e.id !== id) return e;
            const next = { ...e, ...partial, id: e.id, storyId: e.storyId };
            const textChanged =
              partial.name !== undefined ||
              partial.description !== undefined ||
              partial.era !== undefined ||
              partial.year !== undefined ||
              partial.month !== undefined ||
              partial.day !== undefined;
            if (textChanged) {
              const entries = (s.storyIndexEntries ?? []).filter(
                (x) => x.storyId === next.storyId,
              );
              next.indexIds = mergeIndexIds(
                next.indexIds ?? [],
                mentionedIndexIds(eventLinkText(next), entries),
              );
            }
            return next;
          }),
        })),
      deleteStoryEvent: (id) =>
        set((s) => ({
          storyEvents: (s.storyEvents ?? []).filter((e) => e.id !== id),
          selectedEventId: s.selectedEventId === id ? null : s.selectedEventId,
        })),
      reorderStoryEvents: (storyId, ids) =>
        set((s) => {
          const rank = new Map(ids.map((id, i) => [id, i]));
          return {
            storyEvents: (s.storyEvents ?? []).map((e) =>
              e.storyId === storyId && rank.has(e.id)
                ? { ...e, order: rank.get(e.id)! }
                : e,
            ),
          };
        }),
      createIndexEntry: (storyId, name, kind) => {
        const id = uid("six_");
        const now = new Date().toISOString();
        set((s) => {
          const list = (s.storyIndexEntries ?? []).filter((e) => e.storyId === storyId);
          const entry: StoryIndexEntry = {
            id,
            storyId,
            name: name.trim() || "Untitled",
            kind,
            description: "",
            order: list.length,
            createdAt: now,
            updatedAt: now,
          };
          const catalog = [...list, entry];
          return {
            storyIndexEntries: [...(s.storyIndexEntries ?? []), entry],
            storyEvents: (s.storyEvents ?? []).map((ev) => {
              if (ev.storyId !== storyId) return ev;
              const nextIds = mergeIndexIds(
                ev.indexIds,
                mentionedIndexIds(eventLinkText(ev), catalog),
              );
              return nextIds === ev.indexIds ? ev : { ...ev, indexIds: nextIds };
            }),
          };
        });
        return id;
      },
      updateIndexEntry: (id, partial) =>
        set((s) => {
          const storyIndexEntries = (s.storyIndexEntries ?? []).map((e) =>
            e.id === id
              ? {
                  ...e,
                  ...partial,
                  id: e.id,
                  storyId: e.storyId,
                  updatedAt: new Date().toISOString(),
                }
              : e,
          );
          const changed = storyIndexEntries.find((e) => e.id === id);
          if (!changed) return { storyIndexEntries };
          const catalog = storyIndexEntries.filter((e) => e.storyId === changed.storyId);
          return {
            storyIndexEntries,
            storyEvents: (s.storyEvents ?? []).map((ev) => {
              if (ev.storyId !== changed.storyId) return ev;
              const nextIds = mergeIndexIds(
                ev.indexIds,
                mentionedIndexIds(eventLinkText(ev), catalog),
              );
              return nextIds === ev.indexIds ? ev : { ...ev, indexIds: nextIds };
            }),
          };
        }),
      deleteIndexEntry: (id) =>
        set((s) => ({
          storyIndexEntries: (s.storyIndexEntries ?? []).filter((e) => e.id !== id),
          storyEvents: (s.storyEvents ?? []).map((ev) =>
            ev.indexIds.includes(id)
              ? { ...ev, indexIds: ev.indexIds.filter((x) => x !== id) }
              : ev,
          ),
          selectedIndexId: s.selectedIndexId === id ? null : s.selectedIndexId,
        })),
      reorderIndexEntries: (storyId, ids) =>
        set((s) => {
          const rank = new Map(ids.map((id, i) => [id, i]));
          return {
            storyIndexEntries: (s.storyIndexEntries ?? []).map((e) =>
              e.storyId === storyId && rank.has(e.id)
                ? { ...e, order: rank.get(e.id)! }
                : e,
            ),
          };
        }),

      exportData: () => {
        const s = get();
        return {
          version: DATA_VERSION,
          projects: s.projects,
          layerFolders: s.layerFolders ?? [],
          tags: s.tags,
          groups: s.groups,
          tasks: s.tasks,
          deletedTasks: s.deletedTasks ?? [],
          customChecklists: s.customChecklists ?? [],
          notes: s.notes,
          stories: s.stories ?? [],
          storyEvents: s.storyEvents ?? [],
          storyIndexEntries: s.storyIndexEntries ?? [],
          settings: s.settings,
          activeProjectId: s.activeProjectId,
          activeStoryId: s.activeStoryId ?? null,
          activeView: s.activeView,
          storiesView: s.storiesView ?? "timeline",
          selectedTaskId: null,
          selectedNoteId: null,
          selectedIndexId: null,
          sidebarOpen: s.sidebarOpen,
          pomodoro: { ...s.pomodoro, running: false, endsAt: null },
        };
      },
      importData: (data) => {
        const { groups, tasks } = migrateTasksAndGroups(
          data.projects ?? [],
          data.groups ?? [],
          (data.tasks ?? []) as LegacyTask[],
        );
        const fallback = normalizeAppSettings(data.settings, DEFAULT_SETTINGS);
        const migrated = migrateLayerFolders(
          data.layerFolders,
          migrateProjectsSettings(data.projects ?? [], fallback),
        );
        set({
          ...data,
          version: DATA_VERSION,
          projects: migrated.projects,
          layerFolders: migrated.layerFolders,
          groups,
          tasks: reduceAllTaskDependencies(tasks),
          customChecklists: data.customChecklists ?? [],
          stories: data.stories ?? [],
          storyEvents: migrateStoryEvents(data.storyEvents),
          storyIndexEntries: data.storyIndexEntries ?? [],
          settings: liveSettings(
            migrated.projects,
            data.activeProjectId,
            fallback,
          ),
        });
      },
      importSave: (raw, opts) => {
        const clean = stripDangerousKeys(raw);
        if (!isRecognizedSave(clean)) {
          throw new Error("Not a valid markdown outline or story file");
        }
        if (isStoryExport(clean)) {
          const { storyId } = get().importStoryFile(clean, {
            intoStoryId: opts?.intoStoryId,
          });
          return { kind: "story", projectId: get().activeProjectId, storyId };
        }
        if (isOutlineExport(clean)) {
          const name = (clean.projectName ?? "").trim() || "Imported";
          const alone = get().projects.length === 0;
          const projectId = get().createProject(name, (clean.preamble ?? "").trim(), {
            focus: alone,
            layerOn: alone,
          });
          get().updateProject(projectId, {
            markdownExportedAt: clean.exportedAt || null,
            markdownVersion: clean.versionNote || null,
          });
          const analysis = get().analyzeOutlineImport(projectId, clean);
          get().applyOutlineImportBase(analysis);
          return { kind: "outline", projectId };
        }
        throw new Error("Not a valid markdown outline or story file");
      },
      importFullSaveAsNew: (raw, prefer) => {
        const { groups: srcGroups, tasks: srcTasks } = migrateTasksAndGroups(
          raw.projects ?? [],
          raw.groups ?? [],
          (raw.tasks ?? []) as LegacyTask[],
        );
        const pMap = new Map<string, string>();
        const gMap = new Map<string, string>();
        const tagMap = new Map<string, string>();
        const tMap = new Map<string, string>();
        const nMap = new Map<string, string>();
        const stMap = new Map<string, string>();
        const ixMap = new Map<string, string>();
        const clMap = new Map<string, string>();

        const take = (map: Map<string, string>, id: string, prefix: string) => {
          const hit = map.get(id);
          if (hit) return hit;
          const next = uid(prefix);
          map.set(id, next);
          return next;
        };

        for (const p of raw.projects ?? []) take(pMap, p.id, "p_");
        for (const g of srcGroups) take(gMap, g.id, "g_");
        for (const t of raw.tags ?? []) take(tagMap, t.id, "tag_");
        for (const t of srcTasks) take(tMap, t.id, "t_");
        for (const n of raw.notes ?? []) take(nMap, n.id, "n_");
        for (const st of raw.stories ?? []) take(stMap, st.id, "st_");
        for (const e of raw.storyIndexEntries ?? []) take(ixMap, e.id, "six_");
        for (const cl of raw.customChecklists ?? []) take(clMap, cl.id, "cl_");

        // Keep current app theme; only take project fields from the imported save.
        const fallback = {
          ...normalizeProjectSettings(raw.settings, DEFAULT_SETTINGS),
          ...normalizeAppearance(get().settings, get().settings),
        };
        const projects: Project[] = ensureProjectColors(
          (raw.projects ?? []).map((p) => ({
            ...p,
            id: pMap.get(p.id)!,
            settings: {
              ...stripAppAppearance(
                normalizeProjectSettings(p.settings ?? fallback, fallback),
              ),
            } as AppSettings,
          })),
        );
        const groups: TaskGroup[] = srcGroups
          .filter((g) => pMap.has(g.projectId))
          .map((g) => ({
            ...g,
            id: gMap.get(g.id)!,
            projectId: pMap.get(g.projectId)!,
            parentId: g.parentId ? (gMap.get(g.parentId) ?? null) : null,
            dependsOnIds: (g.dependsOnIds ?? [])
              .map((id) => tMap.get(id) ?? gMap.get(id))
              .filter((id): id is string => !!id),
          }));
        const tags: Tag[] = (raw.tags ?? [])
          .filter((t) => pMap.has(t.projectId))
          .map((t) => ({
            ...t,
            id: tagMap.get(t.id)!,
            projectId: pMap.get(t.projectId)!,
          }));
        const tasks: Task[] = reduceAllTaskDependencies(
          srcTasks
            .filter((t) => pMap.has(t.projectId))
            .map((t) => ({
              ...t,
              id: tMap.get(t.id)!,
              projectId: pMap.get(t.projectId)!,
              groupId: gMap.get(t.groupId) ?? t.groupId,
              tagIds: (t.tagIds ?? [])
                .map((id) => tagMap.get(id))
                .filter((id): id is string => !!id),
              dependsOnIds: (t.dependsOnIds ?? [])
                .map((id) => tMap.get(id))
                .filter((id): id is string => !!id),
              utilizeIds: (t.utilizeIds ?? [])
                .map((id) => tMap.get(id))
                .filter((id): id is string => !!id),
              mayUtilizeIds: (t.mayUtilizeIds ?? [])
                .map((id) => tMap.get(id))
                .filter((id): id is string => !!id),
            })),
        );
        const notes: Note[] = (raw.notes ?? [])
          .filter((n) => pMap.has(n.projectId))
          .map((n) => ({
            ...n,
            id: nMap.get(n.id)!,
            projectId: pMap.get(n.projectId)!,
            taskIds: (n.taskIds ?? [])
              .map((id) => tMap.get(id))
              .filter((id): id is string => !!id),
            groupIds: (n.groupIds ?? [])
              .map((id) => gMap.get(id))
              .filter((id): id is string => !!id),
            tagIds: (n.tagIds ?? [])
              .map((id) => tagMap.get(id))
              .filter((id): id is string => !!id),
          }));
        const customChecklists: CustomChecklist[] = (raw.customChecklists ?? [])
          .filter((c) => pMap.has(c.projectId))
          .map((c) => ({
            ...c,
            id: clMap.get(c.id)!,
            projectId: pMap.get(c.projectId)!,
            taskIds: (c.taskIds ?? [])
              .map((id) => tMap.get(id))
              .filter((id): id is string => !!id),
          }))
          .filter((c) => c.taskIds.length > 0);
        const stories: Story[] = (raw.stories ?? []).map((st) => ({
          ...st,
          id: stMap.get(st.id)!,
        }));
        const storyIndexEntries: StoryIndexEntry[] = (
          raw.storyIndexEntries ?? []
        )
          .filter((e) => stMap.has(e.storyId))
          .map((e) => ({
            ...e,
            id: ixMap.get(e.id)!,
            storyId: stMap.get(e.storyId)!,
          }));
        const storyEvents: StoryEvent[] = migrateStoryEvents(raw.storyEvents)
          .filter((e) => stMap.has(e.storyId))
          .map((e) => ({
            ...e,
            id: uid("sev_"),
            storyId: stMap.get(e.storyId)!,
            indexIds: (e.indexIds ?? [])
              .map((id) => ixMap.get(id))
              .filter((id): id is string => !!id),
          }));

        const nextProjectId = projects[0]?.id ?? null;
        const nextStoryId = stories[0]?.id ?? null;
        set((s) => ({
          projects: [...s.projects, ...projects],
          groups: [...s.groups, ...groups],
          tags: [...s.tags, ...tags],
          tasks: [...s.tasks, ...tasks],
          notes: [...s.notes, ...notes],
          customChecklists: [...(s.customChecklists ?? []), ...customChecklists],
          stories: [...(s.stories ?? []), ...stories],
          storyEvents: [...(s.storyEvents ?? []), ...storyEvents],
          storyIndexEntries: [
            ...(s.storyIndexEntries ?? []),
            ...storyIndexEntries,
          ],
          activeProjectId:
            prefer === "story"
              ? s.activeProjectId
              : (nextProjectId ?? s.activeProjectId),
          activeStoryId:
            prefer === "project"
              ? s.activeStoryId
              : (nextStoryId ?? s.activeStoryId),
          settings:
            prefer === "story"
              ? s.settings
              : liveSettings(
                  [...s.projects, ...projects],
                  nextProjectId ?? s.activeProjectId,
                  s.settings,
                ),
        }));
        return {
          kind: "full" as const,
          projectId: nextProjectId ?? get().activeProjectId,
          storyId: nextStoryId ?? undefined,
        };
      },
      exportOutline: (projectId) => {
        const s = get();
        const project = s.projects.find((p) => p.id === projectId);
        const settings =
          projectId === s.activeProjectId
            ? s.settings
            : normalizeProjectSettings(project?.settings ?? s.settings, s.settings);
        const projectSettings = {
          ...stripAppAppearance(settings),
        } as AppSettings;
        return {
          format: "bpmanager-outline",
          version: 2,
          exportedAt: new Date().toISOString(),
          projectName: project?.name,
          settings: projectSettings,
          groups: s.groups
            .filter((g) => g.projectId === projectId)
            .map((g) => ({
              id: g.id,
              name: g.name,
              parentId: g.parentId,
              color: g.color,
              colorOffset: g.colorOffset ?? null,
              dependsOnIds: g.dependsOnIds,
              order: g.order,
              ...(savedGraphPos(g.graphX, g.graphY)
                ? { graphX: g.graphX, graphY: g.graphY }
                : {}),
            })),
          tags: s.tags
            .filter((t) => t.projectId === projectId)
            .map((t) => ({ id: t.id, name: t.name, color: t.color })),
          tasks: s.tasks
            .filter((t) => t.projectId === projectId)
            .map((t) => ({
              id: t.id,
              name: t.name,
              description: t.description,
              status: t.status,
              tagIds: t.tagIds,
              groupId: t.groupId,
              dependsOnIds: t.dependsOnIds,
              utilizeIds: t.utilizeIds ?? [],
              mayUtilizeIds: t.mayUtilizeIds ?? [],
              dueDate: t.dueDate,
              kanbanColumn: t.kanbanColumn,
              createdAt: t.createdAt,
              order: t.order,
              ...(savedGraphPos(t.graphX, t.graphY)
                ? { graphX: t.graphX, graphY: t.graphY }
                : {}),
            })),
          deletedTasks: (s.deletedTasks ?? [])
            .filter((t) => t.projectId === projectId)
            .map((t) => ({
              id: t.id,
              name: t.name,
              description: t.description,
              status: t.status,
              tagIds: t.tagIds,
              groupId: t.groupId,
              dependsOnIds: t.dependsOnIds,
              utilizeIds: t.utilizeIds ?? [],
              mayUtilizeIds: t.mayUtilizeIds ?? [],
              dueDate: t.dueDate,
              kanbanColumn: t.kanbanColumn,
              createdAt: t.createdAt,
              order: t.order,
              deletedAt: t.deletedAt,
              ...(savedGraphPos(t.graphX, t.graphY)
                ? { graphX: t.graphX, graphY: t.graphY }
                : {}),
            })),
          notes: s.notes
            .filter((n) => n.projectId === projectId)
            .map((n) => ({
              id: n.id,
              title: n.title,
              content: n.content,
              taskIds: n.taskIds ?? [],
              groupIds: n.groupIds ?? [],
              tagIds: n.tagIds ?? [],
            })),
        };
      },
      exportStory: (storyId) => {
        const s = get();
        const story = (s.stories ?? []).find((st) => st.id === storyId);
        const entries = (s.storyIndexEntries ?? []).filter(
          (e) => e.storyId === storyId,
        );
        const byId = new Map(entries.map((e) => [e.id, e]));
        return {
          format: "bpstories-timeline",
          version: 1,
          exportedAt: new Date().toISOString(),
          storyName: story?.name ?? "Untitled",
          indexEntries: entries
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((e) => ({
              name: e.name,
              kind: e.kind,
              description: e.description,
              order: e.order,
            })),
          events: (s.storyEvents ?? [])
            .filter((e) => e.storyId === storyId)
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((e) => ({
              name: e.name,
              description: e.description,
              era: e.era,
              year: e.year,
              month: e.month,
              day: e.day,
              order: e.order,
              indexNames: (e.indexIds ?? [])
                .map((id) => byId.get(id)?.name)
                .filter((n): n is string => !!n),
            })),
        };
      },
      importStoryFile: (raw, opts) => {
        if (!isStoryExport(raw)) {
          throw new Error("Not a story file");
        }
        const into = opts?.intoStoryId ?? null;
        const now = new Date().toISOString();
        const src = raw as StoryExportPayload & {
          storyEvents?: StoryExportPayload["events"];
          storyIndexEntries?: StoryExportPayload["indexEntries"];
        };
        const incomingEntries = (
          src.indexEntries ??
          src.storyIndexEntries ??
          []
        ).map((e, i) => ({
          name: (e.name ?? "").trim() || "Untitled",
          kind: asIndexKind(e.kind),
          description: e.description ?? "",
          order: typeof e.order === "number" ? e.order : i,
        }));
        const incomingEvents = (src.events ?? src.storyEvents ?? []).map(
          (e, i) => ({
            name: (e.name ?? "").trim() || "Untitled",
            description: e.description ?? "",
            era: e.era ?? "",
            year: typeof e.year === "number" ? e.year : null,
            month: typeof e.month === "number" ? e.month : null,
            day: typeof e.day === "number" ? e.day : null,
            order: typeof e.order === "number" ? e.order : i,
            indexNames: (e.indexNames ?? []).filter(Boolean),
          }),
        );

        if (into) {
          const s = get();
          const existingEntries = (s.storyIndexEntries ?? []).filter(
            (e) => e.storyId === into,
          );
          const existingEvents = (s.storyEvents ?? []).filter(
            (e) => e.storyId === into,
          );
          const nameToId = new Map(
            existingEntries.map((e) => [e.name.toLowerCase(), e.id]),
          );
          const eventNameToId = new Map(
            existingEvents.map((e) => [e.name.toLowerCase(), e.id]),
          );
          const nextEntries = (s.storyIndexEntries ?? []).map((e) => ({ ...e }));
          let entryOrder = existingEntries.length;
          for (const e of incomingEntries) {
            const key = e.name.toLowerCase();
            const existingId = nameToId.get(key);
            if (existingId) {
              const idx = nextEntries.findIndex((x) => x.id === existingId);
              if (idx >= 0) {
                nextEntries[idx] = {
                  ...nextEntries[idx],
                  name: e.name,
                  kind: e.kind,
                  description: e.description,
                  updatedAt: now,
                };
              }
              continue;
            }
            const id = uid("six_");
            nameToId.set(key, id);
            nextEntries.push({
              id,
              storyId: into,
              name: e.name,
              kind: e.kind,
              description: e.description,
              order: entryOrder++,
              createdAt: now,
              updatedAt: now,
            });
          }
          const nextEvents = (s.storyEvents ?? []).map((e) => ({ ...e }));
          let eventOrder = existingEvents.length;
          for (const e of incomingEvents) {
            const indexIds = e.indexNames
              .map((n) => nameToId.get(n.toLowerCase()))
              .filter((id): id is string => !!id);
            const existingId = eventNameToId.get(e.name.toLowerCase());
            if (existingId) {
              const idx = nextEvents.findIndex((x) => x.id === existingId);
              if (idx >= 0) {
                nextEvents[idx] = {
                  ...nextEvents[idx],
                  name: e.name,
                  description: e.description,
                  era: e.era,
                  year: e.year,
                  month: e.month,
                  day: e.day,
                  indexIds,
                };
              }
              continue;
            }
            nextEvents.push({
              id: uid("sev_"),
              storyId: into,
              name: e.name,
              description: e.description,
              era: e.era,
              year: e.year,
              month: e.month,
              day: e.day,
              order: eventOrder++,
              indexIds,
              createdAt: now,
            });
          }
          set({
            storyIndexEntries: nextEntries,
            storyEvents: nextEvents,
            activeStoryId: into,
            storiesView: "timeline",
          });
          return { storyId: into };
        }

        const storyId = uid("st_");
        const nameToId = new Map<string, string>();
        const entries: StoryIndexEntry[] = incomingEntries.map((e, i) => {
          const id = uid("six_");
          nameToId.set(e.name.toLowerCase(), id);
          return {
            id,
            storyId,
            name: e.name,
            kind: e.kind,
            description: e.description,
            order: i,
            createdAt: now,
            updatedAt: now,
          };
        });
        const events: StoryEvent[] = incomingEvents.map((e, i) => ({
          id: uid("sev_"),
          storyId,
          name: e.name,
          description: e.description,
          era: e.era,
          year: e.year,
          month: e.month,
          day: e.day,
          order: i,
          indexIds: e.indexNames
            .map((n) => nameToId.get(n.toLowerCase()))
            .filter((id): id is string => !!id),
          createdAt: now,
        }));
        const story: Story = {
          id: storyId,
          name: (raw.storyName ?? "").trim() || "Untitled",
          createdAt: now,
        };
        set((s) => ({
          stories: [...(s.stories ?? []), story],
          storyIndexEntries: [...(s.storyIndexEntries ?? []), ...entries],
          storyEvents: [...(s.storyEvents ?? []), ...events],
          activeStoryId: storyId,
          storiesView: "timeline",
        }));
        return { storyId };
      },
      analyzeOutlineImport: (projectId, data) => {
        const s = get();
        const groups = s.groups.filter((g) => g.projectId === projectId);
        const tags = s.tags.filter((t) => t.projectId === projectId);
        const tasks = s.tasks.filter((t) => t.projectId === projectId);
        const groupIdMap: Record<string, string> = {};
        const tagIdMap: Record<string, string> = {};
        const taskIdMap: Record<string, string> = {};
        const groupsToCreate: OutlineExportPayload["groups"] = [];
        const tagsToCreate: OutlineExportPayload["tags"] = [];
        let skippedGroups = 0;
        let skippedTags = 0;
        for (const g of data.groups ?? []) {
          const exist = groups.find(
            (x) => x.name.toLowerCase() === g.name.toLowerCase(),
          );
          if (exist) {
            groupIdMap[g.id] = exist.id;
            skippedGroups += 1;
          } else {
            groupsToCreate.push(g);
          }
        }
        for (const t of data.tags ?? []) {
          const exist = tags.find(
            (x) => x.name.toLowerCase() === t.name.toLowerCase(),
          );
          if (exist) {
            tagIdMap[t.id] = exist.id;
            skippedTags += 1;
          } else {
            tagsToCreate.push(t);
          }
        }
        const conflicts: OutlineTaskConflict[] = [];
        let newTasks = 0;
        for (const t of data.tasks ?? []) {
          const exist = tasks.find(
            (x) => x.name.toLowerCase() === t.name.toLowerCase(),
          );
          if (exist) {
            conflicts.push({
              incoming: t,
              existingId: exist.id,
              existingName: exist.name,
              existingCreatedAt: exist.createdAt,
              fileExportedAt: data.exportedAt,
            });
            taskIdMap[t.id] = exist.id;
          } else {
            newTasks += 1;
          }
        }
        return {
          projectId,
          payload: data,
          groupIdMap,
          tagIdMap,
          taskIdMap,
          groupsToCreate,
          tagsToCreate,
          conflicts,
          stats: { newTasks, skippedTags, skippedGroups },
        };
      },
      applyOutlineImportBase: (analysis) => {
        const { projectId, payload } = analysis;
        const groupIdMap = { ...analysis.groupIdMap };
        const tagIdMap = { ...analysis.tagIdMap };
        const incomingById = new Map(
          (payload.groups ?? []).map((g) => [g.id, g]),
        );
        const createDepth = (g: OutlineExportPayload["groups"][number]) => {
          let d = 0;
          let p = g.parentId;
          const seen = new Set<string>();
          while (p && incomingById.has(p) && !seen.has(p)) {
            seen.add(p);
            d += 1;
            p = incomingById.get(p)!.parentId;
          }
          return d;
        };
        const groupsToCreate = [...analysis.groupsToCreate].sort(
          (a, b) => createDepth(a) - createDepth(b),
        );
        for (const g of groupsToCreate) {
          const nid = get().createGroup(
            projectId,
            g.name,
            g.parentId ? groupIdMap[g.parentId] ?? null : null,
          );
          if (nid) groupIdMap[g.id] = nid;
        }
        set((s) => ({
          groups: s.groups.map((live) => {
            const src = groupsToCreate.find((g) => groupIdMap[g.id] === live.id);
            if (!src) return live;
            if (live.parentId) {
              const parentHex = groupColor(live.parentId, s.groups);
              const offset =
                src.colorOffset ??
                (src.color
                  ? hslOffsetBetween(parentHex, src.color)
                  : live.colorOffset);
              return {
                ...live,
                color: null,
                colorOffset: offset ?? null,
                body: src.body ?? live.body ?? "",
              };
            }
            return {
              ...live,
              color: src.color ?? live.color,
              colorOffset: null,
              body: src.body ?? live.body ?? "",
            };
          }),
        }));
        for (const t of analysis.tagsToCreate) {
          tagIdMap[t.id] = get().createTag(projectId, t.name, t.color);
        }
        const existingNames = new Set(
          get()
            .tasks.filter((t) => t.projectId === projectId)
            .map((t) => t.name.toLowerCase()),
        );
        const firstGroup = get().groups.find((g) => g.projectId === projectId)?.id;
        const taskIdMap = { ...analysis.taskIdMap };
        for (const t of payload.tasks ?? []) {
          if (existingNames.has(t.name.toLowerCase())) continue;
          const gid = groupIdMap[t.groupId] ?? firstGroup;
          if (!gid) continue;
          const nid = get().createTask(
            projectId,
            {
              name: t.name,
              description: t.description ?? "",
              groupId: gid,
              tagIds: (t.tagIds ?? []).map((id) => tagIdMap[id]).filter(Boolean),
              dueDate: t.dueDate ?? null,
              status: t.status === "completed" ? "completed" : "active",
            },
            { select: false },
          );
          if (nid) {
            taskIdMap[t.id] = nid;
            const pos = savedGraphPos(t.graphX, t.graphY);
            if (pos) get().updateTask(nid, { graphX: pos.x, graphY: pos.y });
          }
        }
        for (const t of payload.tasks ?? []) {
          if (existingNames.has(t.name.toLowerCase())) continue;
          const liveId = taskIdMap[t.id];
          if (!liveId) continue;
          get().updateTask(liveId, {
            dependsOnIds: remapImportedIds(t.dependsOnIds, taskIdMap),
            utilizeIds: remapImportedIds(t.utilizeIds, taskIdMap),
            mayUtilizeIds: remapImportedIds(t.mayUtilizeIds, taskIdMap),
          });
        }
        for (const g of payload.groups ?? []) {
          const liveId = groupIdMap[g.id];
          if (!liveId) continue;
          const pos = savedGraphPos(g.graphX, g.graphY);
          const deps = remapImportedIds(g.dependsOnIds, {
            ...taskIdMap,
            ...groupIdMap,
          });
          if (pos || deps.length) {
            get().updateGroup(liveId, {
              ...(pos ? { graphX: pos.x, graphY: pos.y } : {}),
              ...(deps.length ? { dependsOnIds: deps } : {}),
            });
          }
        }
        analysis.groupIdMap = groupIdMap;
        analysis.tagIdMap = tagIdMap;
        analysis.taskIdMap = taskIdMap;
        if ((payload.deletedTasks ?? []).length) {
          const existingDeleted = new Set(
            (get().deletedTasks ?? [])
              .filter((t) => t.projectId === projectId)
              .map((t) => t.name.toLowerCase()),
          );
          const restored: DeletedTask[] = [];
          for (const t of payload.deletedTasks ?? []) {
            if (existingDeleted.has(t.name.toLowerCase())) continue;
            const gid = groupIdMap[t.groupId] ?? firstGroup;
            if (!gid) continue;
            const pos = savedGraphPos(t.graphX, t.graphY);
            restored.push({
              id: uid("t_"),
              projectId,
              name: t.name,
              description: t.description ?? "",
              status: t.status === "completed" ? "completed" : "active",
              tagIds: (t.tagIds ?? []).map((id) => tagIdMap[id]).filter(Boolean) as string[],
              groupId: gid,
              dependsOnIds: remapImportedIds(t.dependsOnIds, taskIdMap),
              utilizeIds: remapImportedIds(t.utilizeIds, taskIdMap),
              mayUtilizeIds: remapImportedIds(t.mayUtilizeIds, taskIdMap),
              createdAt: t.createdAt ?? new Date().toISOString(),
              completedAt: null,
              dueDate: t.dueDate ?? null,
              order: t.order ?? 0,
              kanbanColumn: t.kanbanColumn ?? "todo",
              completionImage: null,
              graphX: pos ? pos.x : null,
              graphY: pos ? pos.y : null,
              focusSeconds: 0,
              deletedAt: t.deletedAt,
            });
          }
          if (restored.length) {
            set((s) => ({
              deletedTasks: [...(s.deletedTasks ?? []), ...restored],
            }));
          }
        }
        if ((payload.notes ?? []).length) {
          const existingNoteTitles = new Set(
            get()
              .notes.filter((n) => n.projectId === projectId)
              .map((n) => n.title.toLowerCase()),
          );
          const importedNotes: Note[] = [];
          const now = new Date().toISOString();
          for (const n of payload.notes ?? []) {
            const title = (n.title ?? "").trim() || "Untitled";
            if (existingNoteTitles.has(title.toLowerCase())) continue;
            const live = get();
            const links = resolveNoteLinksForImport(
              {
                taskIds: n.taskIds,
                groupIds: n.groupIds,
                tagIds: n.tagIds,
              },
              {
                payload: {
                  groups: payload.groups,
                  tasks: payload.tasks,
                  tags: payload.tags,
                },
                groupIdMap,
                taskIdMap,
                tagIdMap,
                live: {
                  groups: live.groups
                    .filter((g) => g.projectId === projectId)
                    .map((g) => ({ id: g.id, name: g.name })),
                  tasks: live.tasks
                    .filter((t) => t.projectId === projectId)
                    .map((t) => ({ id: t.id, name: t.name })),
                  tags: live.tags
                    .filter((t) => t.projectId === projectId)
                    .map((t) => ({ id: t.id, name: t.name })),
                },
                createTag: (name) => get().createTag(projectId, name),
              },
            );
            importedNotes.push({
              id: uid("n_"),
              projectId,
              title,
              content: n.content ?? "",
              taskIds: links.taskIds,
              groupIds: links.groupIds,
              tagIds: links.tagIds,
              createdAt: now,
              updatedAt: now,
            });
            existingNoteTitles.add(title.toLowerCase());
          }
          if (importedNotes.length) {
            set((s) => ({ notes: [...s.notes, ...importedNotes] }));
          }
        }
        // Theme/chrome are app-wide — ignore outline appearance / theme fields.
        const incoming = payload.settings;
        if (incoming) {
          set((s) => {
            const next = normalizeProjectSettings(
              { ...s.settings, ...incoming },
              s.settings,
            );
            const projects = stampProjectSettings(
              s.projects,
              analysis.projectId,
              next,
            );
            return {
              projects,
              ...(s.activeProjectId === analysis.projectId
                ? {
                    settings: liveSettings(projects, analysis.projectId, {
                      ...s.settings,
                      ...persistAppAppearance(s.settings),
                    }),
                  }
                : {}),
            };
          });
        }
      },
      applyOutlineImportOverwrite: (analysis, conflict) => {
        const t = conflict.incoming;
        const groupLive =
          analysis.groupIdMap[t.groupId] ??
          get().groups.find((g) => g.projectId === analysis.projectId)?.id;
        const pos = savedGraphPos(t.graphX, t.graphY);
        get().updateTask(conflict.existingId, {
          name: t.name?.trim() || conflict.existingName,
          description: t.description ?? "",
          status: t.status === "completed" ? "completed" : "active",
          tagIds: (t.tagIds ?? [])
            .map((id) => analysis.tagIdMap[id])
            .filter(Boolean) as string[],
          groupId: groupLive,
          dueDate: t.dueDate ?? null,
          dependsOnIds: remapImportedIds(t.dependsOnIds, analysis.taskIdMap),
          utilizeIds: remapImportedIds(t.utilizeIds, analysis.taskIdMap),
          mayUtilizeIds: remapImportedIds(t.mayUtilizeIds, analysis.taskIdMap),
          graphX: pos ? pos.x : null,
          graphY: pos ? pos.y : null,
        });
      },
      resetDemo: () =>
        set({
          ...seedData(),
          selectedTaskIds: [],
          outlineNudgeGroups: false,
          graphScopeGroupId: null,
          graphEgoTaskId: null,
          editTimelineOpen: false,
          selectedIndexId: null,
          selectedEventId: null,
        }),
    }),
    {
      name: STORAGE_KEY,
      skipHydration: true,
      storage: createJSONStorage(() => tauriAppStorage),
      partialize: (s) => ({
        version: DATA_VERSION,
        projects: stampProjectSettings(
          s.projects,
          s.activeProjectId,
          s.settings,
        ),
        layerFolders: s.layerFolders ?? [],
        tags: s.tags,
        groups: s.groups,
        tasks: s.tasks,
        deletedTasks: s.deletedTasks ?? [],
        customChecklists: s.customChecklists ?? [],
        notes: s.notes,
        stories: s.stories ?? [],
        storyEvents: s.storyEvents ?? [],
        storyIndexEntries: s.storyIndexEntries ?? [],
        // One app-wide settings blob: appearance + forces from live settings
        // (never from project.settings). Project nav/graph stay stamped above.
        settings: {
          ...s.settings,
          ...persistAppAppearance(s.settings),
          ...persistAppGraphForces(s.settings),
          privacyNoticeDismissed: s.settings.privacyNoticeDismissed,
        },
        activeProjectId: s.activeProjectId,
        activeStoryId: s.activeStoryId ?? null,
        activeView: s.activeView,
        storiesView: s.storiesView ?? "timeline",
        sidebarOpen: s.sidebarOpen,
        graphShowAll: s.graphShowAll,
        graphScopeGroupId: s.graphScopeGroupId,
        graphEgoTaskId: s.graphEgoTaskId,
        pomodoro: { ...s.pomodoro, running: false, endsAt: null },
      }),
      merge: (persisted, current) => {
        try {
          const p = stripDangerousKeys(persisted ?? {}) as Partial<Store>;
          const rawSettings = p.settings as AppSettings | undefined;
          const appearance = resolvePersistedAppearance(
            rawSettings,
            p.projects as Project[] | undefined,
            current.settings,
          );
          const graphForces = resolvePersistedGraphForces(
            rawSettings,
            p.projects as Project[] | undefined,
            current.settings,
          );
          const fallback = {
            ...normalizeAppSettings(rawSettings, current.settings),
            ...appearance,
            ...graphForces,
          };
          const projectsRaw = withoutDemoProjects(
            migrateProjectsSettings(
              (p.projects as Project[] | undefined) ?? current.projects,
              fallback,
            ),
            "id",
          );
          const { layerFolders, projects } = migrateLayerFolders(
            Array.isArray(p.layerFolders)
              ? (p.layerFolders as LayerFolder[])
              : (current.layerFolders ?? []),
            projectsRaw,
          );
          const rawGroups = withoutDemoProjects(
            (p.groups as TaskGroup[] | undefined) ?? current.groups,
          );
          const rawTasks = withoutDemoProjects(
            (p.tasks as LegacyTask[] | undefined) ?? (current.tasks as LegacyTask[]),
          );
          const { groups, tasks } = migrateTasksAndGroups(projects, rawGroups, rawTasks);
          const activeProjectId = projects.some((x) => x.id === p.activeProjectId)
            ? (p.activeProjectId as string)
            : (projects[0]?.id ?? null);
          const settings = liveSettings(projects, activeProjectId, {
            ...fallback,
            ...appearance,
            ...graphForces,
            privacyNoticeDismissed:
              rawSettings?.privacyNoticeDismissed ??
              current.settings.privacyNoticeDismissed,
          });
          const stories = Array.isArray(p.stories) ? p.stories : (current.stories ?? []);
          return {
            ...current,
            version: DATA_VERSION,
            projects,
            layerFolders,
            groups,
            tasks: reduceAllTaskDependencies(tasks),
            deletedTasks: withoutDemoProjects(
              p.deletedTasks ?? current.deletedTasks ?? [],
            ),
            customChecklists: Array.isArray(p.customChecklists)
              ? withoutDemoProjects(p.customChecklists)
              : (current.customChecklists ?? []),
            notes: withoutDemoProjects(p.notes ?? current.notes).map((n) => ({
              ...n,
              taskIds: n.taskIds ?? [],
              groupIds: n.groupIds ?? [],
              tagIds: n.tagIds ?? [],
            })),
            tags: withoutDemoProjects(Array.isArray(p.tags) ? p.tags : current.tags),
            settings,
            stories,
            storyEvents: Array.isArray(p.storyEvents)
              ? migrateStoryEvents(p.storyEvents)
              : [],
            storyIndexEntries: Array.isArray(p.storyIndexEntries)
              ? p.storyIndexEntries
              : [],
            activeStoryId: stories.some((st) => st.id === p.activeStoryId)
              ? p.activeStoryId!
              : (stories[0]?.id ?? null),
            activeProjectId: projects.some((x) => x.id === p.activeProjectId)
              ? (p.activeProjectId as string)
              : (projects[0]?.id ?? null),
            selectedTaskIds: p.selectedTaskId ? [p.selectedTaskId as string] : [],
            selectedTaskId: (p.selectedTaskId as string | null | undefined) ?? null,
            selectedIndexId: null,
            selectedEventId: null,
            editTimelineOpen: false,
            activeView: DEFAULT_NAV_ORDER.includes(p.activeView as ViewType)
              ? (p.activeView as ViewType)
              : "list",
            storiesView:
              p.storiesView === "settings" ||
              p.storiesView === "indexes" ||
              p.storiesView === "timeline"
                ? p.storiesView
                : "timeline",
            graphScopeGroupId:
              typeof p.graphScopeGroupId === "string" ? p.graphScopeGroupId : null,
            graphEgoTaskId:
              typeof p.graphEgoTaskId === "string" ? p.graphEgoTaskId : null,
            graphShowAll:
              typeof p.graphShowAll === "boolean" ? p.graphShowAll : true,
            sidebarOpen:
              typeof p.sidebarOpen === "boolean" ? p.sidebarOpen : current.sidebarOpen,
            checklistFilterTaskId: null,
            pomodoro: {
              ...DEFAULT_POMODORO_STATE,
              ...(p.pomodoro ?? {}),
              running: false,
              endsAt: null,
              linkedChecklistId: linkedChecklistStillValid(
                (p.pomodoro as PomodoroState | undefined)?.linkedChecklistId ??
                  null,
                new Set(tasks.map((t) => t.id)),
                Array.isArray(p.customChecklists)
                  ? withoutDemoProjects(p.customChecklists)
                  : (current.customChecklists ?? []),
              ),
            },
          };
        } catch {
          try {
            const p = stripDangerousKeys(persisted ?? {}) as Partial<Store>;
            const appearance = resolvePersistedAppearance(
              p.settings as AppSettings | undefined,
              p.projects as Project[] | undefined,
              current.settings,
            );
            return {
              ...current,
              settings: { ...current.settings, ...appearance },
            };
          } catch {
            return current;
          }
        }
      },
    },
  ),
);

// hydrate-gate: block bp-data writes until useStoreHydration finishes.
// Single rehydrate driver lives in use-store-hydration.ts (skipHydration: true).
// Prevent HMR/module reload from persisting DEFAULT_SETTINGS over disk.
allowAppDataWrites(false);
