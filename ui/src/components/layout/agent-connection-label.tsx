import { useStore } from "@/lib/store";
import { useAgentConnection } from "@/lib/agent-connection";

/** Tiny "connected" line for the Agent jobs header. Renders nothing when not connected. */
export function AgentConnectionLabel() {
  const view = useStore((s) => s.activeView);
  const status = useAgentConnection((s) => s.status);
  const disconnect = useAgentConnection((s) => s.disconnect);
  if (view !== "agent-jobs" || !status?.connected) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
      <span>Connected to {status.name}</span>
      <button
        type="button"
        onClick={() => void disconnect()}
        className="underline-offset-2 hover:text-foreground hover:underline"
      >
        Disconnect
      </button>
    </div>
  );
}
