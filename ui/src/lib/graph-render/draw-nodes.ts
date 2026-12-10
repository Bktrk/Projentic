/**
 * Canvas2D node cards. Visual numbers match the SVG `<g id="nodes">` block
 * in graph-view.tsx. Caller has already set
 * `ctx.setTransform(dpr*k, 0, 0, dpr*k, dpr*cam.x, dpr*cam.y)` — draw in
 * world units. Do not round positions: rounding at fractional DPR blurs text.
 */
import { middleEllipsis } from "../middle-ellipsis";
import { NODE_H, NODE_W } from "./graph-geometry";
import type { SceneNode, Theme } from "./types";

/** SVG `<rect rx={10}>`. */
const CARD_RX = 10;
/** Badge `cx={14} cy={h/2} r={4.5}`. */
const BADGE_X = 14;
const BADGE_Y = NODE_H / 2;
const BADGE_R = 4.5;
/** Pin `cx={w-12} cy={h-11}`; visual r=3.2, SVG hit r=10. */
const PIN_X = NODE_W - 12;
const PIN_Y = NODE_H - 11;
const PIN_R = 3.2;
const PIN_HIT_R = 10;
/** Label `x={26} y={h/2+4}` (SVG alphabetic baseline). */
export const LABEL_X = 26;
const LABEL_Y = NODE_H / 2 + 4;
/** Right inset so the name stays inside the card (~16ch at 12px). */
export const LABEL_RIGHT_PAD = 14;
/** Pixel budget for the node name. */
export const LABEL_MAX_WIDTH = NODE_W - LABEL_X - LABEL_RIGHT_PAD;
/** Hollow ring on the right edge for nodes with cross-project links. */
const OUTSIDE_X = NODE_W - 10;
const OUTSIDE_Y = NODE_H / 2;
const OUTSIDE_R = 3.5;
const OUTSIDE_STROKE = 1.25;

/** `ctx.font` shorthands, keyed by size+weight for the current family. */
const fontCache = new Map<string, string>();
let fontCacheFamily = "";

function fontShorthand(size: number, weight: number, family: string): string {
  if (family !== fontCacheFamily) {
    fontCache.clear();
    fontCacheFamily = family;
  }
  const key = `${size}\0${weight}`;
  let font = fontCache.get(key);
  if (font === undefined) {
    font = `${weight} ${size}px ${family}`;
    fontCache.set(key, font);
  }
  return font;
}

const fittedLabelCache = new Map<string, string>();
const FITTED_LABEL_CACHE_MAX = 2048;

function fitNodeLabel(
  text: string,
  font: string,
  measure: (s: string) => number,
): string {
  const key = `${font}\0${LABEL_MAX_WIDTH}\0${text}`;
  const hit = fittedLabelCache.get(key);
  if (hit !== undefined) return hit;
  const fitted = middleEllipsis(text, LABEL_MAX_WIDTH, measure);
  if (fittedLabelCache.size >= FITTED_LABEL_CACHE_MAX) fittedLabelCache.clear();
  fittedLabelCache.set(key, fitted);
  return fitted;
}

/**
 * SVG/CSS `text-decoration: line-through` without a native Canvas equivalent.
 * Position: half x-height above the alphabetic baseline (CSS fallback when the
 * font strikeout offset is not exposed). Thickness: 1/12 of the em square from
 * `fontBoundingBox` (≈1px at the SVG's 12px font).
 */
function drawLabelStrike(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontSize: number,
): void {
  const textMetrics = ctx.measureText(text);
  const xMetrics = ctx.measureText("x");
  const xHeight = xMetrics.actualBoundingBoxAscent;
  const offset = xHeight > 0 ? xHeight / 2 : fontSize * 0.25;
  const em =
    textMetrics.fontBoundingBoxAscent + textMetrics.fontBoundingBoxDescent;
  const thickness = em > 0 ? em / 12 : fontSize / 12;
  ctx.fillRect(x, y - offset - thickness / 2, textMetrics.width, thickness);
}

