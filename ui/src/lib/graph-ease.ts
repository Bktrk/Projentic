/** Exponential smoothing time constant (~ZOOM_EASE 0.32 at 60fps). */
export const GRAPH_EASE_TAU = 0.045;
/** Stop the ease loop once hypot(target − pos) is below this (px). */
export const GRAPH_EASE_SETTLE_EPS = 0.1;
/** Clamp a missed frame so a hitch does not jump to the target. */
export const GRAPH_EASE_DT_MAX = 0.05;
/** First tick after a pause, before a real previous timestamp exists. */
export const GRAPH_EASE_DT_FALLBACK = 1 / 60;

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
