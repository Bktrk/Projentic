import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useAgentConnection } from "@/lib/agent-connection";
import { isAnimating } from "@/lib/bot-drag";
import { useBotDrag } from "@/lib/bot-drag-store";
import { graphEaseDt } from "@/lib/graph-ease";

/** Drag ghost + task highlight. Pointer listeners and the rAF ease run only while a bot card is held. */
export function BotDragLayer() {
  const drag = useBotDrag((s) => s.drag);
  const cardWidth = useBotDrag((s) => s.cardWidth);
  const phase = drag.phase;
  const botId = drag.phase === "idle" ? null : drag.botId;
  const name = useAgentConnection((s) => (s.connections ?? []).find((c) => c.id === botId)?.name);

  useEffect(() => {
    if (phase === "idle") return;
    const { pointerMove, pointerUp, cancel } = useBotDrag.getState();
    const onMove = (e: PointerEvent) => pointerMove(e.clientX, e.clientY);
    const onUp = (e: PointerEvent) => {
      if (!pointerUp(e.clientX, e.clientY)) return;
      const swallow = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 50);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [phase === "idle"]);

  const animating = isAnimating(drag);
  useEffect(() => {
    if (!animating) return;
    const body = document.body;
    body.style.userSelect = "none";
    body.style.cursor = "grabbing";
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      useBotDrag.getState().tick(graphEaseDt(now, last));
      last = now;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      body.style.userSelect = "";
      body.style.cursor = "";
    };
  }, [animating]);

  if (drag.phase !== "dragging" && drag.phase !== "returning") return null;
  const over = drag.phase === "dragging" ? drag.over : null;
  return createPortal(
    <>
      {over ? (
        <div
          aria-hidden
          className="pointer-events-none fixed left-0 top-0 z-[190] rounded-lg ring-2 ring-primary ring-offset-1 ring-offset-background"
          style={{ transform: `translate3d(${over.rect.x}px, ${over.rect.y}px, 0)`, width: over.rect.w, height: over.rect.h }}
        />
      ) : null}
      <div
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-[200] rounded-xl border border-border bg-card px-3 py-2.5 opacity-90 shadow-md will-change-transform"
        style={{ transform: `translate3d(${drag.ghost.x}px, ${drag.ghost.y}px, 0)`, width: cardWidth }}
      >
        <span className="block truncate text-sm font-medium">{name ?? "Bot"}</span>
      </div>
    </>,
    document.body,
  );
}
