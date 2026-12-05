import { lazy, Suspense, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ResizableRails } from "@/components/ui/resizable-rails";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { TaskList } from "@/components/tasks/task-list";
import { TaskDetail } from "@/components/tasks/task-detail";
import { UncompleteWarningDialog } from "@/components/uncomplete-warning-dialog";
import { applyThemeColors } from "@/lib/color";
import { useStore } from "@/lib/store";
import { SIDEBAR_RAIL_BASE_REM, SIDEBAR_RAIL_MAX_REM, SIDE_PANEL_RAIL_BASE_REM, SIDE_PANEL_RAIL_MAX_REM, type ViewType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { onProjectSettled, openOutline, saveOutline, workspaceSnapshot } from "./api";
import { applyRustOutline, storeToRustOutline } from "./bridge";

const KanbanView = lazy(() => import("@/components/views/kanban-view").then((m) => ({ default: m.KanbanView })));
const GraphView = lazy(() => import("@/components/views/graph-view").then((m) => ({ default: m.GraphView })));
const ChecklistsView = lazy(() => import("@/components/views/checklists-view").then((m) => ({ default: m.ChecklistsView })));
const CalendarView = lazy(() => import("@/components/views/calendar-view").then((m) => ({ default: m.CalendarView })));
const NotesView = lazy(() => import("@/components/views/notes-view").then((m) => ({ default: m.NotesView })));

export function App() {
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
  const [path, setPath] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme === "dark");
    root.dataset.accent = customAccent ? "custom" : accent;
    root.dataset.chrome = chromeStyle === "classic" ? "classic" : "sheet";
    root.style.setProperty("--side-panel-rail", `${sidePanelWidth}rem`);
    applyThemeColors({
      theme,
      accent,
      customAccent,
      tintStrength: tintStrength ?? 28,
      brightness: brightness ?? 50,
    });
  }, [theme, accent, customAccent, tintStrength, brightness, chromeStyle, sidePanelWidth]);

  useEffect(() => {
    let cancel = false;
    workspaceSnapshot()
      .then(async (snapshot) => {
        if (cancel || !snapshot.suggestedPath) {
          setReady(true);
          return;
        }
        const opened = await openOutline(snapshot.suggestedPath);
        if (cancel) return;
        applyRustOutline(opened.outline, opened.path);
        setPath(opened.path);
        setReady(true);
      })
      .catch((caught) => {
        if (!cancel) setError(caught instanceof Error ? caught.message : String(caught));
        setReady(true);
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!path) return;
    let timer = 0;
    const stop = useStore.subscribe((state, previous) => {
      if (state.diskRevision === previous.diskRevision) return;
      window.clearTimeout(timer);
      const revision = state.diskRevision;
      const savingPath = path;
      timer = window.setTimeout(() => {
        void saveOutline(savingPath, storeToRustOutline()).catch((caught) => {
          setError(caught instanceof Error ? caught.message : String(caught));
        });
        void revision;
      }, 350);
    });
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [path]);

  useEffect(() => {
    const pending = onProjectSettled((event) => {
      if (event.path !== path) return;
      applyRustOutline(event.outline, event.path);
    });
    return () => {
      void pending.then((unlisten) => unlisten());
    };
  }, [path]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      const views: ViewType[] = ["list", "kanban", "graph", "checklists", "calendar", "notes"];
      const index = Number(event.key) - 1;
      if (index >= 0 && index < views.length) useStore.getState().setView(views[index]!);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!ready) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted-foreground">
        <p className="text-sm">Loading…</p>
      </div>
    );
  }

  const showDetail = projects.length > 0 && !!selectedTaskId && view !== "notes" && view !== "checklists";
  const pane = (id: ViewType, node: React.ReactNode) => (
    <div className={cn("min-h-0 min-w-0 flex-1 flex-col overflow-hidden", view === id ? "flex" : "hidden")}>{node}</div>
  );

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        {error ? <p className="bg-destructive/15 px-3 py-1 text-xs text-destructive">{error}</p> : null}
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
                    {pane("checklists", <Suspense fallback={null}><ChecklistsView /></Suspense>)}
                    {pane("calendar", <Suspense fallback={null}><CalendarView /></Suspense>)}
                    {pane("notes", <Suspense fallback={null}><NotesView /></Suspense>)}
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
      </div>
    </TooltipProvider>
  );
}
