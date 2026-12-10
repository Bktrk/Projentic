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
import { applyThemeColors } from "@/lib/color";
import { applyThemeColorOverrides, studioFromTheme } from "@/mocks/theme-colors";
import { getVivid, useVivid } from "@/lib/vivid";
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
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { preloadIdleViews, viewEntry } from "@/components/layout/view-preload";

const TaskDetail = lazy(() =>
  import("@/components/tasks/task-detail").then((m) => ({ default: m.TaskDetail })),
);

function LazyPane({
  children,
  instant = false,
}: {
  children: ReactNode;
  instant?: boolean;
}) {
  return (
    <Suspense fallback={<div className="min-h-0 min-w-0 flex-1" aria-hidden />}>
      <div
        className={
          instant
            ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            : "view-reveal flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        }
      >
        {children}
      </div>
    </Suspense>
  );
}

import {
  SIDEBAR_RAIL_BASE_REM,
  SIDEBAR_RAIL_MAX_REM,
  SIDE_PANEL_RAIL_BASE_REM,
  SIDE_PANEL_RAIL_MAX_REM,
  type ThemeMode,
  type ViewType,
} from "@/lib/types";

/** Renders a preloaded view immediately. Suspends only when the chunk is still in flight. */
function PreloadedView({ id, ...props }: { id: ViewType } & Record<string, unknown>) {
  const entry = viewEntry(id);
  if (entry.status === "pending") throw entry.promise;
  if (entry.status === "error") throw entry.error;
  const Comp = entry.module?.default as ComponentType<Record<string, unknown>>;
  return <Comp {...props} />;
}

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

/**
 * Paint the theme attributes and color variables on <html>. Tone changes go
 * through one view-transition crossfade so the swap is a single GPU blend.
 */
function paintRoot(
  theme: ThemeMode,
  sidePanelWidth: number,
  pageTone: "paper" | "ink",
  animate: boolean,
) {
  const root = document.documentElement;
  const vivid = getVivid();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const toneChanged =
    animate &&
    (root.dataset.theme !== theme ||
      root.dataset.studio !== pageTone ||
      root.dataset.vivid !== (vivid ? "on" : "off"));

  const apply = () => {
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme !== "light");
    root.dataset.accent = "slate";
    root.dataset.chrome = "sheet";
    root.dataset.studio = pageTone;
    root.dataset.vivid = vivid ? "on" : "off";
    root.style.backgroundColor = "";
    root.style.setProperty("--side-panel-rail", `${sidePanelWidth}rem`);
    root.style.removeProperty("--app-glass");
    root.style.removeProperty("--app-glass-border");
    root.style.removeProperty("--app-glass-soft");
    applyThemeColors({
      theme,
      accent: "slate",
      customAccent: null,
      tintStrength: 0,
      brightness: 50,
    });
    applyThemeColorOverrides(studioFromTheme(theme));
  };

  const start = document.startViewTransition?.bind(document);
  if (toneChanged && !reduce && !document.hidden && start) {
    try {
      start(() => {
        // Final colors in the snapshot. The stylesheet variable transition
        // would otherwise hold the old color for the new frame.
        root.style.setProperty("transition", "none", "important");
        apply();
        void root.offsetWidth;
        root.style.removeProperty("transition");
      });
    } catch {
      apply();
    }
  } else {
    apply();
  }
}

/**
 * Repaints the root when Vivid dark flips. Lives in its own leaf so the
 * toggle does not re-render the whole app shell.
 */
function VividRootSync() {
  const vivid = useVivid();
  const theme = useStore((s) => s.settings.theme);
  const sidePanelWidth = useStore((s) => s.settings.sidePanelWidth ?? SIDE_PANEL_RAIL_BASE_REM);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    paintRoot(theme, sidePanelWidth, theme === "light" ? "paper" : "ink", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vivid]);
  return null;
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
  useEditOutlineHotkey();
  useSaveHotkey();
  useUndoHotkey();
  useWorkspaceRefresh(hydrated);

  useEffect(() => {
    if (!hydrated) return;
    const paths = boundSourcePathsSig ? boundSourcePathsSig.split("\0").filter(Boolean) : [];
    void syncWatchedFilePaths(paths);
  }, [hydrated, boundSourcePathsSig]);

  useEffect(() => {
    if (!hydrated) return;
    const arm = () => preloadIdleViews();
    if (typeof requestIdleCallback !== "undefined") {
      const id = requestIdleCallback(arm, { timeout: 400 });
      return () => cancelIdleCallback(id);
    }
    const t = window.setTimeout(arm, 200);
    return () => window.clearTimeout(t);
  }, [hydrated]);

  const [seen, setSeen] = useState(() => new Set<ViewType>([view]));
  useEffect(() => {
    setSeen((prev) => {
      if (prev.has(view)) return prev;
      const next = new Set(prev);
      next.add(view);
      return next;
    });
  }, [view]);

  const themePainted = useRef(false);
  useLayoutEffect(() => {
    paintRoot(theme, sidePanelWidth, pageTone, themePainted.current);
    themePainted.current = true;
  }, [theme, sidePanelWidth, pageTone]);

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
      <div className="view-pane" data-active={view === id ? "true" : "false"} inert={view === id ? undefined : true}>
        {node}
      </div>
    ) : null;

  const showDetail =
    !noProjects &&
    (selectedTaskIds.length > 0 || !!selectedTaskId) &&
    view !== "notes" &&
    view !== "settings" &&
    view !== "agent-jobs" &&
    view !== "checklists" &&
    view !== "test" &&
    ((view !== "calendar" && view !== "deps") || calendarDetailOpen);

  return (
    <TooltipProvider delayDuration={300}>
      <VividRootSync />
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
                  <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    {noProjects && view !== "settings" && view !== "test" ? (
                      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pt-[var(--top-overlay-h)]">
                        <EmptyProjectsState />
                      </div>
                    ) : (
                      <div className="view-stage">
                        {pane("list", <TaskList />)}
                        {pane("planning", <LazyPane instant><PreloadedView id="planning" /></LazyPane>)}
                        {pane(
                          "graph",
                          <LazyPane instant>
                            <PreloadedView id="graph" active={view === "graph"} />
                          </LazyPane>,
                        )}
                        {pane("deps", <LazyPane instant><PreloadedView id="deps" /></LazyPane>)}
                        {pane("notes", <LazyPane instant><PreloadedView id="notes" /></LazyPane>)}
                        {pane("agent-jobs", <LazyPane instant><PreloadedView id="agent-jobs" /></LazyPane>)}
                        {pane("settings", <LazyPane instant><PreloadedView id="settings" /></LazyPane>)}
                        {pane("test", <LazyPane instant><PreloadedView id="test" /></LazyPane>)}
                      </div>
                    )}
                  </main>
                  <BotsDock />
                  <BottomSheet
                    open={showDetail}
                    className="z-[70]"
                    label="Step details"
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
                </div>
              </div>
            }
            right={{
              open: showDetail,
              spec: { id: "side-panel", baseRem: SIDE_PANEL_RAIL_BASE_REM, maxRem: SIDE_PANEL_RAIL_MAX_REM },
              widthRem: sidePanelWidth,
              onWidthRem: (rem) => updateSettings({ sidePanelWidth: rem }),
              children: (
                <div data-side-panel className="relative z-[70] flex h-full min-h-0 flex-col [&_[data-detail-panel]]:md:w-full">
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
