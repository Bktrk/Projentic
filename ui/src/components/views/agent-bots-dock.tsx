import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { DetailPanel } from "@/components/ui/detail-panel";
import { isTypingTarget, shouldToggleBotsOnTab } from "@/lib/agent-chat";
import { startAgentLiveUpdates, useAgentConnection } from "@/lib/agent-connection";
import { useBotDrag } from "@/lib/bot-drag-store";
import {
  clampBottomHeight,
  clampPopupPos,
  isBotsOpen,
  loadBottomHeight,
  loadPopupPos,
  saveBottomHeight,
  savePopupPos,
  useBotsDock,
} from "@/lib/bots-dock";
import { graphEaseDt, graphEaseK } from "@/lib/graph-ease";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BotsPanel } from "./agent-bots-panel";
import { BotDropDialog } from "./agent-chat-dialogs";
import { BotDragLayer } from "./bot-drag-layer";

const RAIL_WIDTH = "var(--side-panel-rail, 22rem)";
const RESIZE_EASE_TAU = 0.05;
const RESIZE_SETTLE_PX = 0.4;
const POPUP_HEIGHT = "min(80vh, 40rem)";

/** Pixels to keep the floating popup below the overlay buttons. */
function overlayTopPad(): number {
  if (typeof window === "undefined") return 8;
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--top-overlay-h").trim();
  const n = parseFloat(raw);
  if (!Number.isFinite(n) || n <= 0) return 8;
  const fs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const px = raw.endsWith("rem") ? n * fs : n;
  return Math.max(8, Math.round(px));
}


/** Is the panel showing here? The full-page bots view replaces it in every placement. */
function useBotsShown(placement: "popup" | "bottom" | "right") {
  const fullView = useStore((s) => s.activeView === "agent-jobs");
  const shown = useBotsDock((s) => s.placement === placement && isBotsOpen(s));
  return shown && !fullView;
}

/**
 * Right-side dock plus everything the panel needs in any placement: the Tab hotkey,
 * live updates, the drag ghost and drop popup, and the floating popup itself.
 */
export function BotsDock() {
  const placement = useBotsDock((s) => s.placement);
  const fullView = useStore((s) => s.activeView === "agent-jobs");
  const refresh = useAgentConnection((s) => s.refresh);
  const dragging = useBotDrag((s) => s.drag.phase === "dragging");
  const showRight = useBotsShown("right");
  const showPopup = useBotsShown("popup");

  useEffect(() => startAgentLiveUpdates(), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (fullView) useBotsDock.getState().closePopup();
  }, [fullView]);

  // Starting a card drag from the popup closes it, so the graph or board behind is free to drop on.
  useEffect(() => {
    if (dragging) useBotsDock.getState().closePopup();
  }, [dragging]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "Escape" && showPopup && !isTypingTarget(e.target) && !document.querySelector('[role="dialog"]:not([data-bots-popup])')) {
        e.preventDefault();
        useBotsDock.getState().closePopup();
        return;
      }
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
          // The bots popup itself is not a blocker: Tab closes it.
          dialogOpen: !!document.querySelector('[role="dialog"]:not([data-bots-popup])'),
        })
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      useBotsDock.getState().toggle();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [fullView, showPopup]);

  return (
    <>
      <div
        aria-hidden={!showRight}
        inert={!showRight}
        className="hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out md:block"
        style={{ width: showRight ? RAIL_WIDTH : 0 }}
      >
        <div className="h-full" style={{ width: RAIL_WIDTH }}>
          {placement === "right" ? (
            <DetailPanel>
              <BotsPanel />
            </DetailPanel>
          ) : null}
        </div>
      </div>
      {showPopup ? <BotsPopupWindow /> : null}
      <BotDragLayer />
      <BotDropDialog />
    </>
  );
}

/**
 * Non-modal floating bots window. Drag the header; the position eases toward
 * the pointer each frame and stays on screen. No backdrop, so the graph behind
 * stays interactive. Position is remembered.
 */
