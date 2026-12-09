/**
 * Canvas renderer dirty-flag / rAF tests. Run with `npm test` from ui/.
 * Fake rAF + fake 2D context — no browser, no real canvas.
 */
import { createCanvasRenderer } from "./canvas-renderer";
import { SCENE_HIDE_MS } from "../graph-ease";
import {
  LOD_FULL_K,
  LOD_HIT_MIN_SCREEN_PX,
  LOD_SQUARE_RX_SCREEN_PX,
  LOD_SQUARE_SCREEN_PX,
} from "./draw-nodes";
import type { SceneEdge, SceneNode, SceneRegion, Theme } from "./types";
import type { ForceBody } from "../graph-forces";

if (typeof globalThis.Path2D === "undefined") {
  (globalThis as unknown as { Path2D: new () => Path2D }).Path2D = class {
    moveTo() {}
    arc() {}
  } as unknown as new () => Path2D;
}

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertEqual<T>(a: T, b: T, msg: string) {
  if (a !== b) fail(`${msg}: ${String(a)} vs ${String(b)}`);
}

function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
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
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = String(v);
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = String(v);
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
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
      ops.push({ op: "setTransform", a, b, c, d, e, f });
    },
    clearRect(x: number, y: number, w: number, h: number) {
      ops.push({ op: "clearRect", x, y, w, h });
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
    roundRect(x: number, y: number, w: number, h: number, r: number) {
      ops.push({ op: "roundRect", x, y, w, h, r });
    },
    arc(x: number, y: number, r: number, a0: number, a1: number) {
      ops.push({ op: "arc", x, y, r, a0, a1 });
    },
    stroke() {
      ops.push({ op: "stroke" });
    },
    fill(path?: Path2D) {
      ops.push(path ? { op: "fill", path: true } : { op: "fill" });
    },
    fillText(text: string, x: number, y: number) {
      ops.push({ op: "fillText", text, x, y });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      ops.push({ op: "fillRect", x, y, w, h });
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
      ops.push({ op: "createLinearGradient", x0, y0, x1, y1 });
      return {
        stops: [] as { offset: number; color: string }[],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset, color });
        },
      };
    },
    measureText(text: string) {
      return {
        width: text.length * 7,
        actualBoundingBoxAscent: 9,
        actualBoundingBoxDescent: 2,
        fontBoundingBoxAscent: 11,
        fontBoundingBoxDescent: 3,
      };
    },
  };
  return ctx;
}

function fakeRaf() {
  let nextId = 1;
  const pending = new Map<number, FrameRequestCallback>();
  return {
    pending,
    request(cb: FrameRequestCallback) {
      const id = nextId++;
      pending.set(id, cb);
      return id;
    },
    cancel(id: number) {
      pending.delete(id);
    },
    flush(t = 0) {
      const cbs = [...pending.values()];
      pending.clear();
      for (const cb of cbs) cb(t);
    },
  };
}

function fakeCanvas(ctx: ReturnType<typeof recordingCtx>) {
  const el = {
    width: 0,
    height: 0,
    getContext(kind: string) {
      assertEqual(kind, "2d", "mount uses 2d");
      return ctx;
    },
  };
  return el as unknown as HTMLCanvasElement;
}

const theme: Theme = {
  accent: "rgb(99, 102, 241)",
  fg: "rgb(232, 234, 237)",
  card: "rgb(21, 24, 32)",
  border: "rgb(42, 46, 56)",
  glass: "40%",
  font: '"Segoe UI", system-ui, sans-serif',
};

function node(id: string, extra: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    kind: "task",
    label: id,
    badgeColor: "#f00",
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
    fill: "rgb(20, 24, 32)",
    strokeColor: "rgb(42, 46, 56)",
    strokeWidth: 1.25,
    rectOpacity: 1,
    badgeFill: "#6b7280",
    labelFill: "rgb(232, 234, 237)",
    labelSize: 12,
    labelWeight: 500,
    labelStrike: false,
    pinFill: "rgb(99, 102, 241)",
    pinHitFill: "rgba(21, 24, 32, 0.01)",
    outsideLinks: 0,
    ...extra,
  };
}

