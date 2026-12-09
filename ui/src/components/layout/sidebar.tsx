import {
  Bot,
  Download,
  FolderKanban,
  Link2,
  CheckSquare,
  GitBranch,
  Layers,
  PanelTop,
  BookOpen,
  NotebookPen,
  Settings,
} from "lucide-react";
import { useMemo, useState } from "react";
import { ProjectSwitcher } from "./project-switcher";
import { GlobalSearch } from "./global-search";
import { AppSidebar } from "./app-sidebar";
import { SidebarTree, useStoredExpanded, type SidebarTreeItem } from "./sidebar-tree";
import {
  GRAPH_TREE_STORAGE_KEY,
  buildGraphSidebarTree,
  type SidebarTreeNode,
} from "@/lib/sidebar-tree";
import {
  getGraphFocus,
  getGraphGroupFocus,
  setGraphFocus,
  setGraphGroupFocus,
  useGraphFocus,
  useGraphGroupFocus,
} from "@/components/views/graph-focus";
import { ExportProjectDialog } from "@/components/export-project-dialog";
import { useStore } from "@/lib/store";
import { useLayerTasks } from "@/lib/selectors";
import { progressStats } from "@/lib/ai-helpers";
import { Progress } from "@/components/ui/progress";
import type { ViewType } from "@/lib/types";
import { mergeNavOrder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { preloadView } from "@/components/layout/view-preload";

const NAV: { id: ViewType; label: string; icon: React.ElementType }[] = [
  { id: "list", label: "Outline", icon: CheckSquare },
  { id: "planning", label: "Planning", icon: PanelTop },
  { id: "graph", label: "Graph", icon: GitBranch },
  { id: "deps", label: "Relationships", icon: Link2 },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "agent-jobs", label: "Agent jobs", icon: Bot },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "test", label: "Test", icon: BookOpen },
];

function mapGraphTreeItems(nodes: SidebarTreeNode[]): SidebarTreeItem[] {
  return nodes.map((n) => ({
    id: n.id,
    label: n.label,
    icon: n.kind === "project" ? FolderKanban : Layers,
    color: n.color,
    children: mapGraphTreeItems(n.children),
  }));
}

/** Leave a group/ego slice so the mounted graph can show every project box. No-op when already there. */
function revealGraphOverview() {
  const s = useStore.getState();
  if (s.graphScopeGroupId) s.setGraphScopeGroupId(null);
  else if (s.graphEgoTaskId) s.setGraphEgoTaskId(null);
  if (!s.graphShowAll) s.setGraphShowAll(true);
}

function GraphNavTree({ onNavigate }: { onNavigate: () => void }) {
  const view = useStore((s) => s.activeView);
  const egoId = useStore((s) => s.graphEgoTaskId);
  const focusId = useGraphFocus();
  const groupFocusId = useGraphGroupFocus();
  const projects = useStore((s) => s.projects);
  const groups = useStore((s) => s.groups);
  const folders = useStore((s) => s.layerFolders ?? []);
  const setView = useStore((s) => s.setView);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const { expanded, toggle } = useStoredExpanded(GRAPH_TREE_STORAGE_KEY);

  const nodes = useMemo(
    () => buildGraphSidebarTree(projects, groups, folders),
    [projects, groups, folders],
  );
  const byId = useMemo(() => {
    const map = new Map<string, SidebarTreeNode>();
    const walk = (n: SidebarTreeNode) => {
      map.set(n.id, n);
      for (const c of n.children) walk(c);
    };
    for (const n of nodes) walk(n);
    return map;
  }, [nodes]);

  const closeMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  return (
    <SidebarTree
      root={{ id: "graph", label: "Graph", icon: GitBranch }}
      items={mapGraphTreeItems(nodes)}
      expanded={expanded}
      onToggle={toggle}
      activeId={view === "graph" ? (groupFocusId ?? focusId) : null}
      rootActive={view === "graph" && !focusId && !groupFocusId && !egoId}
      onSelectRoot={() => {
        setGraphFocus(null);
        setGraphGroupFocus(null);
        revealGraphOverview();
        onNavigate();
      }}
      onSelect={(id) => {
        const node = byId.get(id);
        if (!node) return;
        if (node.kind === "project") {
          // Focus only. setActiveProject swaps settings and remounts the layout.
          setGraphGroupFocus(null);
          setGraphFocus(getGraphFocus() === node.id ? null : node.id);
          revealGraphOverview();
          setView("graph");
        } else {
          // Same mounted graph as a project focus. openGroupGraph switches
          // to a group layer and clears the sim, layout, zoom, and z-order.
          setGraphFocus(null);
          setGraphGroupFocus(getGraphGroupFocus() === node.id ? null : node.id);
          revealGraphOverview();
          setView("graph");
        }
        closeMobile();
      }}
    />
  );
}

