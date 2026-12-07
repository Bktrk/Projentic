/**
 * Graph geometry unit tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import {
  DEPTH_SCALE_PER_LAYER,
  DEPTH_TY_PER_LAYER,
  NODE_H,
  NODE_W,
  depthTransform,
  depthVisualRect,
  rectEdge,
  rectsOverlap,
  screenNodeRect,
} from "./graph-geometry";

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

function testCardSize() {
  assertEqual(NODE_W, 152, "NODE_W");
  assertEqual(NODE_H, 48, "NODE_H");
}

function testDepthTransform() {
  assertEqual(DEPTH_SCALE_PER_LAYER, 0.02, "DEPTH_SCALE_PER_LAYER");
  assertEqual(DEPTH_TY_PER_LAYER, 2, "DEPTH_TY_PER_LAYER");
  const z = depthTransform(0);
  assertEqual(z.scale, 1, "layer 0 scale");
  assertEqual(z.ty, 0, "layer 0 ty");
  const one = depthTransform(1);
  assertClose(one.scale, 0.98, "layer 1 scale");
  assertEqual(one.ty, 2, "layer 1 ty");
  const five = depthTransform(5);
  assertClose(five.scale, 0.9, "layer 5 scale");
  assertEqual(five.ty, 10, "layer 5 ty");
}

function testRectEdgeHorizontal() {
  const start = rectEdge({ x: 300, y: 100 }, { x: 100, y: 100 }, 76, 24, 2);
  assertClose(start.x, 178, "clipped x");
  assertClose(start.y, 100, "clipped y");
}

function testRectEdgeDegenerate() {
  const p = rectEdge({ x: 10, y: 20 }, { x: 10, y: 20 }, 76, 24);
  assertEqual(p.x, 10, "degenerate x");
  assertEqual(p.y, 20, "degenerate y");
}

function testDepthVisualRectIdentity() {
  const r = depthVisualRect(200, 100, null);
  assertEqual(r.cx, 200, "cx");
  assertEqual(r.cy, 100, "cy");
  assertEqual(r.hw, NODE_W / 2, "hw");
  assertEqual(r.hh, NODE_H / 2, "hh");
}

function testDepthVisualRectScaled() {
  const depth = depthTransform(1);
  const r = depthVisualRect(200, 100, depth);
  assertClose(r.hw, (NODE_W / 2) * 0.98, "scaled hw");
  assertClose(r.hh, (NODE_H / 2) * 0.98, "scaled hh");
  assertClose(r.cx, 200 - NODE_W / 2 + r.hw, "scaled cx");
  assertClose(r.cy, 100 - NODE_H / 2 + 2 + r.hh, "scaled cy");
}


function testScreenNodeRectMatchesUnscaledCard() {
  const origin = { left: 10, top: 20 };
  const cam = { x: 30, y: 40, k: 2 };
  const r = screenNodeRect(200, 100, null, cam, origin);
  assertClose(r.x, 10 + 30 + (200 - NODE_W / 2) * 2, "unscaled x");
  assertClose(r.y, 20 + 40 + (100 - NODE_H / 2) * 2, "unscaled y");
  assertClose(r.w, NODE_W * 2, "unscaled w");
  assertClose(r.h, NODE_H * 2, "unscaled h");
}

function testScreenNodeRectIncludesDepthScaleAndTy() {
  const depth = depthTransform(1);
  const origin = { left: 8, top: 16 };
  const cam = { x: 4, y: 6, k: 2 };
  const vis = depthVisualRect(200, 100, depth);
  const r = screenNodeRect(200, 100, depth, cam, origin);
  assertClose(r.x, origin.left + cam.x + (vis.cx - vis.hw) * cam.k, "x from visual left");
  assertClose(r.y, origin.top + cam.y + (vis.cy - vis.hh) * cam.k, "y from visual top");
  assertClose(r.w, vis.hw * 2 * cam.k, "w is scaled visual width");
  assertClose(r.h, vis.hh * 2 * cam.k, "h is scaled visual height");
  assertClose(r.w, NODE_W * depth.scale * cam.k, "w is NODE_W * depth * camera");
  assertClose(r.h, NODE_H * depth.scale * cam.k, "h is NODE_H * depth * camera");
  assertClose(r.y, origin.top + cam.y + (100 - NODE_H / 2 + depth.ty) * cam.k, "top includes ty");
  const flat = screenNodeRect(200, 100, null, cam, origin);
  assert(r.w < flat.w, "depth shrinks width vs unscaled");
  assert(r.y > flat.y, "ty pushes the rect down vs unscaled");
}

function testRectsOverlap() {
  assert(rectsOverlap(0, 0, 10, 10, 5, 5, 10, 10), "overlap");
  assert(!rectsOverlap(0, 0, 10, 10, 20, 20, 5, 5), "miss");
  assert(
    !rectsOverlap(0, 0, 10, 10, 10, 0, 10, 10),
    "edge touch is miss (strict <)",
  );
}

const tests: [string, () => void][] = [
  ["card size is 152×48", testCardSize],
  ["depthTransform is scale(1-0.02*layer), ty=layer*2", testDepthTransform],
  ["rectEdge clips a horizontal line to the card edge + pad", testRectEdgeHorizontal],
  ["rectEdge returns the target when from==to", testRectEdgeDegenerate],
  ["depthVisualRect identity depth is the unscaled card AABB", testDepthVisualRectIdentity],
  ["depthVisualRect scales about the top-left translate origin", testDepthVisualRectScaled],
  ["screenNodeRect is the unscaled card when depth is off", testScreenNodeRectMatchesUnscaledCard],
  ["screenNodeRect uses the renderer depth scale and ty", testScreenNodeRectIncludesDepthScaleAndTy],
  ["rectsOverlap detects overlap; edge-touch is a miss", testRectsOverlap],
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
