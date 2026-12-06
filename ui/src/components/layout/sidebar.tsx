import {
  Download,
  Link2,
  CalendarDays,
  CheckSquare,
  GitBranch,
  ImageIcon,
  LayoutGrid,
  ListChecks,
  NotebookPen,
  Settings,
  Timer,
} from "lucide-react";
import { useState } from "react";
import { ProjectSwitcher } from "./project-switcher";
import { GlobalSearch } from "./global-search";
import { AppSidebar } from "./app-sidebar";
import { ExportProjectDialog } from "@/components/export-project-dialog";
import { useStore } from "@/lib/store";
import { useLayerTasks } from "@/lib/selectors";
import { progressStats } from "@/lib/ai-helpers";
import { Progress } from "@/components/ui/progress";
import type { ViewType } from "@/lib/types";
import { mergeNavOrder } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV: { id: ViewType; label: string; icon: React.ElementType }[] = [
  { id: "list", label: "Outline", icon: CheckSquare },
  { id: "kanban", label: "Board", icon: LayoutGrid },
  { id: "graph", label: "Graph", icon: GitBranch },
  { id: "deps", label: "Relationships", icon: Link2 },
  { id: "checklists", label: "Checklists", icon: ListChecks },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "notes", label: "Notes", icon: NotebookPen },
  { id: "gallery", label: "Gallery", icon: ImageIcon },
  { id: "pomodoro", label: "Pomodoro", icon: Timer },
  { id: "settings", label: "Settings", icon: Settings },
];

function footerBtnClass(active: boolean) {
  return cn(
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
    active
      ? "bg-secondary font-medium text-foreground"
      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
  );
}

export function Sidebar() {
  const view = useStore((s) => s.activeView);
  const setView = useStore((s) => s.setView);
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
      title="BPProjects"
      items={navItems}
      activeId={view}
      onNavigate={setView}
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
          <button
            type="button"
            onClick={() => {
              setView("settings");
              closeMobile();
            }}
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