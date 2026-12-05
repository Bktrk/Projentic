import type { ElementType } from "react";
import {
  CalendarDays,
  CheckSquare,
  GitBranch,
  LayoutGrid,
  ListChecks,
  NotebookPen,
} from "lucide-react";
import { AppSidebar } from "./app-sidebar";
import { useStore } from "@/lib/store";
import { useLayerTasks } from "@/lib/selectors";
import { progressStats } from "@/lib/ai-helpers";
import { Progress } from "@/components/ui/progress";
import type { ViewType } from "@/lib/types";

const NAV: { id: ViewType; label: string; icon: ElementType }[] = [
  { id: "list", label: "Outline", icon: CheckSquare },
  { id: "kanban", label: "Board", icon: LayoutGrid },
  { id: "graph", label: "Graph", icon: GitBranch },
  { id: "checklists", label: "Checklists", icon: ListChecks },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "notes", label: "Notes", icon: NotebookPen },
];

export function Sidebar() {
  const view = useStore((s) => s.activeView);
  const setView = useStore((s) => s.setView);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const tasks = useLayerTasks();
  const stats = progressStats(tasks, 0);

  return (
    <AppSidebar
      title="BPProjects"
      items={NAV}
      activeId={view}
      onNavigate={(id) => {
        setView(id);
        if (typeof window !== "undefined" && window.innerWidth < 768) {
          setSidebarOpen(false);
        }
      }}
      footer={
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Done
            </span>
            <span className="tabular text-xs font-medium text-foreground">
              {stats.completed}/{stats.total}
            </span>
          </div>
          <Progress value={stats.total ? (stats.completed / stats.total) * 100 : 0} />
        </div>
      }
    />
  );
}
