/**
 * Edge / marquee paint tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import { depthVisualRect, rectEdge } from "./graph-geometry";
import { drawEdges, drawMarquee } from "./draw-edges";
import type { SceneEdge, SceneNode, Theme } from "./types";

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

type Grad = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  stops: { offset: number; color: string }[];
  addColorStop(offset: number, color: string): void;
};

type Op = Record<string, unknown> & { op: string };

type CtxState = {
  fillStyle: string | Grad;
  strokeStyle: string | Grad;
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
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string | Grad) {
      state.fillStyle = v;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string | Grad) {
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
    closePath() {
      ops.push({ op: "closePath" });
    },
    rect(x: number, y: number, w: number, h: number) {
      ops.push({ op: "rect", x, y, w, h });
    },
    stroke() {
      ops.push({
        op: "stroke",
        strokeStyle: state.strokeStyle,
        lineWidth: state.lineWidth,
        lineCap: state.lineCap,
        dash: state.dash.slice(),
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
      ops.push({ op: "fillText", text, x, y, font: state.font });
    },
    translate(x: number, y: number) {
      ops.push({ op: "translate", x, y });
    },
    rotate(a: number) {
      ops.push({ op: "rotate", a });
    },
    scale(x: number, y: number) {
      ops.push({ op: "scale", x, y });
    },
    setLineDash(d: number[]) {
      state.dash = d.slice();
      ops.push({ op: "setLineDash", dash: d.slice() });
    },
    getLineDash() {
      return state.dash.slice();
    },
    createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
      const g: Grad = {
        x0,
        y0,
        x1,
        y1,
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset, color });
        },
      };
      ops.push({ op: "createLinearGradient", x0, y0, x1, y1, grad: g });
      return g;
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

function sceneNode(
  id: string,
  extra: Partial<SceneNode> = {},
): SceneNode {
  return {
    id,
    kind: "task",
    label: id,
    badgeColor: null,
    projectTint: null,
    pinned: false,
    done: false,
    faded: false,
    selected: false,
    found: false,
    layer: 0,
    depthOp: 1,
    depthScale: 1,
    depthTy: 0,
    clickable: true,
    fill: "#111",
    strokeColor: "#222",
    strokeWidth: 1.25,
    rectOpacity: 1,
    badgeFill: "#6b7280",
    labelFill: "#eee",
    labelSize: 12,
    labelWeight: 500,
    labelStrike: false,
    pinFill: "#acc",
    pinHitFill: "#000",
    outsideLinks: 0,
    ...extra,
  };
}

function sceneEdge(
  from: string,
  to: string,
  extra: Partial<SceneEdge> = {},
): SceneEdge {
  return {
    from,
    to,
    kind: "dep",
    baseColor: "#4ade80",
    inShade: "#4ade80",
    outShade: "#c8f0d4",
    fadeEnd: 55,
    width: 1.4,
    mode: "plain",
    faded: false,
    depthOp: 1,
    opacity: 0.95,
    dash: null,
    arrowFill: "#c8f0d4",
    solidStroke: "#4ade80",
    ...extra,
  };
}

function asCtx(c: ReturnType<typeof recordingCtx>): CanvasRenderingContext2D {
  return c as unknown as CanvasRenderingContext2D;
}

function expectedClip(
  from: { x: number; y: number },
  to: { x: number; y: number },
  fromDepth?: { scale: number; ty: number } | null,
  toDepth?: { scale: number; ty: number } | null,
) {
  const va = depthVisualRect(from.x, from.y, fromDepth);
  const vb = depthVisualRect(to.x, to.y, toDepth);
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
  return { start, end };
}

const ARROW_BACK = 9 * (8 / 10);

function testHiddenWhenEndDepthOpZero() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b", { depthOp: 0 })],
  ]);
  const pos = new Map([
    ["a", { x: 100, y: 100 }],
    ["b", { x: 300, y: 100 }],
  ]);
  drawEdges(asCtx(ctx), [sceneEdge("a", "b")], nodes, pos, theme);
  assert(
    !ctx.ops.some((o) => o.op === "stroke" || o.op === "fill"),
    "no paint when an end depthOp is 0",
  );
}

function testHiddenWhenEdgeDepthOpZero() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b")],
  ]);
  const pos = new Map([
    ["a", { x: 100, y: 100 }],
    ["b", { x: 300, y: 100 }],
  ]);
  drawEdges(
    asCtx(ctx),
    [sceneEdge("a", "b", { depthOp: 0 })],
    nodes,
    pos,
    theme,
  );
  assert(
    !ctx.ops.some((o) => o.op === "stroke" || o.op === "fill"),
    "no paint when edge.depthOp is 0",
  );
}

function testSkipMissingPos() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b")],
  ]);
  const pos = new Map([["a", { x: 100, y: 100 }]]);
  drawEdges(asCtx(ctx), [sceneEdge("a", "b")], nodes, pos, theme);
  assert(ctx.ops.length === 0, "missing pos paints nothing");
}

function testClipsToDepthScaledCardEdges() {
  const ctx = recordingCtx();
  const from = { x: 100, y: 80 };
  const to = { x: 400, y: 80 };
  const fromDepth = { scale: 0.98, ty: 2 };
  const toDepth = { scale: 0.96, ty: 4 };
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a", { depthScale: 0.98, depthTy: 2, layer: 1 })],
    ["b", sceneNode("b", { depthScale: 0.96, depthTy: 4, layer: 2 })],
  ]);
  const pos = new Map([
    ["a", from],
    ["b", to],
  ]);
  const edge = sceneEdge("a", "b", { width: 1.4, opacity: 0.95 });
  drawEdges(asCtx(ctx), [edge], nodes, pos, theme);
  const { start, end } = expectedClip(from, to, fromDepth, toDepth);
  const move = ctx.ops.find((o) => o.op === "moveTo");
  const line = ctx.ops.find((o) => o.op === "lineTo");
  assert(move && line, "line path");
  assertClose(move.x as number, start.x, "clipped start x");
  assertClose(move.y as number, start.y, "clipped start y");
  const len = Math.hypot(end.x - start.x, end.y - start.y);
  const cut = ARROW_BACK + edge.width / 2;
  const ux = (end.x - start.x) / len;
  const uy = (end.y - start.y) / len;
  assertClose(line.x as number, end.x - ux * cut, "shortened end x");
  assertClose(line.y as number, end.y - uy * cut, "shortened end y");
}

function testPlainGradientStopsAlongEdge() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b")],
  ]);
  const pos = new Map([
    ["a", { x: 100, y: 100 }],
    ["b", { x: 300, y: 100 }],
  ]);
  const edge = sceneEdge("a", "b", {
    mode: "plain",
    fadeEnd: 55,
    inShade: "#111111",
    outShade: "#eeeeee",
  });
  drawEdges(asCtx(ctx), [edge], nodes, pos, theme);
  const { start, end } = expectedClip({ x: 100, y: 100 }, { x: 300, y: 100 });
  const gop = ctx.ops.find((o) => o.op === "createLinearGradient");
  assert(gop, "creates gradient");
  assertClose(gop.x0 as number, start.x, "grad x0");
  assertClose(gop.y0 as number, start.y, "grad y0");
  assertClose(gop.x1 as number, end.x, "grad x1");
  assertClose(gop.y1 as number, end.y, "grad y1");
  const g = gop.grad as Grad;
  assertEqual(g.stops.length, 4, "four SVG stops");
  assertClose(g.stops[0].offset, 0, "0%");
  assertEqual(g.stops[0].color, "#111111", "inShade at 0");
  assertClose(g.stops[1].offset, 0.52, "fadeEnd-3");
  assertEqual(g.stops[1].color, "#111111", "inShade at fade-3");
  assertClose(g.stops[2].offset, 0.55, "fadeEnd");
  assertEqual(g.stops[2].color, "#eeeeee", "outShade at fadeEnd");
  assertClose(g.stops[3].offset, 1, "100%");
  assertEqual(g.stops[3].color, "#eeeeee", "outShade at 100");
  const stroke = ctx.ops.find((o) => o.op === "stroke");
  assert(stroke, "stroked");
  assert(stroke.strokeStyle === g, "stroke uses the gradient");
}

function testSelectionModesSolidStroke() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b")],
    ["c", sceneNode("c")],
    ["d", sceneNode("d")],
  ]);
  const pos = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 300, y: 0 }],
    ["c", { x: 0, y: 200 }],
    ["d", { x: 300, y: 200 }],
  ]);
  drawEdges(
    asCtx(ctx),
    [
      sceneEdge("a", "b", {
        mode: "leaving",
        solidStroke: "out",
        arrowFill: "out",
        opacity: 0.95,
      }),
      sceneEdge("c", "d", {
        mode: "other",
        solidStroke: "accent28",
        arrowFill: "in",
        opacity: 0.35,
      }),
    ],
    nodes,
    pos,
    theme,
  );
  const strokes = ctx.ops.filter((o) => o.op === "stroke");
  assertEqual(strokes.length, 2, "two solid strokes");
  assertEqual(strokes[0].strokeStyle as string, "out", "leaving uses solidStroke");
  assertEqual(strokes[1].strokeStyle as string, "accent28", "other uses solidStroke");
  assert(
    !ctx.ops.some((o) => o.op === "createLinearGradient"),
    "no gradient in selection modes",
  );
}

function testDashRoundCapWidthOpacity() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b")],
  ]);
  const pos = new Map([
    ["a", { x: 100, y: 100 }],
    ["b", { x: 300, y: 100 }],
  ]);
  drawEdges(
    asCtx(ctx),
    [
      sceneEdge("a", "b", {
        kind: "mayUtilize",
        dash: [7, 5],
        width: 0.7,
        opacity: 0.7,
        mode: "plain",
      }),
    ],
    nodes,
    pos,
    theme,
  );
  const stroke = ctx.ops.find((o) => o.op === "stroke");
  assert(stroke, "stroked");
  assertEqual(stroke.lineCap as string, "round", "round caps");
  assertClose(stroke.lineWidth as number, 0.7, "width");
  assertEqual(stroke.globalAlpha as number, 0.7, "group opacity");
  const dash = stroke.dash as number[];
  assertEqual(dash[0], 7, "dash 7");
  assertEqual(dash[1], 5, "gap 5");
  const fill = ctx.ops.find((o) => o.op === "fill");
  assert(fill, "arrow filled");
  assertEqual(
    fill.globalAlpha as number,
    0.7,
    "arrow shares the line group alpha",
  );
}

function testArrowheadPathAndOrientation() {
  const ctx = recordingCtx();
  const nodes = new Map<string, SceneNode>([
    ["a", sceneNode("a")],
    ["b", sceneNode("b")],
  ]);
  const pos = new Map([
    ["a", { x: 100, y: 100 }],
    ["b", { x: 300, y: 100 }],
  ]);
  drawEdges(
    asCtx(ctx),
    [sceneEdge("a", "b", { arrowFill: "#c8f0d4" })],
    nodes,
    pos,
    theme,
  );
  const { end } = expectedClip({ x: 100, y: 100 }, { x: 300, y: 100 });
  const tr = ctx.ops.filter((o) => o.op === "translate");
  const rot = ctx.ops.find((o) => o.op === "rotate");
  const sc = ctx.ops.find((o) => o.op === "scale");
  assert(tr.length >= 2, "translate to end then -ref");
  assertClose(tr[0].x as number, end.x, "arrow at line end x");
  assertClose(tr[0].y as number, end.y, "arrow at line end y");
  assertClose(rot?.a as number, 0, "horizontal edge, angle 0");
  assertClose(sc?.x as number, 0.8, "marker 8/10 scale x");
  assertClose(sc?.y as number, 0.8, "marker 8/10 scale y");
  assertClose(tr[1].x as number, -9, "refX 9");
  assertClose(tr[1].y as number, -5, "refY 5");
  const moves = ctx.ops.filter((o) => o.op === "moveTo");
  const arrowMove = moves[1];
  assert(arrowMove, "arrow path move");
  assertClose(arrowMove.x as number, 0, "M0");
  assertClose(arrowMove.y as number, 1.2, "M 1.2");
  const lines = ctx.ops.filter((o) => o.op === "lineTo");
  assertClose(lines[1].x as number, 10, "L10");
  assertClose(lines[1].y as number, 5, "L 5");
  assertClose(lines[2].x as number, 0, "L0");
  assertClose(lines[2].y as number, 8.8, "L 8.8");
  const fill = ctx.ops.find((o) => o.op === "fill");
  assertEqual(fill?.fillStyle as string, "#c8f0d4", "arrowFill");
}

function testMarqueeNullSkips() {
  const ctx = recordingCtx();
  drawMarquee(asCtx(ctx), null, theme, 1);
  assertEqual(ctx.ops.length, 0, "null marquee");
  drawMarquee(asCtx(ctx), { x: 0, y: 0, w: 0, h: 0 }, theme, 1);
  assertEqual(ctx.ops.length, 0, "empty marquee");
}

function testMarqueeLookAndZoom() {
  const ctx = recordingCtx();
  drawMarquee(asCtx(ctx), { x: 10, y: 20, w: 40, h: 30 }, theme, 2);
  const rect = ctx.ops.find((o) => o.op === "rect");
  assert(rect, "rect");
  assertEqual(rect.x, 10, "x");
  assertEqual(rect.y, 20, "y");
  assertEqual(rect.w, 40, "w");
  assertEqual(rect.h, 30, "h");
  const fill = ctx.ops.find((o) => o.op === "fill");
  assertEqual(
    fill?.fillStyle as string,
    "color-mix(in oklab, rgb(80, 160, 255) 16%, transparent)",
    "accent 16% fill",
  );
  const stroke = ctx.ops.find((o) => o.op === "stroke");
  assertEqual(stroke?.strokeStyle as string, theme.accent, "accent stroke");
  assertClose(stroke?.lineWidth as number, 1.2 / 2, "width / k");
  const dash = stroke?.dash as number[];
  assertClose(dash[0], 5 / 2, "dash 5/k");
  assertClose(dash[1], 3 / 2, "gap 3/k");
}

function testMarqueeKZeroFallsBack() {
  const ctx = recordingCtx();
  drawMarquee(asCtx(ctx), { x: 0, y: 0, w: 1, h: 1 }, theme, 0);
  const stroke = ctx.ops.find((o) => o.op === "stroke");
  assertClose(stroke?.lineWidth as number, 1.2, "k=0 uses 1");
}

const tests: [string, () => void][] = [
  ["hidden when either end depthOp <= 0", testHiddenWhenEndDepthOpZero],
  ["hidden when edge.depthOp <= 0", testHiddenWhenEdgeDepthOpZero],
  ["skips when a position is missing", testSkipMissingPos],
  ["clips to depth-scaled card edges via rectEdge", testClipsToDepthScaledCardEdges],
  ["plain mode paints inShade→outShade gradient at fadeEnd", testPlainGradientStopsAlongEdge],
  ["selection modes use solidStroke, no gradient", testSelectionModesSolidStroke],
  ["mayUtilize dash 7 5, round caps, shared group alpha", testDashRoundCapWidthOpacity],
  ["arrow M0 1.2 L10 5 L0 8.8z 8×8 refX 9 along the line", testArrowheadPathAndOrientation],
  ["null / empty marquee paints nothing", testMarqueeNullSkips],
  ["marquee accent 16% fill, dashed stroke widths /k", testMarqueeLookAndZoom],
  ["marquee k=0 falls back to 1 like SVG scaleRef||1", testMarqueeKZeroFallsBack],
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
