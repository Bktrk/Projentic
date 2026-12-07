/**
 * Region paint tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import {
  drawRegions,
  REGION_LABEL_MIN_SCREEN_PX,
  type SceneRegionWithPath,
} from "./draw-regions";
import type { SceneRegion, Theme } from "./types";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
}

function assertEqual<T>(a: T, b: T, msg: string) {
  if (a !== b) fail(`${msg}: ${String(a)} vs ${String(b)}`);
}

type Op = Record<string, unknown> & { op: string };

type CtxState = {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  dash: number[];
};

function recordingCtx() {
  const ops: Op[] = [];
  const stack: CtxState[] = [];
  const state: CtxState = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    dash: [],
  };
  const snap = () => ({ ...state, dash: state.dash.slice() });
  const ctx = {
    ops,
    roundRect(
      x: number,
      y: number,
      w: number,
      h: number,
      r: number | number[],
    ) {
      ops.push({ op: "roundRect", x, y, w, h, r });
    },
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = v;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = v;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
    },
    get lineCap() {
      return state.lineCap;
    },
    set lineCap(v: string) {
      state.lineCap = v;
    },
    get lineJoin() {
      return state.lineJoin;
    },
    set lineJoin(v: string) {
      state.lineJoin = v;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v;
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: string) {
      state.textAlign = v;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: string) {
      state.textBaseline = v;
    },
    save() {
      stack.push(snap());
      ops.push({ op: "save" });
    },
    restore() {
      const prev = stack.pop();
      if (prev) Object.assign(state, prev);
      ops.push({ op: "restore" });
    },
    beginPath() {
      ops.push({ op: "beginPath" });
    },
    moveTo(x: number, y: number) {
      ops.push({ op: "moveTo", x, y });
    },
    lineTo(x: number, y: number) {
      ops.push({ op: "lineTo", x, y });
    },
    bezierCurveTo(
      cp1x: number,
      cp1y: number,
      cp2x: number,
      cp2y: number,
      x: number,
      y: number,
    ) {
      ops.push({ op: "bezierCurveTo", cp1x, cp1y, cp2x, cp2y, x, y });
    },
    closePath() {
      ops.push({ op: "closePath" });
    },
    arc(x: number, y: number, r: number, a0: number, a1: number) {
      ops.push({ op: "arc", x, y, r, a0, a1 });
    },
    stroke() {
      ops.push({
        op: "stroke",
        strokeStyle: state.strokeStyle,
        lineWidth: state.lineWidth,
        globalAlpha: state.globalAlpha,
      });
    },
    fill() {
      ops.push({
        op: "fill",
        fillStyle: state.fillStyle,
        globalAlpha: state.globalAlpha,
      });
    },
    fillText(text: string, x: number, y: number) {
      ops.push({
        op: "fillText",
        text,
        x,
        y,
        font: state.font,
        fillStyle: state.fillStyle,
        globalAlpha: state.globalAlpha,
        textBaseline: state.textBaseline,
      });
    },
    setLineDash(d: number[]) {
      state.dash = d.slice();
    },
    clip() {
      ops.push({ op: "clip" });
    },
  };
  return ctx;
}

const theme: Theme = {
  accent: "rgb(80, 160, 255)",
  fg: "rgb(232, 234, 237)",
  card: "rgb(21, 24, 32)",
  border: "rgb(42, 46, 56)",
  glass: "40%",
  font: '"Segoe UI", system-ui, sans-serif',
};

function region(extra: Partial<SceneRegionWithPath> = {}): SceneRegionWithPath {
  return {
    projectId: "p1",
    minX: 10,
    minY: 20,
    maxX: 210,
    maxY: 140,
    tint: "#7c3aed",
    name: "Alpha",
    shape: "rect",
    fill: "rgba(21,24,32,0.4)",
    stroke: "#7c3aed",
    strokeWidth: 1.5,
    opacity: 0.85,
    rx: 12,
    dotFill: "#7c3aed",
    labelFill: "rgba(232,234,237,0.72)",
    labelSize: 11,
    labelWeight: 600,
    ...extra,
  };
}

function asCtx(c: ReturnType<typeof recordingCtx>): CanvasRenderingContext2D {
  return c as unknown as CanvasRenderingContext2D;
}

function testRoundedRectFrame() {
  const ctx = recordingCtx();
  drawRegions(asCtx(ctx), [region()], theme);
  const rr = ctx.ops.find((o) => o.op === "roundRect");
  assert(rr, "roundRect");
  assertEqual(rr.x, 10, "minX");
  assertEqual(rr.y, 20, "minY");
  assertEqual(rr.w, 200, "width");
  assertEqual(rr.h, 120, "height");
  assertEqual(rr.r, 12, "rx 12");
  const fills = ctx.ops.filter((o) => o.op === "fill");
  const strokes = ctx.ops.filter((o) => o.op === "stroke");
  assert(fills.length >= 2, "frame fill + dot fill");
  assertEqual(fills[0].fillStyle as string, "rgba(21,24,32,0.4)", "frame fill");
  assertClose(fills[0].globalAlpha as number, 0.85, "frame opacity");
  assertEqual(strokes[0].strokeStyle as string, "#7c3aed", "tint stroke");
  assertClose(strokes[0].lineWidth as number, 1.5, "1.5px");
  assertClose(strokes[0].globalAlpha as number, 0.85, "stroke opacity");
}

function testDotAndLabelUnfaded() {
  const ctx = recordingCtx();
  drawRegions(asCtx(ctx), [region()], theme);
  const arc = ctx.ops.find((o) => o.op === "arc");
  assert(arc, "tint dot");
  assertClose(arc.x as number, 10 + 14, "dot cx");
  assertClose(arc.y as number, 20 + 16, "dot cy");
  assertClose(arc.r as number, 4, "dot r");
  const fills = ctx.ops.filter((o) => o.op === "fill");
  const dotFill = fills[1];
  assertEqual(dotFill.fillStyle as string, "#7c3aed", "dotFill");
  assertClose(dotFill.globalAlpha as number, 1, "dot is not frame-faded");
  const text = ctx.ops.find((o) => o.op === "fillText");
  assert(text, "label");
  assertEqual(text.text as string, "Alpha", "name");
  assertClose(text.x as number, 10 + 24, "label x");
  assertClose(text.y as number, 20 + 20, "label y");
  assertEqual(
    text.font as string,
    `600 11px "Segoe UI", system-ui, sans-serif`,
    "11px w600 theme.font",
  );
  assertClose(text.globalAlpha as number, 1, "label is not frame-faded");
  assertEqual(text.fillStyle as string, "rgba(232,234,237,0.72)", "labelFill");
  assertEqual(text.textBaseline as string, "alphabetic", "SVG default baseline");
}

function testBlobPath() {
  const ctx = recordingCtx();
  const r = region({
    shape: "blob",
    d: "M0 0C1 2 3 4 5 6C7 8 9 10 0 0Z",
  });
  drawRegions(asCtx(ctx), [r as SceneRegion], theme);
  assert(
    !ctx.ops.some((o) => o.op === "roundRect"),
    "blob is not a rounded rect",
  );
  const move = ctx.ops.find((o) => o.op === "moveTo");
  assert(move, "blob M");
  assertClose(move.x as number, 0, "M x");
  assertClose(move.y as number, 0, "M y");
  // The frame path is traced once to paint and once more to clip the label.
  const firstStroke = ctx.ops.findIndex((o) => o.op === "stroke");
  const curves = ctx.ops
    .slice(0, firstStroke)
    .filter((o) => o.op === "bezierCurveTo");
  assertEqual(curves.length, 2, "two cubics");
  assertClose(curves[0].cp1x as number, 1, "c1x");
  assertClose(curves[0].x as number, 5, "p2x");
  assertClose(curves[1].x as number, 0, "close cubic");
  assert(ctx.ops.some((o) => o.op === "closePath"), "Z");
  const strokes = ctx.ops.filter((o) => o.op === "stroke");
  assertEqual(strokes.length, 1, "blob frame stroked");
  assertClose(strokes[0].globalAlpha as number, 0.85, "blob frame opacity");
}

function testBlobEmptyPathSkipsFrame() {
  const ctx = recordingCtx();
  drawRegions(
    asCtx(ctx),
    [region({ shape: "blob", d: "" }) as SceneRegion],
    theme,
  );
  assert(
    !ctx.ops.some((o) => o.op === "stroke"),
    "empty blob d skips the frame stroke",
  );
  assert(
    !ctx.ops.some((o) => o.op === "roundRect"),
    "empty blob is not a rect fallback",
  );
  const arc = ctx.ops.find((o) => o.op === "arc");
  const text = ctx.ops.find((o) => o.op === "fillText");
  assert(arc, "dot still drawn");
  assert(text, "label still drawn");
}

function testZoomedOutStrokeAndLabel() {
  const ctx = recordingCtx();
  const k = 0.25;
  drawRegions(asCtx(ctx), [region()], theme, k);
  const strokes = ctx.ops.filter((o) => o.op === "stroke");
  assertClose((strokes[0].lineWidth as number) * k, 1.5, "stroke stays 1.5 screen px");
  const arc = ctx.ops.find((o) => o.op === "arc")!;
  const text = ctx.ops.find((o) => o.op === "fillText")!;
  const s = REGION_LABEL_MIN_SCREEN_PX / (11 * k);
  assertClose(arc.r as number, 4 * s, "dot grows with the label");
  assertClose(text.x as number, 10 + 24 * s, "label offset scales");
  assert(String(text.font).includes(`${11 * s}px`), "label font at min screen size");
  assert(ctx.ops.some((o) => o.op === "clip"), "label and dot clip to the frame");
}

function testNormalZoomUnchanged() {
  const ctx = recordingCtx();
  drawRegions(asCtx(ctx), [region()], theme, 1);
  const arc = ctx.ops.find((o) => o.op === "arc")!;
  assertClose(arc.r as number, 4, "dot r4 at k=1");
  assertClose(arc.x as number, 10 + 14, "dot cx at k=1");
  const strokes = ctx.ops.filter((o) => o.op === "stroke");
  assertClose(strokes[0].lineWidth as number, 1.5, "1.5 at k=1");
}

const tests: [string, () => void][] = [
  ["zoomed out: 1.5 screen-px stroke, min-size label and dot, clipped", testZoomedOutStrokeAndLabel],
  ["k=1 looks the same as before", testNormalZoomUnchanged],
  ["rounded rect rx12, fill, tint stroke 1.5, opacity 0.85", testRoundedRectFrame],
  ["tint dot r4 and label 11px w600 are not frame-faded", testDotAndLabelUnfaded],
  ["blob shape traces the SVG path d", testBlobPath],
  ["blob with empty d skips the frame like SVG d=\"\"", testBlobEmptyPathSkipsFrame],
];

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`not ok  ${name}`);
    console.error(err);
  }
}
if (failed) throw new Error(`${failed} failed`);
console.log(`${tests.length} passed`);
