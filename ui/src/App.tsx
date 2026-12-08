import { Toaster } from "sonner";
import { useStore } from "@/lib/store";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { EmptyProjectsState } from "@/components/layout/project-switcher";
import { TaskList } from "@/components/tasks/task-list";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BottomSheet } from "@/components/ui/sheet";
import { BotsDock } from "@/components/views/agent-bots-dock";
import { ResizableRails } from "@/components/ui/resizable-rails";
import { applyThemeColors, isThemeStreaming } from "@/lib/color";
import { registerLocalServiceWorker, readTextFile } from "@/lib/local-files";
import { UncompleteWarningDialog } from "@/components/uncomplete-warning-dialog";
import { OutsideChangeDialog } from "@/components/outside-change-dialog";
import { SharedEditOutlineDialog, useEditOutlineHotkey } from "@/components/edit-panels-dialog";
import { useStoreHydration } from "@/lib/use-store-hydration";
import { useSaveHotkey } from "@/lib/use-save-hotkey";
import { useUndoHotkey } from "@/lib/use-undo-hotkey";
import { beginExternalEdit, endExternalEdit } from "@/lib/history";
import { isOutlineJsonPath, parseSaveText } from "@/lib/save-io";
import {
  beginApplyingFromDisk,
  considerSettledPath,
  endApplyingFromDisk,
  syncWatchedFilePaths,
} from "@/lib/watched-file";
import { allowAppDataWrites } from "@/lib/desktop-storage";
import { openRequestedView, seedBrowserWorkspace } from "@/mocks/demo-project";
import { onWorkspaceSettled, workspaceSnapshot } from "./api";
import { StoriesShell } from "@/components/stories/stories-shell";
import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";

const KanbanView = lazy(() =>
  import("@/components/views/kanban-view").then((m) => ({ default: m.KanbanView })),
);
const PlanningView = lazy(() =>
  import("@/components/views/planning-view").then((m) => ({ default: m.PlanningView })),
);
const GraphView = lazy(() =>
  import("@/components/views/graph-view").then((m) => ({
    default: m.GraphView as ComponentType<{ active: boolean }>,
  })),
);
const DepsView = lazy(() =>
  import("@/components/views/deps-view").then((m) => ({ default: m.DepsView })),
);
const CalendarView = lazy(() =>
  import("@/components/views/calendar-view").then((m) => ({ default: m.CalendarView })),
);
const NotesView = lazy(() =>
  import("@/components/views/notes-view").then((m) => ({ default: m.NotesView })),
);
const GalleryView = lazy(() =>
  import("@/components/views/gallery-view").then((m) => ({ default: m.GalleryView })),
);
const AgentJobsView = lazy(() =>
  import("@/components/views/agent-jobs-view").then((m) => ({ default: m.AgentJobsView })),
);
const SettingsView = lazy(() =>
  import("@/components/views/settings-view").then((m) => ({ default: m.SettingsView })),
);
const ChecklistsView = lazy(() =>
  import("@/components/views/checklists-view").then((m) => ({ default: m.ChecklistsView })),
);
const TestView = lazy(() =>
  import("@/components/views/test-view").then((m) => ({ default: m.TestView })),
);
const TaskDetail = lazy(() =>
  import("@/components/tasks/task-detail").then((m) => ({ default: m.TaskDetail })),
);