/** Zoom at and above this is a full card (same as today). */
export const LOD_FULL_K = 0.5;
/** Zoom at and below this is a solid square; between this and `LOD_FULL_K` morphs. */
export const LOD_SQUARE_K = 0.35;
/** Square size in CSS pixels (world = this / k). Mid of the 10–14px range. */
export const LOD_SQUARE_SCREEN_PX = 12;
/** Square corner radius in CSS pixels (world = this / k). */
export const LOD_SQUARE_RX_SCREEN_PX = 2;
/** Minimum hit square in CSS pixels so tiny squares stay easy to grab. */
export const LOD_HIT_MIN_SCREEN_PX = 16;

/**
 * Smoothstep 0 (full card) → 1 (square).
 * 0 at k >= 0.5, 1 at k <= 0.35, continuous in between.
 */
export function nodeLodT(k: number): number {
  const zoom = k > 0 ? k : 1;
  if (zoom >= LOD_FULL_K) return 0;
  if (zoom <= LOD_SQUARE_K) return 1;
  const u = (LOD_FULL_K - zoom) / (LOD_FULL_K - LOD_SQUARE_K);
  return u * u * (3 - 2 * u);
}

/** World-space square size at zoom k (ignores depth; uniform on screen). */
export function lodSquareWorld(k: number): number {
  const zoom = k > 0 ? k : 1;
  return LOD_SQUARE_SCREEN_PX / zoom;
}

/** World-space square corner radius at zoom k. */
export function lodSquareRxWorld(k: number): number {
  const zoom = k > 0 ? k : 1;
  return LOD_SQUARE_RX_SCREEN_PX / zoom;
}

export type LodHitSize = { hw: number; hh: number; rx: number };

/**
 * Hit half-extents at zoom k. Drawn size, then floored to ~16 screen px.
 * Writes into `out` (no allocation). `lod` is `nodeLodT(k)`.
 */
export function lodHitSize(
  depthScale: number,
  k: number,
  lod: number,
  out: LodHitSize,
): void {
  const zoom = k > 0 ? k : 1;
  const sc = depthScale || 1;
  const sq = LOD_SQUARE_SCREEN_PX / zoom;
  const sqRx = LOD_SQUARE_RX_SCREEN_PX / zoom;
  const cardW = NODE_W * sc;
  const cardH = NODE_H * sc;
  const w = cardW + (sq - cardW) * lod;
  const h = cardH + (sq - cardH) * lod;
  const minHalf = LOD_HIT_MIN_SCREEN_PX / zoom / 2;
  out.hw = w * 0.5 < minHalf ? minHalf : w * 0.5;
  out.hh = h * 0.5 < minHalf ? minHalf : h * 0.5;
  out.rx = CARD_RX * sc + (sqRx - CARD_RX * sc) * lod;
}

/**
 * Solid squares, world space. No save/restore, no text, no per-node alloc.
 * Cheaper than cards: one fillStyle + roundRect + fill per node.
 */
function drawNodeSquares(
  ctx: CanvasRenderingContext2D,
  nodes: SceneNode[],
  pos: Map<string, { x: number; y: number }>,
  zoom: number,
): void {
  const size = LOD_SQUARE_SCREEN_PX / zoom;
  const rx = LOD_SQUARE_RX_SCREEN_PX / zoom;
  const hw = size * 0.5;
  const baseAlpha = ctx.globalAlpha;
  let lastMul = 1;
  let lastFill = "";
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const veil = n.groupOpacity ?? 1;
    if (n.depthOp <= 0 || veil <= 0 || n.rectOpacity <= 0) continue;
    const p = pos.get(n.id);
    if (!p) continue;
    const sc = n.depthScale;
    const cx = p.x - NODE_W / 2 + (NODE_W / 2) * sc;
    const cy = p.y - NODE_H / 2 + n.depthTy + (NODE_H / 2) * sc;
    const mul = veil * n.rectOpacity;
    if (mul !== lastMul) {
      ctx.globalAlpha = baseAlpha * mul;
      lastMul = mul;
    }
    if (n.fill !== lastFill) {
      ctx.fillStyle = n.fill;
      lastFill = n.fill;
    }
    ctx.beginPath();
    ctx.roundRect(cx - hw, cy - hw, size, size, rx);
    ctx.fill();
  }
  if (lastMul !== 1) ctx.globalAlpha = baseAlpha;
}