function edge(from: string, to: string): SceneEdge {
  return {
    from,
    to,
    kind: "dep",
    baseColor: "rgb(99, 102, 241)",
    inShade: "rgb(99, 102, 241)",
    outShade: "rgb(180, 180, 255)",
    fadeEnd: 72,
    width: 2,
    mode: "plain",
    faded: false,
    depthOp: 1,
    opacity: 0.95,
    dash: null,
    arrowFill: "rgb(180, 180, 255)",
    solidStroke: "rgb(99, 102, 241)",
  };
}

function region(projectId: string): SceneRegion {
  return {
    projectId,
    minX: 0,
    minY: 0,
    maxX: 200,
    maxY: 120,
    tint: "#4ade80",
    name: "Project",
    shape: "rect",
    fill: "rgba(21, 24, 32, 0.4)",
    stroke: "#4ade80",
    strokeWidth: 1.5,
    opacity: 0.85,
    rx: 12,
    dotFill: "#4ade80",
    labelFill: "rgba(232, 234, 237, 0.72)",
    labelSize: 11,
    labelWeight: 600,
  };
}

function body(id: string, x: number, y: number): ForceBody {
  return { id, x, y, vx: 0, vy: 0 };
}

function mountedRenderer() {
  const clock = fakeRaf();
  const ctx = recordingCtx();
  const canvas = fakeCanvas(ctx);
  const renderer = createCanvasRenderer({
    requestAnimationFrame: clock.request,
    cancelAnimationFrame: clock.cancel,
  });
  renderer.mount(canvas);
  renderer.resize(100, 80, 2);
  return { renderer, clock, ctx, canvas };
}

function testSettersDoNotPaintSync() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush();
  ctx.ops.length = 0;
  renderer.setTheme(theme);
  renderer.setScene({
    nodes: [node("a")],
    edges: [],
    regions: [],
  });
  renderer.setPositions(new Map([["a", body("a", 40, 40)]]));
  renderer.setCamera({ x: 3, y: 4, k: 1.5 });
  renderer.setOverlay({ marquee: null });
  assertEqual(ctx.ops.length, 0, "setters never paint synchronously");
  assertEqual(clock.pending.size, 1, "one rAF after setters");
}

function testInvalidateCoalesces() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush();
  ctx.ops.length = 0;
  renderer.setPositions(new Map([["a", body("a", 1, 1)]]));
  renderer.invalidate();
  renderer.invalidate();
  renderer.setCamera({ x: 0, y: 0, k: 1 });
  assertEqual(clock.pending.size, 1, "at most one rAF");
  clock.flush();
  const paints = ctx.ops.filter((o) => o.op === "clearRect").length;
  assertEqual(paints, 1, "one paint per coalesced invalidate");
  assertEqual(clock.pending.size, 0, "rAF drained");
}

function testIdleZeroWork() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush();
  ctx.ops.length = 0;
  renderer.invalidate();
  assertEqual(clock.pending.size, 0, "invalidate while clean schedules nothing");
  assertEqual(ctx.ops.length, 0, "idle = zero canvas work");
}

function testResizeBackingStore() {
  const { renderer, canvas, clock } = mountedRenderer();
  clock.flush();
  assertEqual(canvas.width, 200, "round(100*2) width");
  assertEqual(canvas.height, 160, "round(80*2) height");
  renderer.resize(10.4, 7.6, 1.5);
  assertEqual(canvas.width, Math.round(10.4 * 1.5), "round(css*dpr) w");
  assertEqual(canvas.height, Math.round(7.6 * 1.5), "round(css*dpr) h");
}

