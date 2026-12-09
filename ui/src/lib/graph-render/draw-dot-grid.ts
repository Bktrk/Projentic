/**
 * Camera-locked graph-paper dots. Same pitch / LOD as the CSS `.graph-dot-grid`,
 * with a gentle world-space sag toward high-priority step wells.
 *
 * Warp is a sum of wide Gaussian pulls, capped so neighbors never cross.
 */
import type { ForceBody } from "../graph-forces";
import { NODE_H, NODE_W } from "./graph-geometry";
import type { Cam, Theme } from "./types";

/** Dot-grid world spacing at zoom 1. Screen size is this times scale (then LOD). */
export const GRAPH_GRID_BASE = 24;
/** Double world spacing while screen pitch is below this, so zoom-out never turns to noise. */
export const GRAPH_GRID_MIN = 12;
/** Strongest wells kept per paint. */
export const GRAPH_GRID_MAX_WELLS = 24;
/** Max sag in world px at zoom 1 / pitch 24. */
export const GRAPH_GRID_MAX_DISP = 20;
/** Screen-space dot radius matching the CSS radial-gradient (0.7–1.1px). */
const DOT_R_PX = 0.85;

export type GridWell = {
  x: number;
  y: number;
  /** 0–1, already divided by maxPriority. */
  mass: number;
};

export function graphGridWorldPitch(scale: number): number {
  const k = scale || 1;
  let screen = GRAPH_GRID_BASE * k;
  while (screen < GRAPH_GRID_MIN) screen *= 2;
  return screen / k;
}

/** Blend 1 = only the current pitch; 0 = only the doubled pitch (CSS ::after). */
export function graphGridLodAlpha(scale: number): number {
  const k = scale || 1;
  let screen = GRAPH_GRID_BASE * k;
  while (screen < GRAPH_GRID_MIN) screen *= 2;
  const span = GRAPH_GRID_MIN;
  return screen >= span * 2 ? 1 : Math.max(0, (screen - span) / span);
}

/**
 * Highest-mass wells. Paint positions are already card centers. `mass` is already 0–1.
 * Skips near-zero masses so leaves barely tug the paper.
 */
export function pickGridWells(
  positions: Map<string, ForceBody>,
  mass: Map<string, number>,
  maxWells = GRAPH_GRID_MAX_WELLS,
  depth?: Map<string, { depthTy: number; depthScale: number }>,
): GridWell[] {
  const wells: GridWell[] = [];
  for (const [id, b] of positions) {
    const m = mass.get(id) ?? 0;
    if (m < 0.04) continue;
    // Match draw-nodes: translate(x - W/2, y - H/2 + ty) scale(s).
    const d = depth?.get(id);
    const ds = d?.depthScale ?? 1;
    wells.push({
      x: b.x - NODE_W / 2 + (NODE_W * ds) / 2,
      y: b.y - NODE_H / 2 + (d?.depthTy ?? 0) + (NODE_H * ds) / 2,
      mass: m,
    });
  }
  if (wells.length > maxWells) {
    wells.sort((a, b) => b.mass - a.mass);
    wells.length = maxWells;
  }
  return wells;
}

export function warpGridPoint(
  x: number,
  y: number,
  wells: readonly GridWell[],
  pitch: number,
): { x: number; y: number } {
  if (!wells.length) return { x, y };
  const cap = GRAPH_GRID_MAX_DISP * (pitch / GRAPH_GRID_BASE);
  let px = 0;
  let py = 0;
  for (let i = 0; i < wells.length; i++) {
    const w = wells[i]!;
    const dx = w.x - x;
    const dy = w.y - y;
    const r2 = dx * dx + dy * dy;
    if (r2 < 1e-8) continue;
    // sqrt lifts mid-priority wells so the sag reads clearly.
    const m = Math.sqrt(w.mass);
    const sigma = pitch * (2.4 + 4.2 * m);
    // Gaussian radial pull stays order-preserving while amp < ~1.6 sigma.
    const amp = Math.min(cap * m, sigma * 0.85);
    const pull = amp * Math.exp(-r2 / (2 * sigma * sigma));
    const r = Math.sqrt(r2);
    px += (dx / r) * Math.min(pull, r * 0.6);
    py += (dy / r) * Math.min(pull, r * 0.6);
  }
  const plen = Math.hypot(px, py);
  if (plen > cap) {
    const s = cap / plen;
    px *= s;
    py *= s;
  }
  return { x: x + px, y: y + py };
}

/** Heat ramp for dots near high-priority Steps: base grey, then yellow, then red. */
const HEAT_YELLOW = [222, 178, 48] as const;
const HEAT_RED = [214, 72, 58] as const;
const HEAT_BUCKETS = 8;
const HEAT_MIN = 0.1;

