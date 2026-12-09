import { useEffect } from "react";
import { ArrowUpRight, BookOpen, CalendarRange, Download, Settings } from "lucide-react";
import { useStore } from "@/lib/store";
import { applyThemeColors, isThemeStreaming } from "@/lib/color";
import { applyThemeColorOverrides, studioFromTheme } from "@/mocks/theme-colors";
import { useStoreHydration } from "@/lib/use-store-hydration";
import type { StoriesView } from "@/lib/types";
import {
  SIDEBAR_RAIL_BASE_REM,
  SIDEBAR_RAIL_MAX_REM,
  SIDE_PANEL_RAIL_BASE_REM,
} from "@/lib/types";
import { AppSidebar, type AppNavItem } from "@/components/layout/app-sidebar";
import { AppTopbar } from "@/components/layout/app-topbar";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { Button } from "@/components/ui/button";
import { saveTextLocal } from "@/lib/local-files";
import { storyToMarkdown } from "@/lib/story-md";
import { toast } from "sonner";
import {
  EmptyStoriesState,
  StorySwitcher,
} from "@/components/stories/story-switcher";
import { TimelineView } from "@/components/stories/timeline-view";
import { IndexesView } from "@/components/stories/indexes-view";
import {
  SharedEditTimelineDialog,
  useEditTimelineHotkey,
} from "@/components/stories/edit-timeline-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ResizableRails } from "@/components/ui/resizable-rails";
import { cn } from "@/lib/utils";

const STORY_NAV: AppNavItem<StoriesView>[] = [
  { id: "timeline", label: "Timeline", icon: CalendarRange },
  { id: "indexes", label: "Index", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];

const TITLES: Record<StoriesView, string> = {
  timeline: "Timeline",
  indexes: "Index",
  settings: "Settings",
};

function StoriesSidebar({ view }: { view: StoriesView }) {
  const setStoriesView = useStore((s) => s.setStoriesView);
  const storyId = useStore((s) => s.activeStoryId);
  const stories = useStore((s) => s.stories ?? []);
  const exportStory = useStore((s) => s.exportStory);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);

  const closeMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  const downloadStory = async () => {
    if (!storyId) return;
    const payload = exportStory(storyId);
    const storyName = stories.find((st) => st.id === storyId)?.name ?? "story";
    const safe = storyName.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase();
    try {
      await saveTextLocal(
        `bpstories-timeline-${safe}-${new Date().toISOString().slice(0, 10)}.md`,
        storyToMarkdown(payload),
      );
      toast.success("Story exported");
    } catch (err) {
      if (err instanceof Error && err.message) toast.error(err.message);
    }
  };

  return (
    <AppSidebar
      items={STORY_NAV.filter((n) => n.id !== "settings")}
      activeId={view}
      onNavigate={setStoriesView}
      footer={
        <div className="space-y-2">
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setStoriesView("settings");
                closeMobile();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                view === "settings"
                  ? "bg-secondary font-medium text-foreground"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
              )}
            >
              <Settings className="h-4 w-4 shrink-0 opacity-80" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => void downloadStory()}
              disabled={!storyId}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground disabled:opacity-40"
            >
              <Download className="h-4 w-4 shrink-0 opacity-80" />
              Export
            </button>
          </div>
          <StorySwitcher />
        </div>
      }
    />
  );
}

