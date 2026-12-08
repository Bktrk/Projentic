/** Horizontal Planning strip: three narrower panels, free pan, no snap. */

/** Share of the clip each panel takes, so a neighbor can peek. */
export const STRIP_PANEL_RATIO = 0.6;
/** Floor so the board's columns still fit. */
export const STRIP_PANEL_MIN_PX = 32 * 16;
/** Space between panels. */
export const STRIP_GAP_PX = 16;

export const PLANNING_PANELS = [
  { id: "board", label: "Board" },
  { id: "checklists", label: "Checklists" },
  { id: "calendar", label: "Calendar" },
] as const;

export type PlanningPanelId = (typeof PLANNING_PANELS)[number]["id"];

const PANEL_QUERY: Record<string, number> = {
  board: 0,
  kanban: 0,
  checklists: 1,
  checklist: 1,
  calendar: 2,
};

/** `?view=calendar` opens Planning on that panel. Anything else starts on Board. */
export function planningPanelIndex(search: string): number {
  const raw = new URLSearchParams(search).get("view")?.trim().toLowerCase() ?? "";
  const index = PANEL_QUERY[raw];
  return index === undefined ? 0 : index;
}

export type StripLayout = {
  viewWidth: number;
  panelWidth: number;
  gap: number;
  /** Inset so a centered panel leaves a peek, and never crosses the clip. */
  lead: number;
  stride: number;
  max: number;
};

/** Panel width: about 60% of the clip, never the whole clip when there is room to peek. */
export function stripPanelWidth(viewWidth: number): number {
  if (!(viewWidth > 0)) return 0;
  const preferred = Math.round(viewWidth * STRIP_PANEL_RATIO);
  const min = Math.min(STRIP_PANEL_MIN_PX, viewWidth);
  const room = viewWidth > 96 ? viewWidth - 56 : viewWidth;
  return Math.max(min, Math.min(preferred, room));
}

export function stripLayout(viewWidth: number, panelCount = PLANNING_PANELS.length): StripLayout {
  const panelWidth = stripPanelWidth(viewWidth);
  const gap = viewWidth > 0 && panelCount > 1 ? STRIP_GAP_PX : 0;
  const lead = Math.max(0, (viewWidth - panelWidth) / 2);
  const stride = panelWidth + gap;
  const max = panelWidth > 0 && panelCount > 1 ? (panelCount - 1) * stride : 0;
  return { viewWidth, panelWidth, gap, lead, stride, max };
}

/** Furthest the strip can travel. Zero keeps the first panel inside the clip. */
export function stripMaxOffset(viewWidth: number, panelCount = PLANNING_PANELS.length): number {
  return stripLayout(viewWidth, panelCount).max;
}

/** Hard stop at both ends. A negative offset would slide the first panel off the left edge. */
export function clampStripOffset(x: number, max: number): number {
  if (!Number.isFinite(x)) return 0;
  const hi = Number.isFinite(max) && max > 0 ? max : 0;
  return Math.min(hi, Math.max(0, x));
}

/** Offset that centers panel `index`. The first panel stays inside the clip. */
export function stripCenterOffset(index: number, viewWidth: number, panelCount = PLANNING_PANELS.length): number {
  const layout = stripLayout(viewWidth, panelCount);
  if (!(layout.panelWidth > 0)) return 0;
  const i = Math.min(panelCount - 1, Math.max(0, index));
  return clampStripOffset(i * layout.stride, layout.max);
}

/** Panel covering the most of the clip. Ties stay with the earlier panel. */
export function stripFocusIndex(x: number, viewWidth: number, panelCount = PLANNING_PANELS.length): number {
  const layout = stripLayout(viewWidth, panelCount);
  if (!(layout.panelWidth > 0)) return 0;
  const offset = clampStripOffset(x, layout.max);
  let best = 0;
  let bestOverlap = -1;
  const visL = offset;
  const visR = offset + viewWidth;
  for (let i = 0; i < panelCount; i++) {
    const left = layout.lead + i * layout.stride;
    const right = left + layout.panelWidth;
    const overlap = Math.max(0, Math.min(right, visR) - Math.max(left, visL));
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = i;
    }
  }
  return best;
}

