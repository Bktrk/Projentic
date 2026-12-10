/**
 * drawNodes unit tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import { NODE_H, NODE_W } from "./graph-geometry";
import {
  LOD_FULL_K,
  LOD_SQUARE_K,
  drawNodes,
  lodSquareRxWorld,
  lodSquareWorld,
  nodeLodT,
} from "./draw-nodes";
import type { SceneNode, Theme } from "./types";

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

type Call = { op: string; args: unknown[] };

type CtxState = {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  lineCap: string;
  lineJoin: string;
};

function recordingContext(): {
  ctx: CanvasRenderingContext2D;
  calls: Call[];
} {
  const calls: Call[] = [];
  const state: CtxState = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    lineCap: "butt",
    lineJoin: "miter",
  };
  const stack: CtxState[] = [];

  const ctx = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = String(v);
      calls.push({ op: "fillStyle", args: [state.fillStyle] });
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: string) {
      state.strokeStyle = String(v);
      calls.push({ op: "strokeStyle", args: [state.strokeStyle] });
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
      calls.push({ op: "lineWidth", args: [v] });
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v;
      calls.push({ op: "globalAlpha", args: [v] });
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
      calls.push({ op: "font", args: [v] });
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: string) {
      state.textAlign = v;
      calls.push({ op: "textAlign", args: [v] });
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: string) {
      state.textBaseline = v;
      calls.push({ op: "textBaseline", args: [v] });
    },
    save() {
      stack.push({ ...state });
      calls.push({ op: "save", args: [] });
    },
    restore() {
      const prev = stack.pop();
      if (prev) Object.assign(state, prev);
      calls.push({ op: "restore", args: [] });
    },
    translate(x: number, y: number) {
      calls.push({ op: "translate", args: [x, y] });
    },
    scale(x: number, y: number) {
      calls.push({ op: "scale", args: [x, y] });
    },
    beginPath() {
      calls.push({ op: "beginPath", args: [] });
    },
    roundRect(x: number, y: number, w: number, h: number, r: number) {
      calls.push({ op: "roundRect", args: [x, y, w, h, r] });
    },
    fill() {
      calls.push({
        op: "fill",
        args: [state.fillStyle, state.globalAlpha],
      });
    },
    stroke() {
      calls.push({
        op: "stroke",
        args: [state.strokeStyle, state.lineWidth, state.globalAlpha],
      });
    },
    arc(x: number, y: number, r: number, a0: number, a1: number) {
      calls.push({ op: "arc", args: [x, y, r, a0, a1] });
    },
    fillText(text: string, x: number, y: number) {
      calls.push({
        op: "fillText",
        args: [text, x, y, state.fillStyle, state.globalAlpha, state.font],
      });
    },
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({
        op: "fillRect",
        args: [x, y, w, h, state.fillStyle, state.globalAlpha],
      });
    },
    setLineDash(dash: number[]) {
      calls.push({ op: "setLineDash", args: [dash.slice()] });
    },
    measureText(text: string) {
      calls.push({ op: "measureText", args: [text] });
      return {
        width: text.length * 7,
        actualBoundingBoxAscent: text === "x" ? 6 : 9,
        actualBoundingBoxDescent: 2,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: text.length * 7,
        fontBoundingBoxAscent: 11,
        fontBoundingBoxDescent: 3,
      };
    },
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const theme: Theme = {
  accent: "rgb(99, 102, 241)",
  fg: "rgb(232, 234, 237)",
  card: "rgb(21, 24, 32)",
  border: "rgb(42, 46, 56)",
  glass: "40%",
  font: '"Segoe UI", system-ui, sans-serif',
};

function node(partial: Partial<SceneNode> & { id: string }): SceneNode {
  return {
    kind: "task",
    label: "Hello",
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
    ...partial,
  };
}

function ops(calls: Call[], op: string): Call[] {
  return calls.filter((c) => c.op === op);
}

function testSkipsNonPositiveDepth() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([
    ["a", { x: 100, y: 50 }],
    ["b", { x: 200, y: 50 }],
  ]);
  drawNodes(
    ctx,
    [
      node({ id: "a", depthOp: 0 }),
      node({ id: "b", depthOp: -0.2 }),
    ],
    pos,
    theme,
  );
  assertEqual(ops(calls, "translate").length, 0, "no draw when depthOp<=0");
  assertEqual(ops(calls, "roundRect").length, 0, "no card");
}

function testSkipsMissingPosition() {
  const { ctx, calls } = recordingContext();
  drawNodes(ctx, [node({ id: "gone" })], new Map(), theme);
  assertEqual(ops(calls, "translate").length, 0, "skip missing pos");
}

function testDepthTransformMatchesSvg() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 200, y: 100 }]]);
  drawNodes(
    ctx,
    [node({ id: "n", depthScale: 0.98, depthTy: 2 })],
    pos,
    theme,
  );
  const t = ops(calls, "translate")[0];
  const s = ops(calls, "scale")[0];
  assert(t, "translate");
  assert(s, "scale");
  assertClose(t.args[0] as number, 200 - NODE_W / 2, "translate x = cx - w/2");
  assertClose(
    t.args[1] as number,
    100 - NODE_H / 2 + 2,
    "translate y = cy - h/2 + depthTy",
  );
  assertClose(s.args[0] as number, 0.98, "scale x");
  assertClose(s.args[1] as number, 0.98, "scale y");
  const ti = calls.findIndex((c) => c.op === "translate");
  const si = calls.findIndex((c) => c.op === "scale");
  assert(ti < si, "translate before scale (SVG order)");
}

function testFractionalPositionsUnrounded() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 100.4, y: 50.6 }]]);
  drawNodes(ctx, [node({ id: "n", depthTy: 1.25 })], pos, theme);
  const t = ops(calls, "translate")[0];
  assertClose(t.args[0] as number, 100.4 - NODE_W / 2, "no round x");
  assertClose(t.args[1] as number, 50.6 - NODE_H / 2 + 1.25, "no round y");
  const text = ops(calls, "fillText")[0];
  assertClose(text.args[1] as number, 26, "label x unrounded");
  assertClose(text.args[2] as number, NODE_H / 2 + 4, "label y unrounded");
}

function testCardChrome() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(
    ctx,
    [
      node({
        id: "n",
        fill: "rgba(21,24,32,0.4)",
        strokeColor: "rgb(80, 90, 200)",
        strokeWidth: 1.8,
      }),
    ],
    pos,
    theme,
  );
  const rect = ops(calls, "roundRect")[0];
  assertEqual(rect.args[0], 0, "rect x");
  assertEqual(rect.args[1], 0, "rect y");
  assertEqual(rect.args[2], 152, "rect w");
  assertEqual(rect.args[3], 48, "rect h");
  assertEqual(rect.args[4], 10, "rx");
  const fill = ops(calls, "fill")[0];
  assertEqual(fill.args[0], "rgba(21,24,32,0.4)", "card fill");
  const stroke = ops(calls, "stroke")[0];
  assertEqual(stroke.args[0], "rgb(80, 90, 200)", "card stroke");
  assertEqual(stroke.args[1], 1.8, "strokeWidth");
}

function testRectOpacityOnlyOnRect() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(
    ctx,
    [node({ id: "n", rectOpacity: 0.72, pinned: true })],
    pos,
    theme,
  );
  const fill = ops(calls, "fill");
  const stroke = ops(calls, "stroke");
  assertEqual(fill[0].args[1], 0.72, "rect fill uses rectOpacity");
  assertEqual(stroke[0].args[2], 0.72, "rect stroke uses rectOpacity");
  for (let i = 1; i < fill.length; i++) {
    assertEqual(fill[i].args[1], 1, `post-rect fill ${i} alpha 1`);
  }
  const text = ops(calls, "fillText")[0];
  assertEqual(text.args[4], 1, "text alpha 1");
}

function testBadgePinAndLabel() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 10, y: 20 }]]);
  drawNodes(
    ctx,
    [
      node({
        id: "n",
        pinned: true,
        badgeFill: "#aabbcc",
        pinFill: "#112233",
        label: "Fits on the card",
        labelSize: 12,
        labelWeight: 500,
      }),
    ],
    pos,
    theme,
  );
  const arcs = ops(calls, "arc");
  assertEqual(arcs.length, 3, "badge + pin hit + pin dot");
  assertEqual(arcs[0].args[0], 14, "badge x");
  assertEqual(arcs[0].args[1], 24, "badge y");
  assertEqual(arcs[0].args[2], 4.5, "badge r");
  assertEqual(arcs[1].args[0], NODE_W - 12, "pin x");
  assertEqual(arcs[1].args[1], NODE_H - 11, "pin y");
  assertEqual(arcs[1].args[2], 10, "pin hit r");
  assertEqual(arcs[2].args[0], NODE_W - 12, "pin dot x");
  assertEqual(arcs[2].args[1], NODE_H - 11, "pin dot y");
  assertEqual(arcs[2].args[2], 3.2, "pin dot r");
  const text = ops(calls, "fillText")[0];
  assertEqual(text.args[0], "Fits on the card", "short label as given");
  assertEqual(text.args[1], 26, "label x");
  assertEqual(text.args[2], 28, "label y");
  assertEqual(
    text.args[5],
    `500 12px ${theme.font}`,
    "font shorthand",
  );
}

function testUnpinnedHasNoPin() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(ctx, [node({ id: "n", pinned: false })], pos, theme);
  const arcs = ops(calls, "arc");
  assertEqual(arcs.length, 1, "badge only");
  assertEqual(arcs[0].args[2], 4.5, "badge r");
}

function testSubgroupLabelWeight() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["g", { x: 0, y: 0 }]]);
  drawNodes(
    ctx,
    [
      node({
        id: "g",
        kind: "subgroup",
        labelWeight: 600,
        labelSize: 12,
      }),
    ],
    pos,
    theme,
  );
  const font = ops(calls, "font")[0];
  assertEqual(font.args[0], `600 12px ${theme.font}`, "subgroup weight 600");
}

function testFontCacheReusesShorthand() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 40, y: 0 }],
  ]);
  drawNodes(
    ctx,
    [
      node({ id: "a", labelSize: 12, labelWeight: 500 }),
      node({ id: "b", labelSize: 12, labelWeight: 500 }),
    ],
    pos,
    theme,
  );
  const fonts = ops(calls, "font");
  assertEqual(fonts.length, 2, "font set per node");
  assert(fonts[0].args[0] === fonts[1].args[0], "cached string identity");
}

function testLineThroughFromMetrics() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  const label = "Done";
  drawNodes(
    ctx,
    [node({ id: "n", label, labelStrike: true, labelSize: 12 })],
    pos,
    theme,
  );
  const rects = ops(calls, "fillRect");
  assertEqual(rects.length, 1, "one strike");
  const xHeight = 6;
  const offset = xHeight / 2;
  const em = 11 + 3;
  const thickness = em / 12;
  const y = NODE_H / 2 + 4;
  assertClose(rects[0].args[0] as number, 26, "strike x");
  assertClose(
    rects[0].args[1] as number,
    y - offset - thickness / 2,
    "strike y from x-height",
  );
  assertClose(rects[0].args[2] as number, label.length * 7, "strike width");
  assertClose(rects[0].args[3] as number, thickness, "strike thickness");
  assertEqual(ops(calls, "fillText").length, 1, "text still painted");
}

function testNoStrikeWhenNotDone() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(ctx, [node({ id: "n", labelStrike: false })], pos, theme);
  assertEqual(ops(calls, "fillRect").length, 0, "no strike");
}

function testLongLabelMiddleEllipsis() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  const label = "Implement texture sampling";
  drawNodes(ctx, [node({ id: "n", label })], pos, theme);
  const text = ops(calls, "fillText")[0];
  // Mock measure is 7px per char; LABEL_MAX_WIDTH is 112 → 16 units,
  // so 15 kept chars at 60/40 → "Implement…pling".
  assertEqual(text.args[0], "Implement…mpling", "middle ellipsis on long name");
}

function testDrawOrderLaterOnTop() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([
    ["a", { x: 10, y: 20 }],
    ["b", { x: 30, y: 40 }],
  ]);
  drawNodes(
    ctx,
    [node({ id: "a" }), node({ id: "b" })],
    pos,
    theme,
  );
  const translations = ops(calls, "translate");
  assertEqual(translations.length, 2, "both nodes");
  assertClose(translations[0].args[0] as number, 10 - NODE_W / 2, "first a");
  assertClose(translations[1].args[0] as number, 30 - NODE_W / 2, "then b");
}

function testOutsideLinkRingAtRightEdge() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(
    ctx,
    [
      node({
        id: "n",
        outsideLinks: 2,
        projectTint: "#4ade80",
        badgeFill: "#ff0000",
      }),
    ],
    pos,
    theme,
  );
  const arcs = ops(calls, "arc");
  assertEqual(arcs.length, 2, "badge + outside ring");
  assertEqual(arcs[0].args[2], 4.5, "badge r");
  assertEqual(arcs[1].args[0], NODE_W - 10, "ring x at right edge");
  assertEqual(arcs[1].args[1], NODE_H / 2, "ring y mid");
  assertEqual(arcs[1].args[2], 3.5, "ring r");
  const strokes = ops(calls, "stroke");
  assertEqual(strokes.length, 2, "card stroke + hollow ring");
  assertEqual(strokes[1].args[0], "#4ade80", "ring uses projectTint");
  assertEqual(strokes[1].args[1], 1.25, "ring width");
  assertEqual(strokes[1].args[2], 1, "ring not faded with rectOpacity");
  const text = ops(calls, "fillText")[0];
  assertEqual(text.args[1], 26, "label x unchanged");
}

function testOutsideLinkRingFallsBackToBadgeFill() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(
    ctx,
    [
      node({
        id: "n",
        outsideLinks: 1,
        projectTint: null,
        badgeFill: "#aabbcc",
      }),
    ],
    pos,
    theme,
  );
  const strokes = ops(calls, "stroke");
  assertEqual(strokes[1].args[0], "#aabbcc", "ring uses badgeFill");
}

function testNoOutsideRingWhenCountZero() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(ctx, [node({ id: "n", outsideLinks: 0 })], pos, theme);
  assertEqual(ops(calls, "arc").length, 1, "badge only");
}

function testSaveRestoreBalanced() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  drawNodes(ctx, [node({ id: "n" })], pos, theme);
  assertEqual(
    ops(calls, "save").length,
    ops(calls, "restore").length,
    "save/restore pair",
  );
  const { ctx: ctx2, calls: calls2 } = recordingContext();
  drawNodes(
    ctx2,
    [node({ id: "n", outsideLinks: 1 })],
    new Map([["n", { x: 0, y: 0 }]]),
    theme,
  );
  assertEqual(
    ops(calls2, "save").length,
    ops(calls2, "restore").length,
    "save/restore with outside ring",
  );
}

function testLodTIsCardThenSquare() {
  assertClose(nodeLodT(LOD_FULL_K), 0, "t=0 at k=0.5");
  assertClose(nodeLodT(1), 0, "t=0 zoomed in");
  assertClose(nodeLodT(2.4), 0, "t=0 at max zoom");
  assertClose(nodeLodT(LOD_SQUARE_K), 1, "t=1 at k=0.35");
  assertClose(nodeLodT(0.25), 1, "t=1 at min zoom");
  const a = nodeLodT(0.45);
  const b = nodeLodT(0.4);
  assert(a > 0 && a < 1, "mid is morphing");
  assert(b > a, "t rises as zoom drops");
  assert(b < 1, "still morphing at 0.4");
}

function testFullCardAtLodThreshold() {
  const pos = new Map([["n", { x: 10, y: 20 }]]);
  const { ctx: a, calls: full } = recordingContext();
  drawNodes(a, [node({ id: "n", pinned: true })], pos, theme);
  const { ctx: b, calls: atK } = recordingContext();
  drawNodes(b, [node({ id: "n", pinned: true })], pos, theme, LOD_FULL_K);
  const rect = ops(atK, "roundRect")[0];
  assertEqual(rect.args[0], 0, "rect x");
  assertEqual(rect.args[1], 0, "rect y");
  assertEqual(rect.args[2], NODE_W, "rect w");
  assertEqual(rect.args[3], NODE_H, "rect h");
  assertEqual(rect.args[4], 10, "rx");
  assertEqual(ops(atK, "fillText").length, 1, "label at k=0.5");
  assertEqual(ops(atK, "translate").length, 1, "card transform");
  assertEqual(
    ops(full, "roundRect").length,
    ops(atK, "roundRect").length,
    "same chrome as default k",
  );
  assertEqual(ops(full, "fillText").length, ops(atK, "fillText").length, "same text");
}

function testSquareAtLowZoom() {
  const { ctx, calls } = recordingContext();
  const pos = new Map([["n", { x: 40, y: 80 }]]);
  const k = 0.25;
  drawNodes(
    ctx,
    [
      node({
        id: "n",
        fill: "rgb(20, 24, 32)",
        pinned: true,
        labelStrike: true,
        outsideLinks: 2,
      }),
    ],
    pos,
    theme,
    k,
  );
  const size = lodSquareWorld(k);
  const rx = lodSquareRxWorld(k);
  const rect = ops(calls, "roundRect")[0];
  assert(rect, "square drawn");
  assertClose(rect.args[2] as number, size, "square w");
  assertClose(rect.args[3] as number, size, "square h");
  assertClose(rect.args[4] as number, rx, "rx ~2 screen px");
  assertClose(rect.args[0] as number, 40 - size / 2, "centered x");
  assertClose(rect.args[1] as number, 80 - size / 2, "centered y");
  const fill = ops(calls, "fill")[0];
  assertEqual(fill.args[0], "rgb(20, 24, 32)", "uses card fill");
  assertEqual(ops(calls, "fillText").length, 0, "no label");
  assertEqual(ops(calls, "font").length, 0, "no font work");
  assertEqual(ops(calls, "measureText").length, 0, "no measure");
  assertEqual(ops(calls, "translate").length, 0, "no per-card transform");
  assertEqual(ops(calls, "scale").length, 0, "no per-card scale");
  assertEqual(ops(calls, "save").length, 0, "no save/restore");
  assertEqual(ops(calls, "restore").length, 0, "no restore");
  assertEqual(ops(calls, "stroke").length, 0, "solid fill, no stroke");
  assertEqual(ops(calls, "arc").length, 0, "no badge/pin");
  assertEqual(ops(calls, "fillRect").length, 0, "no strike");
  assert(size >= 10 / k && size <= 14 / k, "10–14 screen px");
}

function testMorphShrinksTowardSquare() {
  const pos = new Map([["n", { x: 0, y: 0 }]]);
  const { ctx: cMid, calls: mid } = recordingContext();
  drawNodes(cMid, [node({ id: "n" })], pos, theme, 0.4);
  const { ctx: cNear, calls: near } = recordingContext();
  drawNodes(cNear, [node({ id: "n" })], pos, theme, 0.45);
  const rMid = ops(mid, "roundRect")[0];
  const rNear = ops(near, "roundRect")[0];
  const sq = lodSquareWorld(0.4);
  const wMid = rMid.args[2] as number;
  const hMid = rMid.args[3] as number;
  const wNear = rNear.args[2] as number;
  assert(wMid < NODE_W && wMid > sq, "mid width between card and square");
  assert(hMid < NODE_H && hMid > sq, "mid height between card and square");
  assert(wNear > wMid, "closer to 0.5 is closer to the card");
  assertEqual(ops(mid, "fillText").length, 1, "label still drawn while morphing");
  const text = ops(mid, "fillText")[0];
  assert((text.args[4] as number) < 1, "label fades during morph");
  assert((text.args[4] as number) > 0, "label not gone yet");
  assertEqual(ops(mid, "translate").length, 1, "card transform during morph");
}

const tests: [string, () => void][] = [
  ["skips nodes with depthOp <= 0", testSkipsNonPositiveDepth],
  ["skips nodes missing from pos", testSkipsMissingPosition],
  ["depth transform is SVG translate then scale from top-left", testDepthTransformMatchesSvg],
  ["fractional world positions are not rounded", testFractionalPositionsUnrounded],
  ["card is 152×48 rx10 with fill/stroke/strokeWidth", testCardChrome],
  ["rectOpacity applies to the rect only", testRectOpacityOnlyOnRect],
  ["badge, pin, and label match SVG local coords", testBadgePinAndLabel],
  ["unpinned nodes have no pin dots", testUnpinnedHasNoPin],
  ["subgroup label uses weight 600", testSubgroupLabelWeight],
  ["font shorthand is cached per size+weight", testFontCacheReusesShorthand],
  ["line-through uses font metrics", testLineThroughFromMetrics],
  ["no line-through when labelStrike is false", testNoStrikeWhenNotDone],
  ["long node names use a middle ellipsis", testLongLabelMiddleEllipsis],
  ["later array entries paint on top", testDrawOrderLaterOnTop],
  ["outside-link hollow ring at card right edge", testOutsideLinkRingAtRightEdge],
  ["outside-link ring falls back to badgeFill", testOutsideLinkRingFallsBackToBadgeFill],
  ["no outside ring when outsideLinks is 0", testNoOutsideRingWhenCountZero],
  ["save/restore is balanced", testSaveRestoreBalanced],
  ["lod t is 0 at k>=0.5 and 1 at low k", testLodTIsCardThenSquare],
  ["k=0.5 draws the same full card as today", testFullCardAtLodThreshold],
  ["low k draws a cheap solid square, no labels", testSquareAtLowZoom],
  ["between 0.5 and 0.35 the card shrinks and the label fades", testMorphShrinksTowardSquare],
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
