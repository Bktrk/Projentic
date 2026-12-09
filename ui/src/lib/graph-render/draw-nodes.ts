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

/** Card opacity at farthest zoom (graph-view SCALE_MIN). Session-only. */
export const DEFAULT_CARD_FADE_MIN = 0.15;
/** Zoom at and above this is full card opacity. */
export const CARD_FADE_FULL_ZOOM = 1;
/** Farthest graph zoom; matches graph-view SCALE_MIN. */
export const CARD_FADE_FAR_ZOOM = 0.25;

let cardFadeMin = DEFAULT_CARD_FADE_MIN;

export function getCardFadeMin(): number {
  return cardFadeMin;
}

export function setCardFadeMin(v: number): void {
  if (!Number.isFinite(v)) {
    cardFadeMin = DEFAULT_CARD_FADE_MIN;
    return;
  }
  cardFadeMin = Math.max(0, Math.min(1, v));
}

export function resetCardFadeMin(): void {
  cardFadeMin = DEFAULT_CARD_FADE_MIN;
}

/**
 * Card fill+label opacity for the current zoom.
 * 1 at normal zoom, eases to `minOp` at the farthest zoom. No snapping.
 */
export function cardFadeOpacity(k: number, minOp = cardFadeMin): number {
  const zoom = k || 1;
  const lo = Math.max(0, Math.min(1, minOp));
  if (zoom >= CARD_FADE_FULL_ZOOM) return 1;
  if (zoom <= CARD_FADE_FAR_ZOOM) return lo;
  const t =
    (zoom - CARD_FADE_FAR_ZOOM) / (CARD_FADE_FULL_ZOOM - CARD_FADE_FAR_ZOOM);
  const s = t * t * (3 - 2 * t);
  return lo + (1 - lo) * s;
}

/**
 * Paint node cards in array order (later = on top).
 * `pos` is ForceBody center, same as SVG `n.x`/`n.y`.
 */
export function drawNodes(
  ctx: CanvasRenderingContext2D,
  nodes: SceneNode[],
  pos: Map<string, { x: number; y: number }>,
  theme: Theme,
): void {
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

    ctx.save();
    ctx.globalAlpha *= n.rectOpacity;
    ctx.fillStyle = n.fill;
    ctx.strokeStyle = n.strokeColor;
    ctx.lineWidth = n.strokeWidth;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.roundRect(0, 0, NODE_W, NODE_H, CARD_RX);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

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
