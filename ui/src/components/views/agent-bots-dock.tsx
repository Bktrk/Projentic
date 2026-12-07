import { useEffect } from "react";
import { DetailPanel } from "@/components/ui/detail-panel";
import { isTypingTarget, shouldToggleBotsOnTab } from "@/lib/agent-chat";
import { startAgentLiveUpdates, useAgentConnection } from "@/lib/agent-connection";
import { useBotsDock } from "@/lib/bots-dock";
import { useStore } from "@/lib/store";
import { BotsPanel } from "./agent-bots-panel";
import { BotDropDialog } from "./agent-chat-dialogs";
import { BotDragLayer } from "./bot-drag-layer";

const RAIL_WIDTH = "var(--side-panel-rail, 22rem)";

/**
 * The bots panel docked on the right of any main view. Open state is the stored
 * toggle; the width eases open and closed. The full-page bots view hides it.
 * The drag ghost and drop popup live here so a bot card can be dragged from the dock.
 */
export function BotsDock() {
  const open = useBotsDock((s) => s.open);
  const fullView = useStore((s) => s.activeView === "agent-jobs");
  const refresh = useAgentConnection((s) => s.refresh);
  const shown = open && !fullView;

  useEffect(() => startAgentLiveUpdates(), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (
        !shouldToggleBotsOnTab({
          key: e.key,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          isComposing: e.isComposing,
          fullViewActive: fullView,
          typingTarget: isTypingTarget(e.target),
          dialogOpen: !!document.querySelector('[role="dialog"]'),
        })
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      useBotsDock.getState().toggle();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [fullView]);

  return (
    <>
      <div
        aria-hidden={!shown}
        inert={!shown}
        className="hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out md:block"
        style={{ width: shown ? RAIL_WIDTH : 0 }}
      >
        <div className="h-full" style={{ width: RAIL_WIDTH }}>
          <DetailPanel>
            <BotsPanel />
          </DetailPanel>
        </div>
      </div>
      <BotDragLayer />
      <BotDropDialog />
    </>
  );
}