/** 0-1 priority heat at a lattice point: strongest nearby well wins. */
export function gridHeatAt(
  x: number,
  y: number,
  wells: readonly GridWell[],
  pitch: number,
): number {
  let heat = 0;
  for (let i = 0; i < wells.length; i++) {
    const w = wells[i]!;
    const dx = w.x - x;
    const dy = w.y - y;
    const sigma = pitch * (1.6 + 2.6 * Math.sqrt(w.mass));
    const h = w.mass * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
    if (h > heat) heat = h;
  }
  return heat;
}

function heatStyle(b: number): { color: string; alpha: number } {
  // b in 1..HEAT_BUCKETS -> t in (0,1]
  const t = b / HEAT_BUCKETS;
  const u = t < 0.5 ? 0 : (t - 0.5) / 0.5;
  const c = HEAT_YELLOW.map((v, i) => Math.round(v + (HEAT_RED[i]! - v) * u));
  return { color: `rgb(${c[0]}, ${c[1]}, ${c[2]})`, alpha: 0.32 + 0.5 * t };
}

function fillLayer(
  g: CanvasRenderingContext2D,
  pitch: number,
  wells: readonly GridWell[],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  r: number,
  baseColor: string,
  layerAlpha: number,
  /** Skip points that sit on the doubled lattice (they are drawn by the coarse pass). */
  skipCoarse = false,
) {
  const i0 = Math.floor(minX / pitch) - 1;
  const i1 = Math.ceil(maxX / pitch) + 1;
  const j0 = Math.floor(minY / pitch) - 1;
  const j1 = Math.ceil(maxY / pitch) + 1;
  const base = new Path2D();
  const hot: Path2D[] = [];
  for (let i = i0; i <= i1; i++) {
    const gx = i * pitch;
    for (let j = j0; j <= j1; j++) {
      if (skipCoarse && i % 2 === 0 && j % 2 === 0) continue;
      const gy = j * pitch;
      // Bend and heat use one world scale at every zoom, so LOD steps line up.
      const p = warpGridPoint(gx, gy, wells, GRAPH_GRID_BASE);
      const heat = wells.length ? gridHeatAt(gx, gy, wells, GRAPH_GRID_BASE) : 0;
      if (heat < HEAT_MIN) {
        base.moveTo(p.x + r, p.y);
        base.arc(p.x, p.y, r, 0, Math.PI * 2);
        continue;
      }
      const b = Math.min(HEAT_BUCKETS, Math.max(1, Math.ceil(heat * HEAT_BUCKETS)));
      const path = (hot[b] ??= new Path2D());
      const rr = r * (1 + 0.5 * heat);
      path.moveTo(p.x + rr, p.y);
      path.arc(p.x, p.y, rr, 0, Math.PI * 2);
    }
  }
  g.fillStyle = baseColor;
  g.globalAlpha = layerAlpha * 0.22;
  g.fill(base);
  for (let b = 1; b <= HEAT_BUCKETS; b++) {
    const path = hot[b];
    if (!path) continue;
    const st = heatStyle(b);
    g.fillStyle = st.color;
    g.globalAlpha = layerAlpha * st.alpha;
    g.fill(path);
  }
}

/**
 * Draw the paper dots in current world space (caller already set the camera
 * transform). Only lattice points that can land in the view are visited.
 */
export function drawDotGrid(
  g: CanvasRenderingContext2D,
  cam: Cam,
  cssW: number,
  cssH: number,
  wells: readonly GridWell[],
  theme: Theme,
): void {
  const k = cam.k || 1;
  if (cssW < 2 || cssH < 2) return;
  const pitch = graphGridWorldPitch(k);
  const alpha = graphGridLodAlpha(k);
  const pad = pitch;
  const minX = (0 - cam.x) / k - pad;
  const minY = (0 - cam.y) / k - pad;
  const maxX = (cssW - cam.x) / k + pad;
  const maxY = (cssH - cam.y) / k + pad;
  const r = DOT_R_PX / k;
  g.save();
  const baseColor = theme.muted || theme.fg;
  if (alpha >= 0.99) {
    fillLayer(g, pitch, wells, minX, minY, maxX, maxY, r, baseColor, 1);
  } else {
    // Coarse dots stay solid; only the in-between dots fade, so no dot is drawn twice.
    fillLayer(g, pitch * 2, wells, minX, minY, maxX, maxY, r, baseColor, 1);
    if (alpha > 0.01) {
      fillLayer(g, pitch, wells, minX, minY, maxX, maxY, r, baseColor, alpha, true);
    }
  }
  g.restore();
}
