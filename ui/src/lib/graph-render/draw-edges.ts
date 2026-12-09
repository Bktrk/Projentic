import { depthVisualRect, rectEdge } from "./graph-geometry";
import type { SceneEdge, SceneNode, Theme } from "./types";

/**
 * SVG marker: `viewBox="0 0 10 10"` `markerWidth/Height="8"` `refX="9"` `refY="5"`
 * `orient="auto"` `markerUnits="userSpaceOnUse"` path `M0 1.2 L10 5 L0 8.8z`.
 */
const ARROW_VIEWBOX = 10;
const ARROW_SIZE = 8;
const ARROW_REF_X = 9;
const ARROW_REF_Y = 5;
const ARROW_SCALE = ARROW_SIZE / ARROW_VIEWBOX;
/** World-space distance from line end back to the triangle base (`refX * scale`). */
const ARROW_BACK = ARROW_REF_X * ARROW_SCALE;

type Pt = { x: number; y: number };

function clipEnds(
  from: string,
  to: string,
  nodes: Map<string, SceneNode>,
  pos: Map<string, Pt>,
): { start: Pt; end: Pt; fromOp: number; toOp: number } | null {
  const aPos = pos.get(from);
  const bPos = pos.get(to);
  const a = nodes.get(from);
  const b = nodes.get(to);
  if (!aPos || !bPos || !a || !b) return null;
  const va = depthVisualRect(aPos.x, aPos.y, {
    scale: a.depthScale,
    ty: a.depthTy,
  });
  const vb = depthVisualRect(bPos.x, bPos.y, {
    scale: b.depthScale,
    ty: b.depthTy,
  });
  const start = rectEdge(
    { x: vb.cx, y: vb.cy },
    { x: va.cx, y: va.cy },
    va.hw,
    va.hh,
  );
  const end = rectEdge(
    { x: va.cx, y: va.cy },
    { x: vb.cx, y: vb.cy },
    vb.hw,
    vb.hh,
  );
  return { start, end, fromOp: a.depthOp, toOp: b.depthOp };
}

function addFadeStops(g: CanvasGradient, edge: SceneEdge): void {
  const fade = Math.max(0, Math.min(100, edge.fadeEnd));
  const midIn = Math.max(0, fade - 3) / 100;
  const midOut = fade / 100;
  g.addColorStop(0, edge.inShade);
  g.addColorStop(midIn, edge.inShade);
  g.addColorStop(midOut, edge.outShade);
  g.addColorStop(1, edge.outShade);
}

function paintArrow(
  ctx: CanvasRenderingContext2D,
  start: Pt,
  end: Pt,
  fill: string,
): void {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  ctx.save();
  ctx.translate(end.x, end.y);
  ctx.rotate(angle);
  ctx.scale(ARROW_SCALE, ARROW_SCALE);
  ctx.translate(-ARROW_REF_X, -ARROW_REF_Y);
  ctx.beginPath();
  ctx.moveTo(0, 1.2);
  ctx.lineTo(10, 5);
  ctx.lineTo(0, 8.8);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Edges under nodes. Positions are node centers (`ForceBody.x/y`, same as
 * graph-view `n.x/n.y`); the SVG `<g>` is `translate(x-NODE_W/2, y-NODE_H/2+ty)`.
 * Caller has already set the camera transform — draw in world units.
 *
 * Line + arrow share one `globalAlpha` like the SVG `<line opacity>` + marker.
 * The stroke is shortened so the round cap sits against the arrow base and
 * does not double-blend with the filled head.
 */
export function drawEdges(
  ctx: CanvasRenderingContext2D,
  edges: SceneEdge[],
  nodes: Map<string, SceneNode>,
  pos: Map<string, Pt>,
  _theme: Theme,
): void {
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const veil = edge.groupOpacity ?? 1;
    if (veil <= 0) continue;
    const clipped = clipEnds(edge.from, edge.to, nodes, pos);
    if (!clipped) continue;
    if (clipped.fromOp <= 0 || clipped.toOp <= 0) continue;
    if (edge.depthOp <= 0) continue;
    const { start, end } = clipped;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;

    const ux = dx / len;
    const uy = dy / len;
    // Round cap radius past the shortened end; keep the cap outside the head.
    const cut = Math.min(len, ARROW_BACK + edge.width / 2);
    const lineEndX = end.x - ux * cut;
    const lineEndY = end.y - uy * cut;

    ctx.save();
    ctx.globalAlpha *= edge.opacity * veil;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = edge.width;
    if (edge.dash) ctx.setLineDash([edge.dash[0], edge.dash[1]]);
    else ctx.setLineDash([]);

    if (edge.mode === "plain") {
      const g = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
      addFadeStops(g, edge);
      ctx.strokeStyle = g;
    } else {
      ctx.strokeStyle = edge.solidStroke;
    }

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(lineEndX, lineEndY);
    ctx.stroke();

    paintArrow(ctx, start, end, edge.arrowFill);
    ctx.restore();
  }
}

/**
 * Selection marquee in world space. SVG: accent@16% fill, accent stroke,
 * `strokeWidth={1.2/k}` `strokeDasharray={`${5/k} ${3/k}`}`.
 */
export function drawMarquee(
  ctx: CanvasRenderingContext2D,
  m: { x: number; y: number; w: number; h: number } | null,
  theme: Theme,
  k: number,
): void {
  if (!m || m.w + m.h <= 0) return;
  const zoom = k || 1;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = `color-mix(in oklab, ${theme.accent} 16%, transparent)`;
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 1.2 / zoom;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.setLineDash([5 / zoom, 3 / zoom]);
  ctx.beginPath();
  ctx.rect(m.x, m.y, m.w, m.h);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
