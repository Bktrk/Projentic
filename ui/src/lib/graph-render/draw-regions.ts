import type { SceneRegion, Theme } from "./types";

/**
 * `SceneRegion` has no blob path field. Attach the SVG `d` from
 * `blobFromMembers` / `smoothClosedPath` at paint time (canvas renderer).
 */
export type SceneRegionWithPath = SceneRegion & {
  /** Closed SVG path (`M…C…Z`). Used when `shape === "blob"`. Empty skips the frame. */
  d?: string;
};

function regionPath(r: SceneRegion): string | undefined {
  const extra = r as SceneRegionWithPath;
  return typeof extra.d === "string" ? extra.d : undefined;
}

/**
 * Trace absolute/relative M/L/C/Z (the blob path is absolute M/C/Z).
 * Returns false when `d` is empty or has no drawable commands.
 */
function traceSvgPath(ctx: CanvasRenderingContext2D, d: string): boolean {
  const input = d.trim();
  if (!input) return false;
  const tokens = input.match(
    /[MmLlCcZz]|[+-]?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/g,
  );
  if (!tokens || tokens.length === 0) return false;

  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let drew = false;

  const isCmd = (t: string | undefined) => !!t && /[MmLlCcZz]/.test(t);
  const num = (): number | null => {
    if (i >= tokens.length || isCmd(tokens[i])) return null;
    const n = Number(tokens[i++]);
    return Number.isFinite(n) ? n : null;
  };

  ctx.beginPath();
  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === "Z" || cmd === "z") {
        ctx.closePath();
        cx = startX;
        cy = startY;
        continue;
      }
    }
    if (!cmd) break;
    if (cmd === "M" || cmd === "m") {
      const rel = cmd === "m";
      const x = num();
      const y = num();
      if (x === null || y === null) break;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      ctx.moveTo(cx, cy);
      startX = cx;
      startY = cy;
      drew = true;
      cmd = rel ? "l" : "L";
    } else if (cmd === "L" || cmd === "l") {
      const rel = cmd === "l";
      const x = num();
      const y = num();
      if (x === null || y === null) break;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      ctx.lineTo(cx, cy);
      drew = true;
    } else if (cmd === "C" || cmd === "c") {
      const rel = cmd === "c";
      const x1 = num();
      const y1 = num();
      const x2 = num();
      const y2 = num();
      const x = num();
      const y = num();
      if (
        x1 === null ||
        y1 === null ||
        x2 === null ||
        y2 === null ||
        x === null ||
        y === null
      ) {
        break;
      }
      const p1x = rel ? cx + x1 : x1;
      const p1y = rel ? cy + y1 : y1;
      const p2x = rel ? cx + x2 : x2;
      const p2y = rel ? cy + y2 : y2;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      ctx.bezierCurveTo(p1x, p1y, p2x, p2y, cx, cy);
      drew = true;
    } else {
      break;
    }
  }
  return drew;
}

function paintFrame(
  ctx: CanvasRenderingContext2D,
  r: SceneRegion,
): void {
  ctx.save();
  ctx.globalAlpha = r.opacity;
  ctx.fillStyle = r.fill;
  ctx.strokeStyle = r.stroke;
  ctx.lineWidth = r.strokeWidth;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  ctx.setLineDash([]);

  if (r.shape === "blob") {
    const d = regionPath(r);
    if (!d || !traceSvgPath(ctx, d)) {
      ctx.restore();
      return;
    }
  } else {
    const w = r.maxX - r.minX;
    const h = r.maxY - r.minY;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(r.minX, r.minY, w, h, r.rx);
    } else {
      roundedRectPath(ctx, r.minX, r.minY, w, h, r.rx);
    }
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
): void {
  const r = Math.max(0, Math.min(rx, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * Project frames under edges. SVG: rect `rx=12` (or live blob `<path>`), fill
 * glass card, stroke tint 1.5px, frame opacity 0.85; tint dot r=4 at
 * (minX+14, minY+16); label 11px w600 at (minX+24, minY+20).
 * Frame opacity does not apply to the dot or label.
 */
export function drawRegions(
  ctx: CanvasRenderingContext2D,
  regions: SceneRegion[],
  theme: Theme,
): void {
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    paintFrame(ctx, r);

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = r.dotFill;
    ctx.beginPath();
    ctx.arc(r.minX + 14, r.minY + 16, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = r.labelFill;
    ctx.font = `${r.labelWeight} ${r.labelSize}px ${theme.font}`;
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(r.name, r.minX + 24, r.minY + 20);
    ctx.restore();
  }
}
