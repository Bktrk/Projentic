import { Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActiveProject, useProjectGroups } from "@/lib/selectors";
import { Button } from "@/components/ui/button";
import { AppTopbar } from "@/components/layout/app-topbar";
import { AgentConnectionLabel } from "@/components/layout/agent-connection-label";
import type { ViewType } from "@/lib/types";

const TITLES: Record<ViewType, string> = {
  list: "Outline",
  kanban: "Board",
  graph: "Graph",
  deps: "Relationships",
  checklists: "Checklists",
  calendar: "Calendar",
  notes: "Notes",
  gallery: "Gallery",
  "agent-jobs": "Agent jobs",
  settings: "Settings",
};

export function Topbar() {
  const view = useStore((s) => s.activeView);
  const project = useActiveProject();
  const projectId = useStore((s) => s.activeProjectId);
  const createTask = useStore((s) => s.createTask);
  const createNote = useStore((s) => s.createNote);
  const requestGroupNudge = useStore((s) => s.requestGroupNudge);
  const groups = useProjectGroups(projectId);

  return (
    <AppTopbar title={TITLES[view] ?? "Outline"} contextName={project?.name}>
      <AgentConnectionLabel />
      {projectId && view === "notes" && (
        <Button size="sm" onClick={() => createNote(projectId)}>
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Note</span>
        </Button>
      )}
      {projectId && view === "graph" && (
        <Button
          size="sm"
          onClick={() => {
            if (!groups.length) requestGroupNudge();
            else createTask(projectId, { name: "Untitled" });
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Task</span>
        </Button>
      )}
    </AppTopbar>
  );
}
