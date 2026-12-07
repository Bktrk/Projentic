import { useStore } from "@/lib/store";
import { useAgentConnection } from "@/lib/agent-connection";

/** Tiny "N bots connected" line for the Agent jobs header. Renders nothing with no bots. */
export function AgentConnectionLabel() {
  const view = useStore((s) => s.activeView);
  const count = useAgentConnection((s) => s.connections?.length ?? 0);
  if (view !== "agent-jobs" || count === 0) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
      <span>{count === 1 ? "1 bot connected" : `${count} bots connected`}</span>
    </div>
  );
}