/**
 * Paint node cards in array order (later = on top).
 * `pos` is ForceBody center, same as SVG `n.x`/`n.y`.
 * `k` is camera zoom; at k >= 0.5 this matches the previous card draw exactly.
 */
export function drawNodes(
  ctx: CanvasRenderingContext2D,
  nodes: SceneNode[],
  pos: Map<string, { x: number; y: number }>,
  theme: Theme,
  k = 1,
): void {
  const zoom = k > 0 ? k : 1;
  const lod = nodeLodT(zoom);
  if (lod >= 1) {
    drawNodeSquares(ctx, nodes, pos, zoom);
    return;
  }

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const veil = n.groupOpacity ?? 1;
    if (n.depthOp <= 0 || veil <= 0) continue;
    const p = pos.get(n.id);
    if (!p) continue;

    ctx.save();
    // SVG: translate(x - w/2, y - h/2 + depthTy) scale(depthScale)
    ctx.translate(p.x - NODE_W / 2, p.y - NODE_H / 2 + n.depthTy);
    ctx.scale(n.depthScale, n.depthScale);
    // Veil covers text and badge. rectOpacity still fades only the rect.
    // Multiply so a parent scene alpha (hide-all-Systems) is inherited.
    if (veil !== 1) ctx.globalAlpha *= veil;

    let rectX = 0;
    let rectY = 0;
    let rectW = NODE_W;
    let rectH = NODE_H;
    let rectRx = CARD_RX;
    if (lod > 0) {
      const sc = n.depthScale || 1;
      const sqLocal = LOD_SQUARE_SCREEN_PX / zoom / sc;
      rectW = NODE_W + (sqLocal - NODE_W) * lod;
      rectH = NODE_H + (sqLocal - NODE_H) * lod;
      rectX = (NODE_W - rectW) * 0.5;
      rectY = (NODE_H - rectH) * 0.5;
      rectRx =
        CARD_RX + (LOD_SQUARE_RX_SCREEN_PX / zoom / sc - CARD_RX) * lod;
    }

    ctx.save();
    ctx.globalAlpha *= n.rectOpacity;
    ctx.fillStyle = n.fill;
    ctx.strokeStyle = n.strokeColor;
    ctx.lineWidth = n.strokeWidth;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.roundRect(rectX, rectY, rectW, rectH, rectRx);
    ctx.fill();
    if (lod > 0) ctx.globalAlpha *= 1 - lod;
    ctx.stroke();
    ctx.restore();

    if (lod > 0) ctx.globalAlpha *= 1 - lod;

    ctx.fillStyle = n.badgeFill;
    ctx.beginPath();
    ctx.arc(BADGE_X, BADGE_Y, BADGE_R, 0, Math.PI * 2);
    ctx.fill();

    if (n.outsideLinks > 0) {
      ctx.save();
      ctx.strokeStyle = n.projectTint ?? n.badgeFill;
      ctx.lineWidth = OUTSIDE_STROKE;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(OUTSIDE_X, OUTSIDE_Y, OUTSIDE_R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (n.pinned) {
      ctx.fillStyle = n.pinHitFill;
      ctx.beginPath();
      ctx.arc(PIN_X, PIN_Y, PIN_HIT_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = n.pinFill;
      ctx.beginPath();
      ctx.arc(PIN_X, PIN_Y, PIN_R, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = fontShorthand(n.labelSize, n.labelWeight, theme.font);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = n.labelFill;
    const label = fitNodeLabel(
      n.label,
      ctx.font,
      (s) => ctx.measureText(s).width,
    );
    ctx.fillText(label, LABEL_X, LABEL_Y);
    if (n.labelStrike) {
      drawLabelStrike(ctx, label, LABEL_X, LABEL_Y, n.labelSize);
    }

    ctx.restore();
  }
}