function LazyPane({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}

/** Task details over the Planning strip. The strip keeps its width. */
function PlanningDetailOverlay({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (!mounted) return null;
  return (
    <div
      data-side-panel
      data-planning-detail
      className={cn(
        "absolute inset-y-0 right-0 z-[70] hidden w-[var(--side-panel-rail,18rem)] translate-x-full transition-transform duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] motion-reduce:transition-none md:block",
        shown && "translate-x-0",
      )}
    >
      <div className="h-full min-h-0 bg-[var(--app-elevated)] shadow-[var(--app-shadow-panel)] [&_[data-detail-panel]]:md:w-full">
        {children}
      </div>
    </div>
  );
}

import { cn } from "@/lib/utils";
import {
  SIDEBAR_RAIL_BASE_REM,
  SIDEBAR_RAIL_MAX_REM,
  SIDE_PANEL_RAIL_BASE_REM,
  SIDE_PANEL_RAIL_MAX_REM,
  canonicalNavView,
  type ViewType,
} from "@/lib/types";

function useWorkspaceRefresh(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let unlisten: (() => void) | undefined;
    let timer = 0;
    let closed = false;
    void onWorkspaceSettled((path) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const decision = considerSettledPath(path);
        if (decision !== "reload") return;
        beginApplyingFromDisk();
        beginExternalEdit(path);
        allowAppDataWrites(false);
        void useStore.persist.rehydrate()?.finally(() => {
          endExternalEdit(path);
          endApplyingFromDisk();
          if (!closed) allowAppDataWrites(true);
        });
      }, 40);
    }).then((stop) => {
      if (closed) stop();
      else unlisten = stop;
    });
    return () => {
      closed = true;
      window.clearTimeout(timer);
      unlisten?.();
    };
  }, [ready]);
}