function testPaintOrderAndTransform() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush();
  ctx.ops.length = 0;
  renderer.setTheme(theme);
  renderer.setScene({
    nodes: [node("a"), node("b")],
    edges: [edge("a", "b")],
    regions: [region("p")],
  });
  renderer.setPositions(
    new Map([
      ["a", body("a", 40, 40)],
      ["b", body("b", 200, 40)],
    ]),
  );
  renderer.setCamera({ x: 5, y: 7, k: 1.25 });
  renderer.setOverlay({ marquee: { x: 1, y: 2, w: 10, h: 8 } });
  clock.flush();

  const ops = ctx.ops;
  const iIdent = ops.findIndex(
    (o) =>
      o.op === "setTransform" &&
      o.a === 1 &&
      o.b === 0 &&
      o.c === 0 &&
      o.d === 1 &&
      o.e === 0 &&
      o.f === 0,
  );
  const iClear = ops.findIndex((o) => o.op === "clearRect");
  const dpr = 2;
  const k = 1.25;
  const iCam = ops.findIndex(
    (o) =>
      o.op === "setTransform" &&
      o.a === dpr * k &&
      o.d === dpr * k &&
      o.e === dpr * 5 &&
      o.f === dpr * 7,
  );
  const iRegionLabel = ops.findIndex(
    (o) => o.op === "fillText" && o.text === "Project",
  );
  const iGrad = ops.findIndex((o) => o.op === "createLinearGradient");
  const iNodeLabel = ops.findIndex((o) => o.op === "fillText" && o.text === "a");
  const iMarquee = ops.findIndex((o) => o.op === "rect");
  assert(iIdent >= 0, "reset transform");
  assert(iClear > iIdent, "clear after reset");
  assert(iCam > iClear, "camera transform after clear");
  assert(iRegionLabel > iCam, "regions after camera");
  assert(iGrad > iRegionLabel, "edges after regions");
  assert(iNodeLabel > iGrad, "nodes after edges");
  assert(iMarquee > iNodeLabel, "marquee after nodes");
  const clear = ops[iClear];
  assertEqual(clear.w, 200, "clear backing width");
  assertEqual(clear.h, 160, "clear backing height");
}

function testDisposeCancelsRaf() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush();
  ctx.ops.length = 0;
  renderer.setCamera({ x: 1, y: 1, k: 1 });
  assertEqual(clock.pending.size, 1, "rAF pending");
  renderer.dispose();
  assertEqual(clock.pending.size, 0, "dispose cancels rAF");
  clock.flush();
  assertEqual(ctx.ops.length, 0, "disposed renderer does not paint");
}

function testHitIndexLazyOnHitTest() {
  const { renderer, clock } = mountedRenderer();
  renderer.setScene({
    nodes: [node("a", { pinned: true })],
    edges: [],
    regions: [],
  });
  renderer.setPositions(new Map([["a", body("a", 76, 24)]]));
  // No flush — hit index rebuilds on hitTest, not on paint.
  const pin = renderer.hitTest(76 + (152 / 2 - 12), 24 + (48 / 2 - 11));
  assertEqual(pin?.kind, "pin", "pin hit before paint");
  assertEqual(pin?.id, "a", "pin id");
  const miss = renderer.hitTest(0, 0);
  assertEqual(miss, null, "empty space misses");
  const ids = renderer.nodesInRect(0, 0, 200, 100);
  assert(ids.includes("a"), "nodesInRect sees the card");
  assertEqual(clock.pending.size, 1, "hitTest does not flush the paint rAF");
}

function testSettersAfterPaintScheduleAgain() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush();
  ctx.ops.length = 0;
  renderer.setCamera({ x: 0, y: 0, k: 1 });
  clock.flush();
  assert(ctx.ops.length > 0, "first paint ran");
  ctx.ops.length = 0;
  renderer.setOverlay({ marquee: { x: 0, y: 0, w: 4, h: 4 } });
  assertEqual(clock.pending.size, 1, "dirty after paint schedules again");
  clock.flush();
  assert(
    ctx.ops.some((o) => o.op === "rect"),
    "second paint draws marquee",
  );
}

