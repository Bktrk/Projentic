import type { ViewType } from "@/lib/types";

type ViewModule = { default: unknown };

export type ViewLoad = {
  status: "pending" | "ready" | "error";
  promise: Promise<ViewModule>;
  module?: ViewModule;
  error?: unknown;
};

const loaders: Partial<Record<ViewType, () => Promise<ViewModule>>> = {
  planning: () =>
    import("@/components/views/planning-view").then((m) => ({ default: m.PlanningView })),
  graph: () =>
    import("@/components/views/graph-view").then((m) => ({ default: m.GraphView })),
  deps: () => import("@/components/views/deps-view").then((m) => ({ default: m.DepsView })),
  notes: () => import("@/components/views/notes-view").then((m) => ({ default: m.NotesView })),
  "agent-jobs": () =>
    import("@/components/views/agent-jobs-view").then((m) => ({ default: m.AgentJobsView })),
  settings: () =>
    import("@/components/views/settings-view").then((m) => ({ default: m.SettingsView })),
  test: () => import("@/components/views/test-view").then((m) => ({ default: m.TestView })),
};

const entries = new Map<string, ViewLoad>();

function loadViewModule(id: string, load: () => Promise<ViewModule>): ViewLoad {
  const existing = entries.get(id);
  if (existing) return existing;
  const entry: ViewLoad = {
    status: "pending",
    promise: Promise.resolve({ default: null }),
  };
  entry.promise = load().then(
    (module) => {
      entry.status = "ready";
      entry.module = module;
      return module;
    },
    (error: unknown) => {
      entry.status = "error";
      entry.error = error;
      throw error;
    },
  );
  entries.set(id, entry);
  return entry;
}

/**
 * Shared with the view pane. Once hover, focus, or idle preload has finished,
 * the next render reads the module synchronously — no suspense fallback frame.
 */
export function viewEntry(id: ViewType): ViewLoad {
  const load = loaders[id];
  if (!load) throw new Error(`Unknown view: ${id}`);
  return loadViewModule(id, load);
}

const started = new Set<string>();

function warm(id: string, load: () => Promise<unknown>) {
  if (started.has(id)) return;
  started.add(id);
  void load();
}

/** Start a lazy view chunk before the tab is shown (hover, focus, or idle). */
export function preloadView(id: ViewType) {
  if (!loaders[id]) return;
  void viewEntry(id).promise.catch(() => {});
}

export function preloadTaskDetail() {
  warm("task-detail", () => import("@/components/tasks/task-detail"));
}

export function preloadIdleViews() {
  for (const id of Object.keys(loaders) as ViewType[]) preloadView(id);
  preloadTaskDetail();
}