function footerBtnClass(active: boolean) {
  return cn(
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm",
    active
      ? "bg-secondary font-medium text-foreground"
      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
  );
}

export function Sidebar() {
  const view = useStore((s) => s.activeView);
  const setView = useStore((s) => s.setView);
  const theme = useStore((s) => s.settings.theme);
  const setTheme = useStore((s) => s.setTheme);
  const projectId = useStore((s) => s.activeProjectId);
  const navOrder = useStore((s) => s.settings.navOrder);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const allTasks = useLayerTasks();
  const deletedTasks = useStore((s) => s.deletedTasks);
  const deletedCount = deletedTasks.filter((t) =>
    allTasks.some((x) => x.projectId === t.projectId) || t.projectId === projectId,
  ).length;
  const stats = progressStats(allTasks, deletedCount);
  const [exportOpen, setExportOpen] = useState(false);
  const navItems = mergeNavOrder(navOrder)
    .filter((id) => id !== "settings")
    .map((id) => NAV.find((n) => n.id === id))
    .filter(Boolean) as typeof NAV;

  const closeMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  return (
    <AppSidebar
      items={navItems}
      activeId={view}
      onNavigate={setView}
      onIntent={preloadView}
      renderItem={(item, ctx) =>
        item.id === "graph" ? <GraphNavTree onNavigate={ctx.onNavigate} /> : undefined
      }
      extras={
        <>
          <div className="px-3 pb-3">
            <GlobalSearch />
          </div>
          <div className="px-3 pb-2">
            <ProjectSwitcher />
          </div>
          <div className="mx-3 mb-3 rounded-xl border border-border bg-card p-3">
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Progress
              </span>
              <span className="tabular text-xs font-medium text-foreground">
                {stats.pct}%
              </span>
            </div>
            <Progress value={stats.pct} />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              <span className="tabular">{stats.completed}</span> of{" "}
              <span className="tabular">{stats.total}</span> done
              {stats.deleted > 0 && (
                <>
                  {" "}
                  · <span className="tabular">{stats.deleted}</span> deleted
                </>
              )}
            </p>
          </div>
        </>
      }
      footer={
        <div className="space-y-0.5">
          <div
            className="mb-2 grid grid-cols-2 rounded-md border border-border p-0.5"
            role="group"
            aria-label="Page color"
          >
            {(
              [
                ["dark", "Ink"],
                ["light", "Paper"],
              ] as const
            ).map(([id, label]) => {
              const on = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTheme(id)}
                  className={cn(
                    "h-7 rounded-[4px] text-xs transition-[background-color,color] duration-300 ease-out",
                    on
                      ? "bg-primary font-medium text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setView("settings");
              closeMobile();
            }}
            onPointerEnter={() => preloadView("settings")}
            onFocus={() => preloadView("settings")}
            className={footerBtnClass(view === "settings")}
          >
            <Settings className="h-4 w-4 shrink-0 opacity-80" />
            Settings
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            disabled={!projectId}
            className={footerBtnClass(false)}
          >
            <Download className="h-4 w-4 shrink-0 opacity-80" />
            Export project
          </button>
          <ExportProjectDialog
            open={exportOpen}
            onOpenChange={setExportOpen}
            projectId={projectId}
          />
        </div>
      }
    />
  );
}