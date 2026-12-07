import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import {
  openReports,
  type Report,
  type ReportKind,
  type ReportsView,
  type ReportTask,
} from "@/lib/reports";
import { useStore } from "@/lib/store";

export const reportsRead = (project: string) => invoke<ReportsView>("reports_read", { project });

export const reportsAdd = (args: {
  project: string;
  projectName: string;
  kind: ReportKind;
  title: string;
  body: string;
  task: ReportTask | null;
}) => invoke<Report>("reports_add", args);

export const reportsMarkSent = (project: string, ids: string[]) =>
  invoke<number>("reports_mark_sent", { project, ids });

type ReportsState = {
  /** The active project's log; null until read or when the project has no md. */
  view: ReportsView | null;
  refresh: () => Promise<void>;
};

function activeSourcePath(): string {
  const s = useStore.getState();
  return s.projects.find((p) => p.id === s.activeProjectId)?.sourcePath ?? "";
}

export const useReports = create<ReportsState>((set) => ({
  view: null,
  refresh: async () => {
    const project = activeSourcePath();
    if (!project) return set({ view: null });
    try {
      const view = await reportsRead(project);
      // Ignore a late answer for a project that is no longer active.
      if (project === activeSourcePath()) set({ view });
    } catch {
      /* keep the last list */
    }
  },
}));

export const useOpenReportCount = () => useReports((s) => openReports(s.view?.reports ?? []).length);

/**
 * Keeps `useReports` in step with the active project's `<name>.reports.md`: reads it when the
 * project changes and whenever the file changes on disk (a bot clearing it empties the list).
 */
export function startReportsSync(): () => void {
  let disposed = false;
  let unlisten: (() => void) | null = null;
  let watched: string | null = null;
  const watch = (project: string) => {
    if (project === watched) return;
    watched = project;
    void invoke("reports_watch", { project: project || null }).catch(() => undefined);
    void useReports.getState().refresh();
  };
  watch(activeSourcePath());
  const stop = useStore.subscribe(() => watch(activeSourcePath()));
  void listen("reports-changed", () => void useReports.getState().refresh())
    .then((fn) => (disposed ? fn() : (unlisten = fn)))
    .catch(() => undefined);
  return () => {
    disposed = true;
    stop();
    unlisten?.();
    void invoke("reports_watch", { project: null }).catch(() => undefined);
  };
}
