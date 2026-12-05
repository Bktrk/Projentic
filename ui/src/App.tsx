import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ResizableRails } from "@/components/ui/resizable-rails";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { TaskList } from "@/components/tasks/task-list";
import { TaskDetail } from "@/components/tasks/task-detail";
import { UncompleteWarningDialog } from "@/components/uncomplete-warning-dialog";
import { SharedEditOutlineDialog, useEditOutlineHotkey } from "@/components/edit-panels-dialog";
import { StoriesShell } from "@/components/stories/stories-shell";
import { applyThemeColors } from "@/lib/color";
import { useStore } from "@/lib/store";
import { useStoreHydration } from "@/lib/use-store-hydration";
import { allowAppDataWrites } from "@/lib/desktop-storage";
import { parseSaveText } from "@/lib/save-io";
import { readTextFile } from "@/lib/local-files";
import {
  SIDEBAR_RAIL_BASE_REM,
  SIDEBAR_RAIL_MAX_REM,
  SIDE_PANEL_RAIL_BASE_REM,
  SIDE_PANEL_RAIL_MAX_REM,
  type ViewType,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { onWorkspaceSettled, workspaceSnapshot } from "./api";

const KanbanView = lazy(() => import("@/components/views/kanban-view").then((m) => ({ default: m.KanbanView })));
const GraphView = lazy(() => import("@/components/views/graph-view").then((m) => ({ default: m.GraphView })));
const DepsView = lazy(() => import("@/components/views/deps-view").then((m) => ({ default: m.DepsView })));
const ChecklistsView = lazy(() => import("@/components/views/checklists-view").then((m) => ({ default: m.ChecklistsView })));
const CalendarView = lazy(() => import("@/components/views/calendar-view").then((m) => ({ default: m.CalendarView })));
const NotesView = lazy(() => import("@/components/views/notes-view").then((m) => ({ default: m.NotesView })));
const GalleryView = lazy(() => import("@/components/views/gallery-view").then((m) => ({ default: m.GalleryView })));
const PomodoroView = lazy(() => import("@/components/views/pomodoro-view").then((m) => ({ default: m.PomodoroView })));
const SettingsView = lazy(() => import("@/components/views/settings-view").then((m) => ({ default: m.SettingsView })));

function useWorkspaceRefresh(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let unlisten: (() => void) | undefined;
    let timer = 0;
    let closed = false;
    void onWorkspaceSettled(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        allowAppDataWrites(false);
        void useStore.persist.rehydrate()?.finally(() => {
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
  useEditOutlineHotkey();
  useWorkspaceRefresh(hydrated);
  const view = useStore((s) => s.activeView);
  const projects = useStore((s) => s.projects);
  const theme = useStore((s) => s.settings.theme);
  const accent = useStore((s) => s.settings.accent);
  const customAccent = useStore((s) => s.settings.customAccent);
  const tintStrength = useStore((s) => s.settings.tintStrength);
  const brightness = useStore((s) => s.settings.brightness);
  const chromeStyle = useStore((s) => s.settings.chromeStyle);
  const sidebarWidth = useStore((s) => s.settings.sidebarWidth);
  const sidePanelWidth = useStore((s) => s.settings.sidePanelWidth);
  const updateSettings = useStore((s) => s.updateSettings);
  const selectedTaskId = useStore((s) => s.selectedTaskId);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const [storiesOpen, setStoriesOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme === "dark");
    root.dataset.accent = customAccent ? "custom" : accent;
    root.dataset.chrome = chromeStyle === "classic" ? "classic" : "sheet";
    root.style.setProperty("--side-panel-rail", `${sidePanelWidth}rem`);
    root.style.setProperty("--app-glass", "40%");
    applyThemeColors({
      theme,
      accent,
      customAccent,
      tintStrength: tintStrength ?? 28,
      brightness: brightness ?? 50,
    });
  }, [theme, accent, customAccent, tintStrength, brightness, chromeStyle, sidePanelWidth]);

  useEffect(() => {
    if (!hydrated) return;
    let cancel = false;
    const seed = async () => {
      if (useStore.getState().projects.length > 0) {
        allowAppDataWrites(true);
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
          if (parsed.data && (parsed.data as { format?: string }).format === "bpstories-timeline") {
            continue;
          }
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
      setStoriesOpen(true);
    };
    const close = (event: Event) => {
      event.preventDefault();
      setStoriesOpen(false);
    };
    window.addEventListener("bpp-open-stories", open);
    window.addEventListener("bpp-close-stories", close);
    return () => {
      window.removeEventListener("bpp-open-stories", open);
      window.removeEventListener("bpp-close-stories", close);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      const views: ViewType[] = [
        "list",
        "kanban",
        "graph",
        "deps",
        "checklists",
        "calendar",
        "notes",
        "gallery",
        "pomodoro",
        "settings",
      ];
      const index = Number(event.key) - 1;
      if (index >= 0 && index < views.length) {
        setStoriesOpen(false);
        useStore.getState().setView(views[index]!);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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

  const showDetail =
    projects.length > 0 &&
    (selectedTaskIds.length > 0 || !!selectedTaskId) &&
    view !== "notes" &&
    view !== "settings" &&
    view !== "gallery" &&
    view !== "pomodoro" &&
    view !== "checklists";

  const pane = (id: ViewType, node: ReactNode) => (
    <div className={cn("min-h-0 min-w-0 flex-1 flex-col overflow-hidden", view === id ? "flex" : "hidden")}>{node}</div>
  );

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <div className="flex min-h-0 flex-1">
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
            main={
              <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <Topbar />
                <div className="flex min-h-0 flex-1 overflow-hidden">
                  <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    {pane("list", <TaskList />)}
                    {pane("kanban", <Suspense fallback={null}><KanbanView /></Suspense>)}
                    {pane("graph", <Suspense fallback={null}><GraphView active={view === "graph"} /></Suspense>)}
                    {pane("deps", <Suspense fallback={null}><DepsView /></Suspense>)}
                    {pane("checklists", <Suspense fallback={null}><ChecklistsView /></Suspense>)}
                    {pane("calendar", <Suspense fallback={null}><CalendarView /></Suspense>)}
                    {pane("notes", <Suspense fallback={null}><NotesView /></Suspense>)}
                    {pane("gallery", <Suspense fallback={null}><GalleryView /></Suspense>)}
                    {pane("pomodoro", <Suspense fallback={null}><PomodoroView /></Suspense>)}
                    {pane("settings", <Suspense fallback={null}><SettingsView /></Suspense>)}
                  </main>
                </div>
              </div>
            }
            right={{
              open: showDetail,
              spec: { id: "side-panel", baseRem: SIDE_PANEL_RAIL_BASE_REM, maxRem: SIDE_PANEL_RAIL_MAX_REM },
              widthRem: sidePanelWidth,
              onWidthRem: (rem) => updateSettings({ sidePanelWidth: rem }),
              children: (
                <div data-side-panel className="relative z-[70] h-full min-h-0">
                  <TaskDetail />
                </div>
              ),
            }}
          />
        </div>
        <UncompleteWarningDialog />
        <SharedEditOutlineDialog />
        <Toaster theme={theme} position="bottom-right" toastOptions={{ className: "border-border bg-card text-foreground" }} />
      </div>
    </TooltipProvider>
  );
}