export function App() {
  const hydrated = useStoreHydration();
  const view = useStore((s) => s.activeView);
  const projects = useStore((s) => s.projects);
  const boundSourcePathsSig = useStore((s) =>
    s.projects
      .map((p) => p.sourcePath?.trim() ?? "")
      .filter((p) => p.length > 0 && !isOutlineJsonPath(p))
      .join("\0"),
  );
  const theme = useStore((s) => s.settings.theme);
  const accent = useStore((s) => s.settings.accent);
  const customAccent = useStore((s) => s.settings.customAccent);
  const tintStrength = useStore((s) => s.settings.tintStrength ?? 28);
  const brightness = useStore((s) => s.settings.brightness ?? 50);
  const glassOpacity = useStore((s) => s.settings.glassOpacity ?? 40);
  const chromeStyle = useStore((s) => s.settings.chromeStyle ?? "sheet");
  const sidebarWidth = useStore((s) => s.settings.sidebarWidth ?? SIDEBAR_RAIL_BASE_REM);
  const sidePanelWidth = useStore((s) => s.settings.sidePanelWidth ?? SIDE_PANEL_RAIL_BASE_REM);
  const updateSettings = useStore((s) => s.updateSettings);
  const selectedTaskId = useStore((s) => s.selectedTaskId);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const calendarDetailOpen = useStore((s) => s.calendarDetailOpen);
  const selectTask = useStore((s) => s.selectTask);
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const closeCalendarDetail = useStore((s) => s.closeCalendarDetail);
  const [storiesOpen, setStoriesOpen] = useState(
    () => typeof window !== "undefined" && window.location.pathname.startsWith("/stories"),
  );
  const pageTone = theme === "light" ? "paper" : "ink";
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.dataset.studio = pageTone;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme !== "light");
  }
  useEditOutlineHotkey();
  useSaveHotkey();
  useUndoHotkey();
  useWorkspaceRefresh(hydrated);

  useEffect(() => {
    if (!hydrated) return;
    const paths = boundSourcePathsSig ? boundSourcePathsSig.split("\0").filter(Boolean) : [];
    void syncWatchedFilePaths(paths);
  }, [hydrated, boundSourcePathsSig]);

  const [graphReady, setGraphReady] = useState(false);
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const arm = () => {
      if (!cancelled) setGraphReady(true);
    };
    if (typeof requestIdleCallback !== "undefined") {
      const id = requestIdleCallback(arm, { timeout: 300 });
      return () => {
        cancelled = true;
        cancelIdleCallback(id);
      };
    }
    const t = window.setTimeout(arm, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [hydrated]);

  useEffect(() => {
    const next = canonicalNavView(view);
    if (next && next !== view) useStore.getState().setView(next);
  }, [view]);

  const [seen, setSeen] = useState(() => new Set<ViewType>([view]));
  useEffect(() => {
    setSeen((prev) => {
      if (prev.has(view)) return prev;
      const next = new Set(prev);
      next.add(view);
      return next;
    });
  }, [view]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme !== "light");
    root.dataset.accent = customAccent ? "custom" : accent;
    root.dataset.chrome = chromeStyle === "classic" ? "classic" : "sheet";
    root.dataset.studio = pageTone;
    root.style.backgroundColor = "";
    root.style.setProperty("--side-panel-rail", `${sidePanelWidth}rem`);
    const glass = Math.max(5, Math.min(100, Math.round(glassOpacity)));
    root.style.setProperty("--app-glass", `${glass}%`);
    root.style.setProperty("--app-glass-border", `${Math.max(18, Math.round(glass * 0.7))}%`);
    root.style.setProperty("--app-glass-soft", `${Math.max(20, Math.round(glass * 0.85))}%`);
    const id = requestAnimationFrame(() => {
      if (isThemeStreaming()) return;
      applyThemeColors({
        theme,
        accent,
        customAccent,
        tintStrength: tintStrength ?? 0,
        brightness: brightness ?? 50,
      });
    });
    return () => cancelAnimationFrame(id);
  }, [theme, accent, customAccent, tintStrength, brightness, glassOpacity, chromeStyle, sidePanelWidth, pageTone]);

  useEffect(() => {
    void registerLocalServiceWorker();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    let cancel = false;
    const seed = async () => {
      if (useStore.getState().projects.length > 0) {
        allowAppDataWrites(true);
        openRequestedView();
        return;
      }
      if (seedBrowserWorkspace()) {
        openRequestedView();
        allowAppDataWrites(true);
        useStore.setState((state) => ({ sidebarOpen: state.sidebarOpen }));
        return;
      }
      allowAppDataWrites(false);
      try {
        const snapshot = await workspaceSnapshot();
        for (const example of snapshot.examples) {
          if (cancel) return;
          const text = await readTextFile(example.path);
          const parsed = parseSaveText(text);
          if (!parsed.ok) continue;
          if (parsed.data && (parsed.data as { format?: string }).format === "bpstories-timeline") continue;
          const imported = useStore.getState().importSave(parsed.data, { prefer: "project" });
          if (imported.kind === "outline" && imported.projectId) {
            const directory = await import("@tauri-apps/api/core").then((mod) =>
              mod.invoke<string>("workspace_directory"),
            );
            const stem = example.fileName.replace(/\.md$/i, "");
            useStore.getState().updateProject(imported.projectId, {
              sourcePath: `${directory}/projects/${stem}.md`,
            });
            useStore.getState().setProjectLayerOn(imported.projectId, true);
          }
        }
        const engine = useStore.getState().projects.find((project) =>
          (project.sourcePath ?? "").includes("engine-direction"),
        );
        if (engine) useStore.getState().setActiveProject(engine.id);
      } catch (error) {
        console.error(error);
      } finally {
        if (!cancel) {
          openRequestedView();
          allowAppDataWrites(true);
          useStore.setState((state) => ({ sidebarOpen: state.sidebarOpen }));
        }
      }
    };
    void seed();
    return () => {
      cancel = true;
    };
  }, [hydrated]);

  useEffect(() => {
    const open = (event: Event) => {
      event.preventDefault();
      if (window.location.pathname !== "/stories") {
        window.history.pushState({}, "", "/stories");
      }
      setStoriesOpen(true);
    };
    const close = (event: Event) => {
      event.preventDefault();
      if (window.location.pathname !== "/") {
        window.history.pushState({}, "", "/");
      }
      setStoriesOpen(false);
    };
    const onPop = () => setStoriesOpen(window.location.pathname.startsWith("/stories"));
    window.addEventListener("projentic-open-stories", open);
    window.addEventListener("projentic-close-stories", close);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("projentic-open-stories", open);
      window.removeEventListener("projentic-close-stories", close);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  if (!hydrated) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted-foreground">
        <p className="text-sm">Loading…</p>
      </div>
    );
  }

  if (storiesOpen) {
    return (
      <TooltipProvider delayDuration={300}>
        <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
          <StoriesShell />
        </div>
      </TooltipProvider>
    );
  }

  const noProjects = projects.length === 0;

  const pane = (id: ViewType, node: ReactNode) =>
    id === view || seen.has(id) ? (
      <div
        className={cn(
          "min-h-0 min-w-0 flex-1 flex-col overflow-hidden pt-[var(--top-overlay-h)]",
          view === id ? "flex" : "hidden",
        )}
      >
        {node}
      </div>
    ) : null;

  const showDetail =
    !noProjects &&
    (selectedTaskIds.length > 0 || !!selectedTaskId) &&
    view !== "notes" &&
    view !== "settings" &&
    view !== "gallery" &&
    view !== "agent-jobs" &&
    view !== "checklists" &&
    view !== "test" &&
    ((view !== "calendar" && view !== "deps") || calendarDetailOpen);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <div className="flex min-h-0 flex-1 pt-[var(--grok-banner-h,0px)]">
          <div className="md:hidden">
            <Sidebar />
          </div>
          <ResizableRails
            left={{
              desktopOnly: true,
              spec: { id: "sidebar", baseRem: SIDEBAR_RAIL_BASE_REM, maxRem: SIDEBAR_RAIL_MAX_REM },
              widthRem: sidebarWidth,
              onWidthRem: (rem) => updateSettings({ sidebarWidth: rem }),
              children: <Sidebar />,
            }}
            overlay={<Topbar railOpen={showDetail} />}
            main={
              <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <div className="flex min-h-0 flex-1 overflow-hidden">
                  <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
                    {noProjects && view !== "settings" && view !== "test" ? (
                      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pt-[var(--top-overlay-h)]">
                        <EmptyProjectsState />
                      </div>
                    ) : (
                      <>
                        {pane("list", <TaskList />)}
                        {pane("planning", <LazyPane><PlanningView /></LazyPane>)}
                        {pane("kanban", <LazyPane><KanbanView /></LazyPane>)}
                        {pane(
                          "graph",
                          graphReady ? (
                            <LazyPane>
                              <GraphView active={view === "graph"} />
                            </LazyPane>
                          ) : null,
                        )}
                        {pane("deps", <LazyPane><DepsView /></LazyPane>)}
                        {pane("checklists", <LazyPane><ChecklistsView /></LazyPane>)}
                        {pane("calendar", <LazyPane><CalendarView /></LazyPane>)}
                        {pane("notes", <LazyPane><NotesView /></LazyPane>)}
                        {pane("gallery", <LazyPane><GalleryView /></LazyPane>)}
                        {pane("agent-jobs", <LazyPane><AgentJobsView /></LazyPane>)}
                        {pane("settings", <LazyPane><SettingsView /></LazyPane>)}
                        {pane("test", <LazyPane><TestView /></LazyPane>)}
                      </>
                    )}
                    <PlanningDetailOverlay open={showDetail && view === "planning"}>
                      <LazyPane>
                        <TaskDetail />
                      </LazyPane>
                    </PlanningDetailOverlay>
                  </main>
                  <BotsDock />
                  {showDetail && (
                    <BottomSheet
                      className="z-[70]"
                      label="Task details"
                      onClose={() => {
                        closeCalendarDetail();
                        clearTaskSelection();
                        selectTask(null);
                      }}
                    >
                      <LazyPane>
                        <TaskDetail />
                      </LazyPane>
                    </BottomSheet>
                  )}
                </div>
              </div>
            }
            right={{
              open: showDetail && view !== "planning",
              spec: { id: "side-panel", baseRem: SIDE_PANEL_RAIL_BASE_REM, maxRem: SIDE_PANEL_RAIL_MAX_REM },
              widthRem: sidePanelWidth,
              onWidthRem: (rem) => updateSettings({ sidePanelWidth: rem }),
              children: (
                <div data-side-panel className="relative z-[70] h-full min-h-0 [&_[data-detail-panel]]:md:w-full">
                  <LazyPane>
                    <TaskDetail />
                  </LazyPane>
                </div>
              ),
            }}
          />
        </div>
        <UncompleteWarningDialog />
        <OutsideChangeDialog />
        <SharedEditOutlineDialog />
        <Toaster theme={theme} position="bottom-right" toastOptions={{ className: "border-border bg-card text-foreground" }} />
      </div>
    </TooltipProvider>
  );
}
