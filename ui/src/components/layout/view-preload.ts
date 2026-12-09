import type { ViewType } from "@/lib/types";

const loaders: Partial<Record<ViewType, () => Promise<unknown>>> = {
  planning: () => import("@/components/views/planning-view"),
  graph: () => import("@/components/views/graph-view"),
  deps: () => import("@/components/views/deps-view"),
  notes: () => import("@/components/views/notes-view"),
  "agent-jobs": () => import("@/components/views/agent-jobs-view"),
  settings: () => import("@/components/views/settings-view"),
  test: () => import("@/components/views/test-view"),
};

const started = new Set<string>();

function warm(id: string, load: () => Promise<unknown>) {
  if (started.has(id)) return;
  started.add(id);
  void load();
}

/** Start a lazy view chunk before the tab is shown (hover, focus, or idle). */
export function preloadView(id: ViewType) {
  const load = loaders[id];
  if (load) warm(id, load);
}

export function preloadTaskDetail() {
  warm("task-detail", () => import("@/components/tasks/task-detail"));
}

export function preloadIdleViews() {
  for (const id of Object.keys(loaders) as ViewType[]) preloadView(id);
  preloadTaskDetail();
}