function BotsPopupWindow() {
  const box = useRef<HTMLDivElement>(null);
  const run = useRef({
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    last: 0,
    raf: 0,
    dragging: false,
    grabX: 0,
    grabY: 0,
    w: 0,
    h: 0,
  });
  const [ready, setReady] = useState(false);

  const apply = () => {
    const el = box.current;
    if (!el) return;
    el.style.left = `${run.current.x}px`;
    el.style.top = `${run.current.y}px`;
  };

  const measure = () => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    run.current.w = r.width;
    run.current.h = r.height;
  };

  const clamped = (x: number, y: number) =>
    clampPopupPos(
      { x, y },
      { w: run.current.w, h: run.current.h },
      { w: window.innerWidth, h: window.innerHeight },
      8,
      overlayTopPad(),
    );

  const tick = (now: number) => {
    const s = run.current;
    const dt = graphEaseDt(now, s.last);
    s.last = now;
    const k = graphEaseK(dt, RESIZE_EASE_TAU);
    s.x += (s.tx - s.x) * k;
    s.y += (s.ty - s.y) * k;
    const settled = Math.hypot(s.tx - s.x, s.ty - s.y) < RESIZE_SETTLE_PX;
    if (settled) {
      s.x = s.tx;
      s.y = s.ty;
    }
    apply();
    if (settled && !s.dragging) {
      s.raf = 0;
      s.last = 0;
      savePopupPos({ x: s.x, y: s.y });
      return;
    }
    s.raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!run.current.raf) run.current.raf = requestAnimationFrame(tick);
  };

  useLayoutEffect(() => {
    measure();
    const pos = loadPopupPos(
      { w: run.current.w, h: run.current.h },
      { w: window.innerWidth, h: window.innerHeight },
      overlayTopPad(),
    );
    run.current.x = run.current.tx = pos.x;
    run.current.y = run.current.ty = pos.y;
    apply();
    setReady(true);
    return () => {
      if (run.current.raf) cancelAnimationFrame(run.current.raf);
      run.current.raf = 0;
    };
  }, []);

  useEffect(() => {
    const onResize = () => {
      measure();
      const next = clamped(run.current.tx, run.current.ty);
      run.current.tx = next.x;
      run.current.ty = next.y;
      start();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const onHeaderPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest("button")) return;
    const s = run.current;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    s.dragging = true;
    s.grabX = e.clientX - s.x;
    s.grabY = e.clientY - s.y;
    const onMove = (ev: globalThis.PointerEvent) => {
      const next = clamped(ev.clientX - s.grabX, ev.clientY - s.grabY);
      s.tx = next.x;
      s.ty = next.y;
    };
    const onUp = () => {
      s.dragging = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      start();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    start();
  };

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="false"
      aria-label="Bots"
      data-bots-popup
      className="fixed z-50 overflow-hidden rounded-xl border border-border shadow-[var(--app-shadow-panel)]"
      style={{
        width: RAIL_WIDTH,
        height: POPUP_HEIGHT,
        visibility: ready ? "visible" : "hidden",
      }}
    >
      <DetailPanel className="h-full w-full rounded-xl md:w-full md:border-l-0">
        <BotsPanel
          onClose={() => useBotsDock.getState().closePopup()}
          onHeaderPointerDown={onHeaderPointerDown}
        />
      </DetailPanel>
    </div>
  );
}

/**
 * Bottom dock under the main view. Opens and closes with a height ease; a handle on the top
 * edge resizes it. The pointer only sets a target and a rAF loop eases the height toward it.
 */
export function BotsBottomDock() {
  const placement = useBotsDock((s) => s.placement);
  const shown = useBotsShown("bottom");
  const [height, setHeight] = useState(loadBottomHeight);
  const [resizing, setResizing] = useState(false);
  const run = useRef({ current: 0, target: 0, last: 0, raf: 0, startY: 0, startH: 0, dragging: false });

  const tick = (now: number) => {
    const s = run.current;
    const dt = graphEaseDt(now, s.last);
    s.last = now;
    s.current += (s.target - s.current) * graphEaseK(dt, RESIZE_EASE_TAU);
    const settled = Math.abs(s.target - s.current) < RESIZE_SETTLE_PX;
    if (settled) s.current = s.target;
    setHeight(s.current);
    if (settled && !s.dragging) {
      s.raf = 0;
      s.last = 0;
      setResizing(false);
      saveBottomHeight(s.target);
      return;
    }
    s.raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!run.current.raf) run.current.raf = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const s = run.current;
    const onResize = () => {
      s.target = clampBottomHeight(s.target || height, window.innerHeight);
      if (!s.raf) setHeight(s.target);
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
    const s = run.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    s.dragging = true;
    s.current = height;
    s.target = height;
    s.startY = e.clientY;
    s.startH = height;
    setResizing(true);
    start();
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = run.current;
    if (s.dragging) s.target = clampBottomHeight(s.startH + (s.startY - e.clientY), window.innerHeight);
  };
  const onUp = () => {
    run.current.dragging = false;
    start();
  };

  return (
    <div
      aria-hidden={!shown}
      inert={!shown}
      className={cn(
        "relative hidden shrink-0 overflow-hidden md:block",
        !resizing && "transition-[height] duration-200 ease-out",
      )}
      style={{ height: shown ? height : 0 }}
    >
      <div className="border-t border-border" style={{ height }}>
        {placement === "bottom" ? (
          <DetailPanel className="md:w-full md:border-l-0">
            <BotsPanel layout="split" />
          </DetailPanel>
        ) : null}
      </div>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize bots panel"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="absolute inset-x-0 top-0 z-10 h-[7px] -translate-y-[3px] cursor-row-resize touch-none transition-colors hover:bg-accent active:bg-accent"
      />
    </div>
  );
}
