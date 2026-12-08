import { useEffect, useRef } from "react";

type Vec = { x: number; y: number; s: number };

const INTERACTIVE = [
  "button",
  "a",
  "input",
  "textarea",
  "select",
  "label",
  "[role='switch']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='slider']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='option']",
  "[role='listbox']",
  "[data-frost-control]",
].join(",");

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

function readNum(el: HTMLElement, name: string, fallback: number) {
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Cubic-bezier y for a given time, using the theme's control points. */
function bezierY(t: number, x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const sampleDX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  let s = clamp(t, 0, 1);
  for (let i = 0; i < 6; i++) {
    const dx = sampleDX(s);
    if (Math.abs(dx) < 1e-4) break;
    s = clamp(s - (sampleX(s) - t) / dx, 0, 1);
  }
  return sampleY(s);
}

type Drag = {
  pointerId: number;
  originX: number;
  originY: number;
  lastX: number;
  lastY: number;
  lastT: number;
  vx: number;
  vy: number;
  moved: boolean;
  column: HTMLElement | null;
};

type Anim = { from: Vec; to: Vec; start: number; dur: number };

/**
 * Drag empty space to pan, wheel to glide, click a column to ease it into view.
 * Motion is frame-aligned and never snaps to a column.
 */
export function usePanCamera() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const api = useRef({
    showAll: () => {},
    focusColumn: (_column: HTMLElement) => {},
  });

  useEffect(() => {
    const viewport = viewportRef.current;
    const world = worldRef.current;
    if (!viewport || !world) return;

    const cam: Vec = { x: 8, y: 4, s: 1 };
    const carry = { x: 0, y: 0 };
    let drag: Drag | null = null;
    let anim: Anim | null = null;
    let raf = 0;
    let last = performance.now();

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const paint = () => {
      world.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.s})`;
    };

    const topInset = () => {
      const bar = viewport.querySelector(".frost-toolbar");
      if (!(bar instanceof HTMLElement)) return 64;
      return bar.offsetHeight + 20;
    };

    const bounds = (scale: number) => {
      const viewW = viewport.clientWidth;
      const viewH = viewport.clientHeight;
      const w = world.offsetWidth * scale;
      const h = world.offsetHeight * scale;
      const margin = 16;
      const inset = topInset();
      let minX = viewW - w - margin;
      let maxX = margin;
      if (!(w > 0) || minX > maxX) {
        const mid = (viewW - w) / 2;
        minX = mid;
        maxX = mid;
      }
      let minY = viewH - h - margin;
      let maxY = Math.min(margin, inset);
      if (!(h > 0) || minY > maxY) {
        const mid = inset + Math.max(0, (viewH - inset - h) / 2);
        minY = mid;
        maxY = mid;
      }
      return { minX, maxX, minY, maxY };
    };

    const clampCam = () => {
      if (!(world.offsetWidth > 0)) return;
      const b = bounds(cam.s);
      if (cam.x < b.minX) {
        cam.x = b.minX;
        if (carry.x < 0) carry.x = 0;
      } else if (cam.x > b.maxX) {
        cam.x = b.maxX;
        if (carry.x > 0) carry.x = 0;
      }
      if (cam.y < b.minY) {
        cam.y = b.minY;
        if (carry.y < 0) carry.y = 0;
      } else if (cam.y > b.maxY) {
        cam.y = b.maxY;
        if (carry.y > 0) carry.y = 0;
      }
    };

    const duration = () => (reduced ? 0 : readNum(viewport, "--frost-duration", 300));

    const easeControls = () => ({
      x1: readNum(viewport, "--frost-ease-x1", 0.22),
      y1: readNum(viewport, "--frost-ease-y1", 1),
      x2: readNum(viewport, "--frost-ease-x2", 0.36),
      y2: readNum(viewport, "--frost-ease-y2", 1),
    });

    const kick = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const animateTo = (to: Vec) => {
      carry.x = 0;
      carry.y = 0;
      const dur = duration();
      if (dur <= 0) {
        cam.x = to.x;
        cam.y = to.y;
        cam.s = to.s;
        anim = null;
        paint();
        return;
      }
      anim = { from: { ...cam }, to, start: performance.now(), dur };
      kick();
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(34, now - last);
      last = now;
      let again = false;

      if (anim) {
        const t = anim.dur <= 0 ? 1 : clamp((now - anim.start) / anim.dur, 0, 1);
        const curve = easeControls();
        const e = bezierY(t, curve.x1, curve.y1, curve.x2, curve.y2);
        cam.x = anim.from.x + (anim.to.x - anim.from.x) * e;
        cam.y = anim.from.y + (anim.to.y - anim.from.y) * e;
        cam.s = anim.from.s + (anim.to.s - anim.from.s) * e;
        if (t >= 1) anim = null;
        else again = true;
      } else if (!drag) {
        const k = 1 - Math.exp(-dt / 70);
        if (Math.hypot(carry.x, carry.y) > 0.2) {
          cam.x += carry.x * k;
          cam.y += carry.y * k;
          carry.x *= 1 - k;
          carry.y *= 1 - k;
          clampCam();
          again = Math.hypot(carry.x, carry.y) > 0.2;
        }
      }

      paint();
      if (again) raf = requestAnimationFrame(frame);
    };

    const fitTarget = (): Vec => {
      const viewW = viewport.clientWidth;
      const viewH = viewport.clientHeight;
      const ww = world.offsetWidth || 1;
      const wh = world.offsetHeight || 1;
      const padX = 20;
      const padTop = topInset();
      const padBottom = 16;
      const sx = (viewW - padX * 2) / ww;
      const sy = (viewH - padTop - padBottom) / wh;
      const s = clamp(Math.min(sx, sy, 1), 0.12, 1);
      const extraY = viewH - padTop - padBottom - wh * s;
      return {
        x: (viewW - ww * s) / 2,
        y: padTop + (sy < sx ? Math.max(0, extraY / 2) : 0),
        s,
      };
    };

    const focusTarget = (col: HTMLElement): Vec => {
      const s = 1;
      const viewW = viewport.clientWidth;
      const viewH = viewport.clientHeight;
      const left = col.offsetLeft;
      const top = col.offsetTop;
      const cw = col.offsetWidth;
      const ch = col.offsetHeight;
      const inset = topInset();
      let x = viewW / 2 - (left + cw / 2);
      const screenTop = ch > viewH - inset - 24 ? inset : Math.max(inset, (viewH - ch) / 2);
      let y = screenTop - top;
      const b = bounds(s);
      x = clamp(x, b.minX, b.maxX);
      y = clamp(y, b.minY, b.maxY);
      return { x, y, s };
    };

    api.current.showAll = () => animateTo(fitTarget());
    api.current.focusColumn = (column) => animateTo(focusTarget(column));

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(INTERACTIVE)) return;
      const column = target.closest("[data-frost-column]");
      anim = null;
      carry.x = 0;
      carry.y = 0;
      event.preventDefault();
      drag = {
        pointerId: event.pointerId,
        originX: event.clientX,
        originY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        lastT: performance.now(),
        vx: 0,
        vy: 0,
        moved: false,
        column: column instanceof HTMLElement ? column : null,
      };
      viewport.dataset.dragging = "true";
      viewport.setPointerCapture(event.pointerId);
    };

    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const now = performance.now();
      const dx = event.clientX - drag.lastX;
      const dy = event.clientY - drag.lastY;
      const dt = now - drag.lastT;
      if (dt > 0 && dt < 80) {
        drag.vx = drag.vx * 0.65 + (dx / dt) * 0.35;
        drag.vy = drag.vy * 0.65 + (dy / dt) * 0.35;
      }
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      drag.lastT = now;
      const dist = Math.hypot(event.clientX - drag.originX, event.clientY - drag.originY);
      if (dist < 5) return;
      drag.moved = true;
      cam.x += dx;
      cam.y += dy;
      clampCam();
      paint();
    };

    const endDrag = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const finished = drag;
      drag = null;
      viewport.dataset.dragging = "false";
      if (viewport.hasPointerCapture(event.pointerId)) {
        viewport.releasePointerCapture(event.pointerId);
      }
      if (!finished.moved) {
        if (finished.column) api.current.focusColumn(finished.column);
        return;
      }
      let vx = finished.vx;
      let vy = finished.vy;
      const speed = Math.hypot(vx, vy);
      const max = 1.6;
      if (speed > max) {
        vx *= max / speed;
        vy *= max / speed;
      }
      const glide = readNum(viewport, "--frost-inertia", 260);
      carry.x = vx * glide;
      carry.y = vy * glide;
      kick();
    };

    const onWheel = (event: WheelEvent) => {
      const target = event.target;
      if (target instanceof Element) {
        const scroller = target.closest("[data-frost-scroll]");
        if (scroller instanceof HTMLElement) {
          const dy = event.deltaY;
          const can =
            (dy > 0 && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1) ||
            (dy < 0 && scroller.scrollTop > 0);
          if (can && Math.abs(event.deltaY) >= Math.abs(event.deltaX)) return;
        }
      }
      let dx = event.deltaX;
      let dy = event.deltaY;
      if (event.deltaMode === 1) {
        dx *= 18;
        dy *= 18;
      } else if (event.deltaMode === 2) {
        dx *= viewport.clientWidth;
        dy *= viewport.clientHeight;
      }
      if (event.shiftKey && dx === 0) {
        dx = dy;
        dy = 0;
      }
      event.preventDefault();
      anim = null;

      if (event.ctrlKey || event.metaKey) {
        const rect = viewport.getBoundingClientRect();
        const cx = event.clientX - rect.left;
        const cy = event.clientY - rect.top;
        const next = clamp(cam.s * Math.exp(-dy * 0.0016), 0.18, 1.4);
        const wx = (cx - cam.x) / cam.s;
        const wy = (cy - cam.y) / cam.s;
        cam.s = next;
        cam.x = cx - wx * next;
        cam.y = cy - wy * next;
        carry.x = 0;
        carry.y = 0;
        clampCam();
        paint();
        return;
      }

      carry.x -= dx;
      carry.y -= dy;
      kick();
    };

    paint();
    viewport.addEventListener("pointerdown", onDown);
    viewport.addEventListener("pointermove", onMove);
    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);
    viewport.addEventListener("wheel", onWheel, { passive: false });
    const observer = new ResizeObserver(() => {
      clampCam();
      paint();
    });
    observer.observe(viewport);
    observer.observe(world);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("pointermove", onMove);
      viewport.removeEventListener("pointerup", endDrag);
      viewport.removeEventListener("pointercancel", endDrag);
      viewport.removeEventListener("wheel", onWheel);
    };
  }, []);

  return {
    viewportRef,
    worldRef,
    showAll: () => api.current.showAll(),
    focusColumn: (column: HTMLElement) => api.current.focusColumn(column),
  };
}
