import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const PAN_BLOCK =
  "button, a, input, textarea, select, label, [role='slider'], [role='tab'], [role='menuitem'], [role='option'], [role='switch'], [role='checkbox'], [role='radio'], [data-no-pan]";

/**
 * Free pan. Drag empty space, or scroll with a wheel or trackpad.
 * Motion stays on animation frames and eases out. Positions are never snapped.
 */
export function PannableCanvas({ children }: { children: ReactNode }) {
  const viewRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0 });
  const vel = useRef({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const raf = useRef(0);
  const coast = useRef(0);
  const lastTs = useRef(0);
  const [panning, setPanning] = useState(false);

  useEffect(() => {
    const view = viewRef.current;
    const world = worldRef.current;
    if (!view || !world) return;

    const paint = () => {
      world.style.transform = `translate3d(${pos.current.x}px, ${pos.current.y}px, 0)`;
    };
    paint();

    const stopInertia = () => cancelAnimationFrame(raf.current);

    const step = (now: number) => {
      const dt = Math.min(34, now - lastTs.current);
      lastTs.current = now;
      const decay = Math.exp(-dt / 240);
      vel.current.x *= decay;
      vel.current.y *= decay;
      if (Math.hypot(vel.current.x, vel.current.y) < 0.05) {
        vel.current.x = 0;
        vel.current.y = 0;
        return;
      }
      const scale = dt / 16.6667;
      pos.current.x += vel.current.x * scale;
      pos.current.y += vel.current.y * scale;
      paint();
      raf.current = requestAnimationFrame(step);
    };

    const kick = () => {
      stopInertia();
      lastTs.current = performance.now();
      raf.current = requestAnimationFrame(step);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) {
        event.preventDefault();
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest("[data-scroll]")) return;
      event.preventDefault();
      stopInertia();
      let dx = event.deltaX;
      let dy = event.deltaY;
      if (event.deltaMode === 1) {
        dx *= 16;
        dy *= 16;
      } else if (event.deltaMode === 2) {
        dx *= view.clientWidth;
        dy *= view.clientHeight;
      }
      if (event.shiftKey && dx === 0) {
        dx = dy;
        dy = 0;
      }
      pos.current.x -= dx;
      pos.current.y -= dy;
      vel.current.x = -dx * 0.05;
      vel.current.y = -dy * 0.05;
      paint();
      window.clearTimeout(coast.current);
      coast.current = window.setTimeout(() => {
        if (Math.hypot(vel.current.x, vel.current.y) < 0.8) return;
        kick();
      }, 80);
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (target instanceof Element && target.closest(PAN_BLOCK)) return;
      drag.current = {
        x: event.clientX,
        y: event.clientY,
        px: pos.current.x,
        py: pos.current.y,
      };
      vel.current.x = 0;
      vel.current.y = 0;
      stopInertia();
      window.clearTimeout(coast.current);
      view.setPointerCapture(event.pointerId);
      setPanning(true);
    };

    let lastMove = performance.now();
    const onMove = (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      const now = performance.now();
      const dt = Math.max(8, now - lastMove);
      lastMove = now;
      const nextX = current.px + (event.clientX - current.x);
      const nextY = current.py + (event.clientY - current.y);
      vel.current.x = ((nextX - pos.current.x) / dt) * 16.6667;
      vel.current.y = ((nextY - pos.current.y) / dt) * 16.6667;
      pos.current.x = nextX;
      pos.current.y = nextY;
      paint();
    };

    const onUp = (event: PointerEvent) => {
      if (!drag.current) return;
      drag.current = null;
      setPanning(false);
      if (view.hasPointerCapture(event.pointerId)) view.releasePointerCapture(event.pointerId);
      if (Math.hypot(vel.current.x, vel.current.y) > 0.4) kick();
    };

    view.addEventListener("wheel", onWheel, { passive: false });
    view.addEventListener("pointerdown", onDown);
    view.addEventListener("pointermove", onMove);
    view.addEventListener("pointerup", onUp);
    view.addEventListener("pointercancel", onUp);
    return () => {
      stopInertia();
      window.clearTimeout(coast.current);
      view.removeEventListener("wheel", onWheel);
      view.removeEventListener("pointerdown", onDown);
      view.removeEventListener("pointermove", onMove);
      view.removeEventListener("pointerup", onUp);
      view.removeEventListener("pointercancel", onUp);
    };
  }, []);

  return (
    <div ref={viewRef} className={cn("g-viewport", panning && "is-panning")} data-canvas>
      <div ref={worldRef} className="g-world">
        {children}
      </div>
    </div>
  );
}
