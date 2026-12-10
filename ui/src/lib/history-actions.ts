/**
 * Every store action, classified. A string (or function of the args) names the
 * undo step for a project-data action; null marks settings, view or selection.
 * The Record type makes a new action fail `tsc` until it is classified here.
 * Recording itself is diff-based, so a mislabeled action still gets recorded.
 */
import type { ActionLabel } from "./history";
import type { Store } from "./store";
import type { Task } from "./types";

type ActionName = {
  [K in keyof Store]: Store[K] extends (...args: any[]) => any ? K : never;
}[keyof Store];

function taskChange(partial: Partial<Task> = {}): string {
  const keys = Object.keys(partial);
  const has = (...k: (keyof Task)[]) => k.some((x) => keys.includes(x));
  if (has("name")) return "rename step";
  if (has("tagIds")) return "change step tags";
  if (has("dependsOnIds", "utilizeIds", "mayUtilizeIds")) return "change relationship";
  if (has("groupId", "projectId")) return "move step";
  if (has("status", "kanbanColumn")) return "change status";
  if (has("dueDate")) return "set due date";
  if (has("description")) return "edit description";
  if (has("graphX", "graphY")) return "move node";
  if (has("completionImage")) return "change image";
  return "edit step";
}

export const ACTION_LABELS: Record<ActionName, ActionLabel | null> = {
  // View, navigation, selection, dialogs.
  setGraphScopeGroupId: null,
  setGraphEgoTaskId: null,
  setGraphShowAll: null,
  openEgoGraph: null,
  openGroupGraph: null,
  openTaskChecklist: null,
  setActiveProject: null,
  setView: null,
  setStoriesView: null,
  selectTask: null,
  selectTasks: null,
  toggleTaskSelection: null,
  clearTaskSelection: null,
  openCalendarDetail: null,
  closeCalendarDetail: null,
  setCalendarOpenDay: null,
  openEditOutline: null,
  closeEditOutline: null,
  setEditOutlineOpen: null,
  requestGroupNudge: null,
  clearOutlineNudge: null,
  selectNote: null,
  setSidebarOpen: null,
  cancelUncompleteWarning: null,
  selectIndexEntry: null,
  selectStoryEvent: null,
  openStoryEvent: null,
  openEditTimeline: null,
  closeEditTimeline: null,
  setEditTimelineOpen: null,
  exportData: null,
  exportOutline: null,
  exportStory: null,
  analyzeOutlineImport: null,
  // Settings and switcher layout (not outline data).
  updateSettings: null,
  toggleCollapsedGroup: null,
  toggleCollapsedProject: null,
  setTheme: null,
  setAccent: null,
  setProjectLayerOn: null,
  createLayerFolder: null,
  renameLayerFolder: null,
  updateLayerFolder: null,
  deleteLayerFolder: null,
  ungroupProjects: null,
  setLayerFolderCollapsed: null,
  setLayerFolderOn: null,
  moveProjectInLayers: null,
  reorderLayerFolder: null,
  // Projects: create/delete start or end a history; rename is a step.
  createProject: null,
  deleteProject: null,
  renameProject: "rename system",
  updateProject: "edit system",
  mergeOnLayers: "merge systems",
  // Stories are their own mode, outside project history.
  createStory: null,
  renameStory: null,
  deleteStory: null,
  setActiveStory: null,
  createStoryEvent: null,
  updateStoryEvent: null,
  deleteStoryEvent: null,
  reorderStoryEvents: null,
  createIndexEntry: null,
  updateIndexEntry: null,
  deleteIndexEntry: null,
  reorderIndexEntries: null,
  importStoryFile: null,
  // Project data.
  createTag: "add tag",
  updateTag: "edit tag",
  deleteTag: "delete tag",
  reorderTags: "reorder tags",
  createGroup: "add process",
  updateGroup: "edit process",
  deleteGroup: "delete process",
  moveGroup: "move process",
  setGroupGraphPos: (_id: string, x: number | null) => (x === null ? "unpin process" : "move process node"),
  createTask: "add step",
  updateTask: (_id: string, partial?: Partial<Task>) => taskChange(partial),
  updateTasks: (_ids: string[], partial?: Partial<Task>) => taskChange(partial),
  deleteTask: "delete step",
  deleteTasks: "delete steps",
  reorderTasks: "reorder steps",
  setTaskStatus: "change status",
  setTasksStatus: "change status",
  moveTaskKanban: "move card",
  setTaskGraphPos: (_id: string, x: number | null) => (x === null ? "unpin node" : "move node"),
  attachCompletionImage: "change image",
  createNote: "add note",
  updateNote: "edit note",
  deleteNote: "delete note",
  createCustomChecklist: "add checklist",
  deleteCustomChecklist: "delete checklist",
  permanentlyDeleteTask: "empty trash item",
  permanentlyDeleteAll: "empty trash",
  recoverTask: "recover step",
  recoverAllDeleted: "recover all",
  confirmUncompleteWarning: "change status",
  importData: "import",
  importSave: "import",
  importFullSaveAsNew: "import",
  applyOutlineImportBase: "import outline",
  applyOutlineImportOverwrite: "import outline",
  resetDemo: "reset demo",
};

/** Repeats on the same target inside the burst window merge into one step. */
export const COALESCED_ACTIONS: ReadonlySet<string> = new Set<ActionName>([
  "renameProject",
  "updateProject",
  "updateTag",
  "updateGroup",
  "updateTask",
  "updateTasks",
  "updateNote",
  "setTaskGraphPos",
  "setGroupGraphPos",
]);