/**
 * Horizontal pan distance in pixels, or null when the wheel should scroll the panel.
 * Shift turns a vertical wheel into a sideways pan.
 */
export function stripWheelDelta(e: {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
}): number | null {
  let x = e.deltaX;
  let y = e.deltaY;
  if (e.deltaMode === 1) {
    x *= 32;
    y *= 32;
  } else if (e.deltaMode === 2) {
    x *= 800;
    y *= 800;
  }
  if (e.shiftKey && Math.abs(x) < Math.abs(y)) x = y;
  if (!e.shiftKey && Math.abs(x) <= Math.abs(y)) return null;
  if (x === 0) return null;
  return x;
}

/** Ink & Paper curve: cubic-bezier(0.22, 0.61, 0.36, 1). */
export function studioEase(amount: number): number {
  if (amount <= 0) return 0;
  if (amount >= 1) return 1;
  const x1 = 0.22;
  const y1 = 0.61;
  const x2 = 0.36;
  const y2 = 1;
  let t = amount;
  for (let i = 0; i < 8; i++) {
    const u = 1 - t;
    const x = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
    const dx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    t = Math.min(1, Math.max(0, t - (x - amount) / dx));
  }
  const u = 1 - t;
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

const SEEK_MIN_MS = 460;
const SEEK_MAX_MS = 820;
const FOLLOW_TAU_S = 0.18;
const COAST_MS = 280;

export type StripHost = {
  apply: (x: number) => void;
  onFocus: (index: number) => void;
};

/**
 * Free horizontal pan. Wheel and drag glide toward a target.
 * Heading and indicator clicks ease a panel to center. Nothing snaps to a panel.
 * Offset stays in `[0, max]` so a hard pan cannot tuck the first panel away.
 */
export class StripController {
  x = 0;
  private target = 0;
  private mode: "idle" | "drag" | "follow" | "seek" = "idle";
  private viewWidth = 0;
  private raf = 0;
  private lastTs = 0;
  private seekFrom = 0;
  private seekTo = 0;
  private seekStart = 0;
  private seekDur = 560;
  private dragLastX = 0;
  private samples: { t: number; x: number }[] = [];
  private lastFocus = -1;
  private reduced: boolean;

  constructor(
    private host: StripHost,
    reduced = false,
  ) {
    this.reduced = reduced;
  }

  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.mode = "idle";
  }

  setViewWidth(next: number) {
    if (!(next > 8)) return;
    const prev = this.viewWidth;
    const prevStride = stripLayout(prev).stride;
    this.viewWidth = next;
    if (prev > 8 && prevStride > 0 && Math.abs(next - prev) > 0.5) {
      const scale = stripLayout(next).stride / prevStride;
      const max = this.max();
      this.x = clampStripOffset(this.x * scale, max);
      this.target = clampStripOffset(this.target * scale, max);
      this.seekFrom = clampStripOffset(this.seekFrom * scale, max);
      this.seekTo = clampStripOffset(this.seekTo * scale, max);
    }
    this.emit(true);
  }

  max() {
    return stripMaxOffset(this.viewWidth);
  }

  focus() {
    return stripFocusIndex(this.x, this.viewWidth);
  }

  jump(index: number) {
    this.stop();
    this.x = stripCenterOffset(index, this.viewWidth);
    this.target = this.x;
    this.mode = "idle";
    this.emit(true);
  }

  seek(index: number) {
    if (!(this.viewWidth > 8)) return;
    const to = stripCenterOffset(index, this.viewWidth);
    if (Math.abs(to - this.x) < 0.5) {
      this.jump(index);
      return;
    }
    this.seekFrom = this.x;
    this.seekTo = to;
    this.seekStart = performance.now();
    const dist = Math.abs(to - this.seekFrom);
    this.seekDur = this.reduced
      ? 0
      : Math.min(SEEK_MAX_MS, Math.max(SEEK_MIN_MS, 420 + dist * 0.32));
    this.mode = "seek";
    this.kick();
  }

  /** Add wheel travel. The strip eases toward it and stops at the ends. */
  wheel(delta: number) {
    if (this.mode === "drag" || !Number.isFinite(delta) || delta === 0) return;
    if (this.mode === "seek") this.target = this.x;
    this.target = clampStripOffset(this.target + delta, this.max());
    this.mode = "follow";
    this.kick();
  }

  pointerDown(clientX: number) {
    this.stop();
    this.mode = "drag";
    this.dragLastX = clientX;
    this.target = this.x;
    this.samples = [{ t: performance.now(), x: this.x }];
  }

  pointerMove(clientX: number) {
    if (this.mode !== "drag") return;
    const dx = clientX - this.dragLastX;
    this.dragLastX = clientX;
    this.x = clampStripOffset(this.x - dx, this.max());
    this.target = this.x;
    const now = performance.now();
    this.samples.push({ t: now, x: this.x });
    if (this.samples.length > 6) this.samples.shift();
    this.emit(false);
  }

  pointerUp() {
    if (this.mode !== "drag") return;
    const now = performance.now();
    const recent = this.samples.filter((s) => now - s.t <= 90);
    const a = recent[0];
    const b = recent[recent.length - 1];
    let velocity = 0;
    if (a && b && b.t - a.t > 8) velocity = (b.x - a.x) / (b.t - a.t);
    const coast = this.reduced ? 0 : velocity * COAST_MS;
    this.target = clampStripOffset(this.x + coast, this.max());
    this.mode = "follow";
    this.kick();
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.mode = "idle";
  }

  private kick() {
    if (this.raf) return;
    this.lastTs = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  private emit(forceFocus: boolean) {
    this.host.apply(this.x);
    const index = this.focus();
    if (forceFocus || index !== this.lastFocus) {
      this.lastFocus = index;
      this.host.onFocus(index);
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.mode !== "follow" && this.mode !== "seek") return;
    const dt = this.lastTs ? Math.min(0.05, (now - this.lastTs) / 1000) : 1 / 60;
    this.lastTs = now;
    const max = this.max();
    if (this.mode === "seek") {
      const dur = Math.max(1, this.seekDur);
      const t = Math.min(1, (now - this.seekStart) / dur);
      const eased = this.reduced ? 1 : studioEase(t);
      this.x = clampStripOffset(this.seekFrom + (this.seekTo - this.seekFrom) * eased, max);
      if (t >= 1) {
        this.x = clampStripOffset(this.seekTo, max);
        this.target = this.x;
        this.mode = "idle";
      }
    } else {
      const tau = this.reduced ? 0.001 : FOLLOW_TAU_S;
      const k = 1 - Math.exp(-dt / tau);
      this.x = clampStripOffset(this.x + (this.target - this.x) * k, max);
      if (Math.abs(this.target - this.x) < 0.35) {
        this.x = clampStripOffset(this.target, max);
        this.mode = "idle";
      }
    }
    if (this.mode === "idle") this.x = Math.round(this.x);
    this.emit(false);
    if (this.mode === "follow" || this.mode === "seek") {
      this.raf = requestAnimationFrame(this.frame);
    }
  };
}

const PAN_BLOCKED =
  "button, a, input, textarea, select, label, summary, [role='button'], [role='checkbox'], [role='radio'], [role='switch'], [role='tab'], [role='menuitem'], [role='option'], [role='slider'], [role='dialog'], [contenteditable='true'], [data-task-id], [data-drop-day], [draggable='true'], [data-no-pan]";

/** True when the pointer is on a control or a card, so the strip does not steal the drag. */
export function planningPanBlocked(target: EventTarget | null, boundary: Element): boolean {
  if (!(target instanceof Element)) return false;
  const hit = target.closest(PAN_BLOCKED);
  return !!hit && boundary.contains(hit);
}

/** Let a sideways wheel keep scrolling a panel that still has room. */
export function planningCanScrollHorizontally(target: Node, boundary: Element, delta: number): boolean {
  let el: Element | null = target instanceof Element ? target : target.parentElement;
  while (el && el !== boundary) {
    if (el instanceof HTMLElement) {
      const overflow = getComputedStyle(el).overflowX;
      if (
        (overflow === "auto" || overflow === "scroll") &&
        el.scrollWidth > el.clientWidth + 1
      ) {
        const room = el.scrollWidth - el.clientWidth;
        if (delta > 0 && el.scrollLeft < room - 1) return true;
        if (delta < 0 && el.scrollLeft > 1) return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}