function testHideSystemsFadesSceneLeavesGrid() {
  const { renderer, clock, ctx } = mountedRenderer();
  renderer.setTheme(theme);
  renderer.setScene({
    nodes: [node("a"), node("b")],
    edges: [edge("a", "b")],
    regions: [region("p")],
  });
  renderer.setPositions(
    new Map([
      ["a", body("a", 40, 40)],
      ["b", body("b", 200, 40)],
    ]),
  );
  clock.flush(16);
  const hit = renderer.hitTest(40, 40);
  assertEqual(hit?.kind, "node", "visible node is hittable");
  assertEqual(hit?.id, "a", "hit id");

  renderer.setSceneHidden(true);
  assertEqual(renderer.hitTest(40, 40), null, "hidden nodes are not hittable");
  assertEqual(renderer.nodesInRect(0, 0, 400, 200).length, 0, "marquee skips hidden");

  ctx.ops.length = 0;
  clock.flush(32);
  assert(
    ctx.ops.some((o) => o.op === "fillText" && o.text === "a"),
    "first fade frame does not snap cards away",
  );
  assert(
    ctx.ops.some((o) => o.op === "fillText" && o.text === "Project"),
    "first fade frame still draws System labels",
  );
  assert(clock.pending.size === 1, "fade keeps painting");

  ctx.ops.length = 0;
  clock.flush(32 + SCENE_HIDE_MS);
  assert(
    !ctx.ops.some((o) => o.op === "fillText" && o.text === "a"),
    "cards gone after the fade",
  );
  assert(
    !ctx.ops.some((o) => o.op === "fillText" && o.text === "Project"),
    "System boxes and labels gone after the fade",
  );
  assert(
    ctx.ops.some((o) => o.op === "fill"),
    "dot grid still paints",
  );
  assertEqual(clock.pending.size, 0, "fade settles and paint goes idle");

  renderer.setSceneHidden(false);
  assertEqual(renderer.hitTest(40, 40)?.id, "a", "shown nodes are hittable again");
  clock.flush(32 + SCENE_HIDE_MS + 16);
  ctx.ops.length = 0;
  clock.flush(32 + SCENE_HIDE_MS + 80);
  assert(
    ctx.ops.some((o) => o.op === "fillText" && o.text === "a"),
    "cards fade back in",
  );
}

function frameRect(ctx: ReturnType<typeof recordingCtx>) {
  const rr = ctx.ops.find((o) => o.op === "roundRect");
  assert(rr, "rect frame painted");
  return rr as unknown as { x: number; y: number; w: number; h: number };
}

function testRectFrameWrapsAndEases() {
  const { renderer, clock, ctx } = mountedRenderer();
  clock.flush(16);
  const reg = { ...region("p"), memberIds: ["a", "b"] } as SceneRegion;
  renderer.setTheme(theme);
  renderer.setScene({ nodes: [node("a"), node("b")], edges: [], regions: [reg] });
  renderer.setPositions(
    new Map([
      ["a", body("a", 100, 100)],
      ["b", body("b", 400, 200)],
    ]),
  );
  ctx.ops.length = 0;
  clock.flush(32);
  // First sight lands on the wrap: bbox of cards + 48 pad + 24 label strip.
  let r = frameRect(ctx);
  assertClose(r.x, 100 - 76 - 48, "wrap left");
  assertClose(r.y, 100 - 24 - 48 - 24, "wrap top has label strip");
  assertClose(r.x + r.w, 400 + 76 + 48, "wrap right");
  assertClose(r.y + r.h, 200 + 24 + 48, "wrap bottom");
  assertEqual(clock.pending.size, 0, "settled frame does not keep painting");

  // A member moves far: the frame grows this paint so the card stays inside.
  renderer.setPositions(
    new Map([
      ["a", body("a", 100, 100)],
      ["b", body("b", 1400, 200)],
    ]),
  );
  ctx.ops.length = 0;
  clock.flush(48);
  r = frameRect(ctx);
  const grown = 1400 + 76 + 48;
  assertClose(r.x + r.w, grown, "grows to the wrap this frame");
  assertEqual(clock.pending.size, 0, "grow-only wrap settles this paint");

  // Shrink eases; stale scene coords from a new setScene do not reset it.
  renderer.setPositions(
    new Map([
      ["a", body("a", 100, 100)],
      ["b", body("b", 400, 200)],
    ]),
  );
  renderer.setScene({
    nodes: [node("a"), node("b")],
    edges: [],
    regions: [{ ...region("p"), memberIds: ["a", "b"] } as SceneRegion],
  });
  ctx.ops.length = 0;
  clock.flush(64);
  r = frameRect(ctx);
  const shrunk = 400 + 76 + 48;
  const right1 = r.x + r.w;
  assert(right1 < grown - 1 && right1 > shrunk + 20, `first shrink step eases (${right1})`);
  assert(clock.pending.size === 1, "shrinking schedules the next paint");
  let t = 64;
  let prev = right1;
  for (let i = 0; i < 200 && clock.pending.size; i++) {
    t += 16;
    ctx.ops.length = 0;
    clock.flush(t);
    const right = frameRect(ctx).x + frameRect(ctx).w;
    assert(right <= prev + 1e-9, "shrink never grows");
    assert(right >= shrunk - 1e-9, "never undershoots");
    prev = right;
  }
  assertEqual(clock.pending.size, 0, "ease settles and paint goes idle");
  assertClose(prev, shrunk, "ends on the wrap");
}

