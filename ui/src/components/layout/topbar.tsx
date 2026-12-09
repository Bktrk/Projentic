import { useLayoutEffect, useState } from "react";
import { Bot, Plus } from "lucide-react";
import { useStore } from "@/lib/store";
import { useActiveProject, useOnLayerProjects, useProjectGroups } from "@/lib/selectors";
import { projectColor } from "@/lib/types";
import { ProjectChoiceLabel } from "@/components/ui/project-choice";
import { Button } from "@/components/ui/button";
import { AppTopbar } from "@/components/layout/app-topbar";
import { ReportButton } from "@/components/report-dialog";
import { AgentConnectionLabel } from "@/components/layout/agent-connection-label";
import { isBotsOpen, useBotsDock } from "@/lib/bots-dock";
import { topbarActionsOffsetPx } from "@/lib/topbar-offset";

function useRailActionsOffsetPx(open: boolean): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const md = window.matchMedia("(min-width: 768px)").matches;
      const el = document.querySelector("[data-side-panel]");
      setWidth(md && el ? el.getBoundingClientRect().width : 0);
    };
    measure();
    const el = document.querySelector("[data-side-panel]");
    const ro = el ? new ResizeObserver(measure) : null;
    if (el) ro?.observe(el);
    const mq = window.matchMedia("(min-width: 768px)");
    mq.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      mq.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
    };
  }, [open]);
  return topbarActionsOffsetPx(open, width);
}

export function Topbar({ railOpen = false }: { railOpen?: boolean }) {
  const view = useStore((s) => s.activeView);
  const project = useActiveProject();
  const layerProjects = useOnLayerProjects();
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const layerTitle =
    layerProjects.length > 0 ? (
      <>
        {layerProjects.map((p, i) => (
          <span key={p.id} className="inline-flex min-w-0 items-center gap-2">
            {i > 0 ? <span className="text-muted-foreground">,</span> : null}
            <ProjectChoiceLabel name={p.name} color={projectColor(p, layerFolders)} />
          </span>
        ))}
      </>
    ) : (
      project?.name
    );
  const projectId = useStore((s) => s.activeProjectId);
  const createTask = useStore((s) => s.createTask);
  const createNote = useStore((s) => s.createNote);
  const requestGroupNudge = useStore((s) => s.requestGroupNudge);
  const groups = useProjectGroups(projectId);
  const botsOpen = useBotsDock(isBotsOpen);
  const toggleBots = useBotsDock((s) => s.toggle);
  const actionsOffsetPx = useRailActionsOffsetPx(railOpen);

  return (
    <AppTopbar overlay title={layerTitle || project?.name} actionsOffsetPx={actionsOffsetPx}>
      <AgentConnectionLabel />
      <ReportButton />
      {view !== "agent-jobs" && (
        <Button
          variant={botsOpen ? "secondary" : "ghost"}
          size="icon-sm"
          onClick={toggleBots}
          aria-pressed={botsOpen}
          aria-label="Bots panel"
          title="Bots panel (Tab)"
        >
          <Bot className="h-4 w-4" />
        </Button>
      )}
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
          <span className="hidden sm:inline">Step</span>
        </Button>
      )}
    </AppTopbar>
  );
}
