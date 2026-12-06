/**
 * Fit a name into a pixel budget by cutting the middle, keeping the start
 * and the end (`Implement tex…sampling`).
 *
 * `measure` is typically `ctx.measureText(s).width` or a canvas helper
 * bound to a CSS font. The kept head/tail split is ~60/40 by character
 * count, favoring the head. Callers that paint every frame should cache
 * by font, width, and text.
 */
const ELLIPSIS = "…";
const HEAD_RATIO = 0.6;

export function middleEllipsis(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string {
  if (!(maxWidth > 0)) return "";
  if (text === "") return text;
  if (measure(text) <= maxWidth) return text;

  const chars = Array.from(text);
  const ellipsisWidth = measure(ELLIPSIS);
  if (ellipsisWidth >= maxWidth) return ELLIPSIS;

  let lo = 0;
  let hi = chars.length - 1;
  let best = ELLIPSIS;

  while (lo <= hi) {
    const keep = (lo + hi) >> 1;
    const shown = formatKept(chars, keep);
    if (measure(shown) <= maxWidth) {
      best = shown;
      lo = keep + 1;
    } else {
      hi = keep - 1;
    }
  }
  return best;
}

/**
 * Choose the on-screen name for a box of `maxWidth`.
 * A 0 or unknown width must not blank the name: return the full text
 * and mark `pending` so the DOM can CSS-clip it until a real measure.
 */
export function fitName(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): { text: string; pending: boolean } {
  if (!(maxWidth > 0)) return { text, pending: true };
  return { text: middleEllipsis(text, maxWidth, measure), pending: false };
}

function formatKept(chars: string[], keep: number): string {
  if (keep <= 0) return ELLIPSIS;
  let head = Math.round(keep * HEAD_RATIO);
  let tail = keep - head;
  if (keep >= 2) {
    if (head < 1) {
      head = 1;
      tail = keep - 1;
    } else if (tail < 1) {
      tail = 1;
      head = keep - 1;
    }
  }
  const start = chars.slice(0, head).join("");
  if (tail <= 0) return start + ELLIPSIS;
  return start + ELLIPSIS + chars.slice(chars.length - tail).join("");
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
const measureFnCache = new Map<string, (s: string) => number>();

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx !== undefined) return measureCtx;
  if (typeof document === "undefined") {
    measureCtx = null;
    return null;
  }
  const canvas = document.createElement("canvas");
  measureCtx = canvas.getContext("2d");
  return measureCtx;
}

/**
 * Width measure bound to a CSS font shorthand (`500 12px "Segoe UI", …`).
 * Cached per font. Falls back to a 7px-per-code-point estimate when no
 * Canvas 2D context is available (tests / non-DOM).
 */
export function measureWithFont(font: string): (s: string) => number {
  const hit = measureFnCache.get(font);
  if (hit) return hit;
  const fn = (s: string) => {
    const ctx = getMeasureCtx();
    if (!ctx) return Array.from(s).length * 7;
    if (ctx.font !== font) ctx.font = font;
    return ctx.measureText(s).width;
  };
  measureFnCache.set(font, fn);
  return fn;
}
