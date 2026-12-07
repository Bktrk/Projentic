import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { DetailPanel } from "@/components/ui/detail-panel";
import { useStore } from "@/lib/store";
import { isTypingTarget, shouldOpenSendOnTab } from "@/lib/agent-chat";
import { startAgentLiveUpdates, useAgentConnection, useSelectedBot } from "@/lib/agent-connection";
import { graphEaseDt, graphEaseK } from "@/lib/graph-ease";
import { AgentBotsPanel } from "./agent-bots-panel";
import { BotDropDialog } from "./agent-chat-dialogs";
import { BotDragLayer } from "./bot-drag-layer";
import { GraphView } from "./graph-view";
import { KanbanView } from "./kanban-view";
import { ConnectAgentPanel } from "./connect-bot-form";

const TOOLBAR_HEIGHT_KEY = "projentic.agentJobs.toolbarHeight";
const TOOLBAR_MAX_FRACTION = 0.5;
const TOOLBAR_DEFAULT_FRACTION = 0.35;
const TOOLBAR_EASE_TAU = 0.05;
const TOOLBAR_SETTLE_PX = 0.4;

/**
 * Bottom toolbar with a drag handle on its top edge. Height runs from the
 * resting toolbar height up to half the window. The pointer only sets a
 * target; a rAF loop eases the real height toward it, so it never jumps.
 */
function ResizableToolbar() {
  const bar = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const state = useRef({ current: 0, target: 0, last: 0, raf: 0, startY: 0, startH: 0, dragging: false });

  const limits = () => ({
    min: probe.current?.offsetHeight || 40,
    max: Math.max(probe.current?.offsetHeight || 40, window.innerHeight * TOOLBAR_MAX_FRACTION),
  });
  const clamp = (h: number) => {
    const { min, max } = limits();
    return Math.max(min, Math.min(max, h));
  };
  const save = () => {
    try {
      localStorage.setItem(TOOLBAR_HEIGHT_KEY, String(Math.round(state.current.target)));
    } catch {
      /* storage unavailable */
    }
  };

  const tick = (now: number) => {
    const s = state.current;
    s.target = clamp(s.target);
    const dt = graphEaseDt(now, s.last);
    s.last = now;
    s.current += (s.target - s.current) * graphEaseK(dt, TOOLBAR_EASE_TAU);
    const settled = Math.abs(s.target - s.current) < TOOLBAR_SETTLE_PX;
    if (settled) s.current = s.target;
    if (bar.current) bar.current.style.height = `${s.current}px`;
    if (settled && !s.dragging) {
      s.raf = 0;
      s.last = 0;
      save();
      return;
    }
    s.raf = requestAnimationFrame(tick);
  };
  const run = () => {
    if (!state.current.raf) state.current.raf = requestAnimationFrame(tick);
  };

  useLayoutEffect(() => {
    const s = state.current;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(TOOLBAR_HEIGHT_KEY)) || 0;
    } catch {
      /* storage unavailable */
    }
    s.current = s.target = clamp(saved || window.innerHeight * TOOLBAR_DEFAULT_FRACTION);
    if (bar.current) bar.current.style.height = `${s.current}px`;
    const onResize = () => {
      s.target = clamp(s.target);
      run();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const s = state.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    s.dragging = true;
    s.startY = e.clientY;
    s.startH = s.target;
    run();
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = state.current;
    if (!s.dragging) return;
    s.target = clamp(s.startH + (s.startY - e.clientY));
  };
  const onUp = () => {
    state.current.dragging = false;
    run();
  };

  return (
    <div
      ref={bar}
      aria-label="Agent jobs toolbar"
      className="relative shrink-0 border-t border-border bg-elevated/90"
    >
      <div
        ref={probe}
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 h-[calc(2rem+2*var(--header-pad-y))] w-0"
      />
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        <KanbanView />
      </div>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize toolbar"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => {
          state.current.target = limits().min;
          run();
        }}
        className="absolute inset-x-0 -top-[3px] z-10 h-[7px] cursor-row-resize touch-none transition-colors hover:bg-accent active:bg-accent"
      />
    </div>
  );
}

export function AgentJobsView() {
  const active = useStore((s) => s.activeView === "agent-jobs");
  const connections = useAgentConnection((s) => s.connections);
  const refresh = useAgentConnection((s) => s.refresh);
  const selected = useSelectedBot();
  const [sendOpen, setSendOpen] = useState(false);
  const hasBot = !!selected;

  useEffect(() => startAgentLiveUpdates(), []);

  useEffect(() => {
    if (active) void refresh();
  }, [active, refresh]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !shouldOpenSendOnTab({
          key: e.key,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          isComposing: e.isComposing,
          viewActive: true,
          hasSelectedBot: hasBot,
          typingTarget: isTypingTarget(e.target),
          dialogOpen: !!document.querySelector('[role="dialog"]'),
        })
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      setSendOpen(true);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active, hasBot]);

  if (!connections) return <div className="flex-1" />;
  if (connections.length === 0) return <ConnectAgentPanel />;

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col">
          <GraphView active={active} />
        </div>
        <ResizableToolbar />
      </div>
      <DetailPanel>
        <AgentBotsPanel sendOpen={sendOpen} setSendOpen={setSendOpen} />
      </DetailPanel>
      <BotDragLayer />
      <BotDropDialog />
    </div>
  );
}