function testZoomLodSquaresAndHitFloor() {
  const { renderer, clock, ctx } = mountedRenderer();
  renderer.setTheme(theme);
  renderer.setScene({ nodes: [node("a")], edges: [], regions: [] });
  renderer.setPositions(new Map([["a", body("a", 40, 40)]]));

  renderer.setCamera({ x: 0, y: 0, k: LOD_FULL_K });
  clock.flush(16);
  const card = ctx.ops.filter((o) => o.op === "roundRect").pop();
  assert(card, "card at k=0.5");
  assertEqual(card!.w, 152, "full card width");
  assertEqual(card!.h, 48, "full card height");
  assert(
    ctx.ops.some((o) => o.op === "fillText" && o.text === "a"),
    "label at k=0.5",
  );
  assertEqual(renderer.hitTest(40, 40)?.id, "a", "center hits");
  assertEqual(renderer.hitTest(40 - 70, 40)?.id, "a", "card edge hits at k=0.5");

  ctx.ops.length = 0;
  const k = 0.25;
  renderer.setCamera({ x: 0, y: 0, k });
  clock.flush(32);
  assert(
    !ctx.ops.some((o) => o.op === "fillText" && o.text === "a"),
    "no node label in square mode",
  );
  const sq = ctx.ops.find((o) => o.op === "roundRect");
  assert(sq, "square drawn");
  assertClose(sq!.w as number, LOD_SQUARE_SCREEN_PX / k, "square world w");
  assertClose(sq!.h as number, LOD_SQUARE_SCREEN_PX / k, "square world h");
  assertClose(sq!.r as number, LOD_SQUARE_RX_SCREEN_PX / k, "rx ~2 screen px");
  assertEqual(renderer.hitTest(40, 40)?.id, "a", "square center hits");
  assertEqual(renderer.hitTest(40 - 70, 40), null, "old card edge misses");
  const floorHalf = LOD_HIT_MIN_SCREEN_PX / k / 2;
  const drawnHalf = LOD_SQUARE_SCREEN_PX / k / 2;
  assertEqual(
    renderer.hitTest(40 + (drawnHalf + floorHalf) / 2, 40)?.id,
    "a",
    "hit floor is larger than the square",
  );
  assertEqual(
    renderer.hitTest(40 + floorHalf + 2, 40),
    null,
    "past the hit floor misses",
  );
}

const tests: [string, () => void][] = [
  ["hide-all-Systems fades cards and boxes, leaves the dot grid", testHideSystemsFadesSceneLeavesGrid],
  ["rect frames grow immediately and ease shrink", testRectFrameWrapsAndEases],
  ["zoom lod: full card at 0.5, square at low k, hit floor", testZoomLodSquaresAndHitFloor],
  ["setters only mark dirty (no sync paint)", testSettersDoNotPaintSync],
  ["invalidate coalesces to one rAF", testInvalidateCoalesces],
  ["idle invalidate is zero work", testIdleZeroWork],
  ["resize backing store is round(css*dpr)", testResizeBackingStore],
  ["paint order clear → camera → regions → edges → nodes → marquee", testPaintOrderAndTransform],
  ["dispose cancels pending rAF", testDisposeCancelsRaf],
  ["hit index rebuilds lazily on hitTest", testHitIndexLazyOnHitTest],
  ["setters after a paint schedule another frame", testSettersAfterPaintScheduleAgain],
];

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`fail  ${name}`);
    console.error(err);
  }
}
if (failed) throw new Error(`${failed} failed`);
console.log(`${tests.length} passed`);
