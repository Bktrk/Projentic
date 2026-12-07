/** Card width in world px (SVG `rect` width). */
export const NODE_W = 152;
/** Card height in world px (SVG `rect` height). */
export const NODE_H = 48;

/** Depth shrink per card layer: `scale = 1 - DEPTH_SCALE_PER_LAYER * layer`. */
export const DEPTH_SCALE_PER_LAYER = 0.02;
/** Depth Y offset per card layer: `ty = layer * DEPTH_TY_PER_LAYER`. */
export const DEPTH_TY_PER_LAYER = 2;

/** SVG depth transform `scale(1-0.02*layer)` / `ty=layer*2`. */
export function depthTransform(layer: number): { scale: number; ty: number } {
  return {
    scale: 1 - DEPTH_SCALE_PER_LAYER * layer,
    ty: layer * DEPTH_TY_PER_LAYER,
  };
}

export function rectEdge(
  from: { x: number; y: number },
  to: { x: number; y: number },
  hw: number,
  hh: number,
  pad = 2,
): { x: number; y: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: to.x, y: to.y };
  const ax = Math.abs(dx) || 1e-6;
  const ay = Math.abs(dy) || 1e-6;
  const t = Math.min((hw + pad) / ax, (hh + pad) / ay);
  return { x: to.x - dx * t, y: to.y - dy * t };
}

/** Visual AABB after `translate(x-hw,y-hh+ty) scale(sc)` from the top-left. */
export function depthVisualRect(
  x: number,
  y: number,
  depth?: { scale: number; ty: number } | null,
): { cx: number; cy: number; hw: number; hh: number } {
  const ty = depth?.ty ?? 0;
  const sc = depth?.scale ?? 1;
  const hw = (NODE_W / 2) * sc;
  const hh = (NODE_H / 2) * sc;
  return {
    cx: x - NODE_W / 2 + hw,
    cy: y - NODE_H / 2 + ty + hh,
    hw,
    hh,
  };
}

export function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export type ScreenRect = { x: number; y: number; w: number; h: number };

/**
 * On-screen AABB of a node after the same transform the renderer uses:
 * `translate(wx - NODE_W/2, wy - NODE_H/2 + ty) scale(sc)`, then the camera
 * (`screen = origin + pan + world * k`).
 */
export function screenNodeRect(
  wx: number,
  wy: number,
  depth: { scale: number; ty: number } | null | undefined,
  camera: { x: number; y: number; k: number },
  origin: { left: number; top: number },
): ScreenRect {
  const vis = depthVisualRect(wx, wy, depth);
  return {
    x: origin.left + camera.x + (vis.cx - vis.hw) * camera.k,
    y: origin.top + camera.y + (vis.cy - vis.hh) * camera.k,
    w: vis.hw * 2 * camera.k,
    h: vis.hh * 2 * camera.k,
  };
}
