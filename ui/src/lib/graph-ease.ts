/** Exponential smoothing time constant (~ZOOM_EASE 0.32 at 60fps). */
export const GRAPH_EASE_TAU = 0.045;
/** Stop the ease loop once hypot(target − pos) is below this (px). */
export const GRAPH_EASE_SETTLE_EPS = 0.1;
/** Clamp a missed frame so a hitch does not jump to the target. */
export const GRAPH_EASE_DT_MAX = 0.05;
/** First tick after a pause, before a real previous timestamp exists. */
export const GRAPH_EASE_DT_FALLBACK = 1 / 60;

/** Hide-all-Systems scene fade (canvas rAF + SVG CSS). */
export const SCENE_HIDE_MS = 250;
export const SCENE_HIDE_BEZIER_X1 = 0.22;
export const SCENE_HIDE_BEZIER_Y1 = 0.61;
export const SCENE_HIDE_BEZIER_X2 = 0.36;
export const SCENE_HIDE_BEZIER_Y2 = 1;

export type GraphPt = { x: number; y: number };

/** Frame dt in seconds from rAF timestamps (`now` / `last` in ms). */
export function graphEaseDt(nowMs: number, lastMs: number): number {
  return lastMs > 0
    ? Math.min(GRAPH_EASE_DT_MAX, (nowMs - lastMs) / 1000)
    : GRAPH_EASE_DT_FALLBACK;
}

/** `1 - exp(-dt / tau)` — blend factor for one exponential-smooth step. */
export function graphEaseK(dt: number, tau = GRAPH_EASE_TAU): number {
  return 1 - Math.exp(-dt / tau);
}

/**
 * CSS `cubic-bezier(x1,y1,x2,y2)` Y at unit time X.
 * P0=(0,0) P3=(1,1); Newton on x(t), then y(t).
 */
export function unitBezierY(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number,
): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const u = 1 - t;
    const xt = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
    const dx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    t -= (xt - x) / dx;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const u = 1 - t;
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

/**
 * Ease `pos` toward `target` by `pos += (target - pos) * (1 - exp(-dt/tau))`.
 * Mutates `pos`. Returns true when hypot(target − pos) < settle eps.
 */
export function easeToward(
  pos: GraphPt,
  target: GraphPt,
  dt: number,
  tau = GRAPH_EASE_TAU,
  eps = GRAPH_EASE_SETTLE_EPS,
): boolean {
  const k = graphEaseK(dt, tau);
  pos.x += (target.x - pos.x) * k;
  pos.y += (target.y - pos.y) * k;
  return Math.hypot(target.x - pos.x, target.y - pos.y) < eps;
}

/**
 * Pan translation that keeps the world point under `origin` fixed when
 * scale goes from `prevScale` to `nextScale` (wheel / pinch zoom-about-point).
 */
export function panZoomAboutPoint(
  pan: GraphPt,
  origin: GraphPt,
  prevScale: number,
  nextScale: number,
): GraphPt {
  const wx = (origin.x - pan.x) / prevScale;
  const wy = (origin.y - pan.y) / prevScale;
  return { x: origin.x - wx * nextScale, y: origin.y - wy * nextScale };
}