function StoriesSettings() {
  const setView = useStore((s) => s.setView);
  const storyId = useStore((s) => s.activeStoryId);
  const stories = useStore((s) => s.stories ?? []);
  const exportStory = useStore((s) => s.exportStory);

  const downloadStory = async () => {
    if (!storyId) return;
    const payload = exportStory(storyId);
    const storyName =
      stories.find((st) => st.id === storyId)?.name ?? "story";
    const safe = storyName.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase();
    try {
      await saveTextLocal(
        `bpstories-timeline-${safe}-${new Date().toISOString().slice(0, 10)}.md`,
        storyToMarkdown(payload),
      );
      toast.success("Story exported");
    } catch (err) {
      if (err instanceof Error && err.message) toast.error(err.message);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto overscroll-y-contain">
      <div className="mx-auto max-w-xl space-y-8 p-4 sm:p-6">
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Apps</h2>
          <a
            href="/"
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-secondary/50"
            onClick={(e) => {
              e.preventDefault();
              setView("settings");
              const close = new CustomEvent("projentic-close-stories", { cancelable: true });
              if (!window.dispatchEvent(close)) return;
              window.location.assign("/");
            }}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">Projentic</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Open the systems workspace
              </p>
            </div>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </a>
        </section>
        <AppearanceSettings />
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight">Data</h2>
          <p className="text-xs text-muted-foreground">
            Export this story’s timeline and index.
          </p>
          <Button
            variant="outline"
            onClick={() => void downloadStory()}
            disabled={!storyId}
          >
            <Download className="h-4 w-4" />
            Export
          </Button>
        </section>
      </div>
    </div>
  );
}

export function StoriesShell() {
  const hydrated = useStoreHydration();
  const rawView = useStore((s) => s.storiesView);
  const view: StoriesView =
    rawView === "indexes" || rawView === "settings" ? rawView : "timeline";
  const stories = useStore((s) => s.stories ?? []);
  const storyId = useStore((s) => s.activeStoryId);
  const storyName = stories.find((st) => st.id === storyId)?.name ?? null;
  const theme = useStore((s) => s.settings.theme);
  const accent = useStore((s) => s.settings.accent);
  const customAccent = useStore((s) => s.settings.customAccent);
  const brightness = useStore((s) => s.settings.brightness ?? 50);
  const chromeStyle = useStore((s) => s.settings.chromeStyle ?? "sheet");
  const sidePanelWidth = useStore(
    (s) => s.settings.sidePanelWidth ?? SIDE_PANEL_RAIL_BASE_REM,
  );
  const sidebarWidth = useStore(
    (s) => s.settings.sidebarWidth ?? SIDEBAR_RAIL_BASE_REM,
  );
  const updateSettings = useStore((s) => s.updateSettings);

  useEditTimelineHotkey();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.studio = theme === "light" ? "paper" : "ink";
    root.classList.toggle("dark", theme === "dark");
    root.dataset.accent = customAccent ? "custom" : accent;
    root.dataset.chrome = chromeStyle === "classic" ? "classic" : "sheet";
    root.style.setProperty("--side-panel-rail", `${sidePanelWidth}rem`);
    const id = requestAnimationFrame(() => {
      if (isThemeStreaming()) return;
      applyThemeColors({
        theme,
        accent,
        customAccent,
        tintStrength: 0,
        brightness: brightness ?? 50,
      });
      applyThemeColorOverrides(studioFromTheme(theme));
    });
    return () => cancelAnimationFrame(id);
  }, [theme, accent, customAccent, brightness, chromeStyle, sidePanelWidth]);

  if (!hydrated) {
    return (
      <div className="flex h-dvh items-center justify-center bg-background text-muted-foreground">
        <p className="text-sm">Loading…</p>
      </div>
    );
  }

  const noStories = stories.length === 0;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <div className="flex min-h-0 flex-1 pt-[var(--grok-banner-h,0px)]">
          <div className="md:hidden">
            <StoriesSidebar view={view} />
          </div>
          <ResizableRails
            left={{
              desktopOnly: true,
              spec: {
                id: "stories-sidebar",
                baseRem: SIDEBAR_RAIL_BASE_REM,
                maxRem: SIDEBAR_RAIL_MAX_REM,
              },
              widthRem: sidebarWidth,
              onWidthRem: (rem) => updateSettings({ sidebarWidth: rem }),
              children: <StoriesSidebar view={view} />,
            }}
            main={
              <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <AppTopbar
                  title={TITLES[view]}
                  contextName={view === "settings" ? null : storyName}
                />
                <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                  {view === "settings" ? (
                    <StoriesSettings />
                  ) : noStories || !storyId ? (
                    <EmptyStoriesState />
                  ) : view === "indexes" ? (
                    <IndexesView storyId={storyId} />
                  ) : (
                    <TimelineView storyId={storyId} />
                  )}
                </main>
              </div>
            }
          />
        </div>
        <SharedEditTimelineDialog />
      </div>
    </TooltipProvider>
  );
}
