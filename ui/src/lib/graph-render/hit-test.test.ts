/**
 * Hit-index unit tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import {
  LOD_FULL_K,
  LOD_HIT_MIN_SCREEN_PX,
  lodHitSize,
  lodSquareWorld,
} from "./draw-nodes";
import { NODE_H, NODE_W, depthVisualRect, rectsOverlap } from "./graph-geometry";
import { buildHitIndex, hitTest, nodesInRect, type HitIndex } from "./hit-test";
import type { Hit, SceneNode } from "./types";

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

function assertDeepEqual(a: unknown, b: unknown, msg: string) {
  const sa = JSON.stringify(a);
  const sb = JSON.stringify(b);
  if (sa !== sb) fail(`${msg}: ${sa} vs ${sb}`);
}

function sceneNode(partial: Partial<SceneNode> & { id: string }): SceneNode {
  return {
    kind: "task",
    label: partial.id,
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
    fill: "#000",
    strokeColor: "#000",
    strokeWidth: 1.25,
    rectOpacity: 1,
    badgeFill: "#6b7280",
    labelFill: "#fff",
    labelSize: 12,
    labelWeight: 500,
    labelStrike: false,
    pinFill: "#fff",
    pinHitFill: "#000",
    outsideLinks: 0,
    ...partial,
  };
}

function posMap(
  entries: [string, { x: number; y: number }][],
): Map<string, { x: number; y: number }> {
  return new Map(entries);
}

function indexOf(
  nodes: SceneNode[],
  positions: [string, { x: number; y: number }][],
): HitIndex {
  return buildHitIndex(nodes, posMap(positions));
}

/** Card-space → world, matching SVG `translate(x-w/2, y-h/2+ty) scale(sc)`. */
function worldFromCard(
  p: { x: number; y: number },
  node: Pick<SceneNode, "depthScale" | "depthTy">,
  lx: number,
  ly: number,
): { x: number; y: number } {
  const originX = p.x - NODE_W / 2;
  const originY = p.y - NODE_H / 2 + node.depthTy;
  return {
    x: originX + lx * node.depthScale,
    y: originY + ly * node.depthScale,
  };
}

function cardCenterWorld(
  p: { x: number; y: number },
  node: Pick<SceneNode, "depthScale" | "depthTy">,
): { x: number; y: number } {
  return worldFromCard(p, node, NODE_W / 2, NODE_H / 2);
}

function pinWorld(
  p: { x: number; y: number },
  node: Pick<SceneNode, "depthScale" | "depthTy">,
): { x: number; y: number } {
  return worldFromCard(p, node, NODE_W - 12, NODE_H - 11);
}

function pointInRoundedRect(
  px: number,
  py: number,
  left: number,
  top: number,
  w: number,
  h: number,
  r: number,
): boolean {
  if (px < left || py < top || px > left + w || py > top + h) return false;
  const rr = Math.min(Math.max(r, 0), w / 2, h / 2);
  const x0 = left + rr;
  const x1 = left + w - rr;
  const y0 = top + rr;
  const y1 = top + h - rr;
  if (px >= x0 && px <= x1) return true;
  if (py >= y0 && py <= y1) return true;
  const cx = px < x0 ? x0 : x1;
  const cy = py < y0 ? y0 : y1;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= rr * rr;
}

function bruteHit(
  nodes: SceneNode[],
  pos: Map<string, { x: number; y: number }>,
  wx: number,
  wy: number,
): Hit {
  let found: Hit = null;
  for (const node of nodes) {
    const p = pos.get(node.id);
    if (!p) continue;
    if (!node.clickable || node.depthOp < 0.15) continue;
    const vis = depthVisualRect(p.x, p.y, {
      scale: node.depthScale,
      ty: node.depthTy,
    });
    const sc = node.depthScale;
    if (sc === 0) continue;
    const lx = (wx - (vis.cx - vis.hw)) / sc;
    const ly = (wy - (vis.cy - vis.hh)) / sc;
    if (node.pinned) {
      const dx = lx - (NODE_W - 12);
      const dy = ly - (NODE_H - 11);
      if (dx * dx + dy * dy <= 100) {
        found = { kind: "pin", id: node.id };
        continue;
      }
    }
    if (pointInRoundedRect(lx, ly, 0, 0, NODE_W, NODE_H, 10)) {
      found = { kind: "node", id: node.id };
    }
  }
  return found;
}

function bruteNodesInRect(
  nodes: SceneNode[],
  pos: Map<string, { x: number; y: number }>,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): string[] {
  const x0 = Math.min(minX, maxX);
  const y0 = Math.min(minY, maxY);
  const w = Math.abs(maxX - minX);
  const h = Math.abs(maxY - minY);
  const out: string[] = [];
  for (const node of nodes) {
    const p = pos.get(node.id);
    if (!p) continue;
    const vis = depthVisualRect(p.x, p.y, {
      scale: node.depthScale,
      ty: node.depthTy,
    });
    if (
      rectsOverlap(
        vis.cx - vis.hw,
        vis.cy - vis.hh,
        vis.hw * 2,
        vis.hh * 2,
        x0,
        y0,
        w,
        h,
      )
    ) {
      out.push(node.id);
    }
  }
  return out;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function testEmptyMiss() {
  const idx = indexOf([], []);
  assertEqual(hitTest(idx, 0, 0), null, "empty hit");
  assertDeepEqual(nodesInRect(idx, 0, 0, 100, 100), [], "empty marquee");
}

function testBasicNodeHit() {
  const n = sceneNode({ id: "a" });
  const p = { x: 200, y: 100 };
  const idx = indexOf([n], [["a", p]]);
  const c = cardCenterWorld(p, n);
  assertDeepEqual(hitTest(idx, c.x, c.y), { kind: "node", id: "a" }, "center");
  assertEqual(hitTest(idx, c.x + 400, c.y), null, "far miss");
}

function testOverlapOrdering() {
  const a = sceneNode({ id: "a" });
  const b = sceneNode({ id: "b" });
  const p = { x: 80, y: 40 };
  const idx = indexOf(
    [a, b],
    [
      ["a", p],
      ["b", p],
    ],
  );
  const c = cardCenterWorld(p, b);
  assertDeepEqual(
    hitTest(idx, c.x, c.y),
    { kind: "node", id: "b" },
    "last drawn wins",
  );
  const idxRev = indexOf(
    [b, a],
    [
      ["b", p],
      ["a", p],
    ],
  );
  assertDeepEqual(
    hitTest(idxRev, c.x, c.y),
    { kind: "node", id: "a" },
    "reversed draw order",
  );
}

function testPinPriority() {
  const n = sceneNode({ id: "p", pinned: true });
  const p = { x: 300, y: 200 };
  const idx = indexOf([n], [["p", p]]);
  const pin = pinWorld(p, n);
  assertDeepEqual(
    hitTest(idx, pin.x, pin.y),
    { kind: "pin", id: "p" },
    "pin center",
  );
  // Just outside the r=10 hit circle along +x in card space.
  const outside = worldFromCard(p, n, NODE_W - 12 + 10.05, NODE_H - 11);
  assertDeepEqual(
    hitTest(idx, outside.x, outside.y),
    { kind: "node", id: "p" },
    "beside pin still on card",
  );
  const unpinned = sceneNode({ id: "u", pinned: false });
  const idxU = indexOf([unpinned], [["u", p]]);
  assertDeepEqual(
    hitTest(idxU, pin.x, pin.y),
    { kind: "node", id: "u" },
    "unpinned pin-spot is the card",
  );
}

function testPinLosesToTopmostNode() {
  const lower = sceneNode({ id: "lower", pinned: true });
  const upper = sceneNode({ id: "upper", pinned: false });
  const p = { x: 100, y: 100 };
  const idx = indexOf(
    [lower, upper],
    [
      ["lower", p],
      ["upper", p],
    ],
  );
  const pin = pinWorld(p, lower);
  assertDeepEqual(
    hitTest(idx, pin.x, pin.y),
    { kind: "node", id: "upper" },
    "top card covers lower pin",
  );
}

function testDepthScaleEdges() {
  const n = sceneNode({
    id: "d",
    depthScale: 0.5,
    depthTy: 10,
    layer: 25,
  });
  const p = { x: 100, y: 100 };
  const idx = indexOf([n], [["d", p]]);
  const vis = depthVisualRect(p.x, p.y, { scale: 0.5, ty: 10 });
  const c = { x: vis.cx, y: vis.cy };
  assertDeepEqual(
    hitTest(idx, c.x, c.y),
    { kind: "node", id: "d" },
    "scaled center hits",
  );

  // Unscaled card bottom-right is (p.x+NODE_W/2, p.y+NODE_H/2) = (176, 124).
  // Scaled AABB right/bottom = origin+(NODE_W*0.5, NODE_H*0.5) = (100, 110).
  assertEqual(hitTest(idx, 150, 100), null, "inside unscaled, outside scaled");

  const originX = vis.cx - vis.hw;
  const originY = vis.cy - vis.hh;
  assertEqual(originX, p.x - NODE_W / 2, "depthVisualRect left is translate x");
  assertEqual(
    originY,
    p.y - NODE_H / 2 + 10,
    "depthVisualRect top includes ty",
  );

  // AABB top-left is outside rx=10 (world rx=5).
  assertEqual(hitTest(idx, originX, originY), null, "rounded corner miss");

  // Mid-left edge of the scaled card (inside the straight side).
  const midLeft = { x: originX + 0.5, y: vis.cy };
  assertDeepEqual(
    hitTest(idx, midLeft.x, midLeft.y),
    { kind: "node", id: "d" },
    "scaled left edge hits",
  );

  // Just past the scaled right edge.
  assertEqual(
    hitTest(idx, vis.cx + vis.hw + 0.5, vis.cy),
    null,
    "past scaled right",
  );
}

function testNonClickableSkip() {
  const p = { x: 50, y: 50 };
  const dead = sceneNode({ id: "dead", clickable: false });
  const idxDead = indexOf([dead], [["dead", p]]);
  const c = cardCenterWorld(p, dead);
  assertEqual(hitTest(idxDead, c.x, c.y), null, "!clickable skip");

  const faint = sceneNode({ id: "faint", clickable: true, depthOp: 0.149 });
  const idxFaint = indexOf([faint], [["faint", p]]);
  assertEqual(hitTest(idxFaint, c.x, c.y), null, "depthOp < 0.15 skip");

  const edge = sceneNode({ id: "edge", clickable: true, depthOp: 0.15 });
  const idxEdge = indexOf([edge], [["edge", p]]);
  assertDeepEqual(
    hitTest(idxEdge, c.x, c.y),
    { kind: "node", id: "edge" },
    "depthOp === 0.15 hits",
  );

  const topDead = sceneNode({ id: "top", clickable: false });
  const under = sceneNode({ id: "under" });
  const idxUnder = indexOf(
    [under, topDead],
    [
      ["under", p],
      ["top", p],
    ],
  );
  assertDeepEqual(
    hitTest(idxUnder, c.x, c.y),
    { kind: "node", id: "under" },
    "non-clickable top falls through",
  );
}

function testMarqueeAabbNotRounded() {
  const n = sceneNode({ id: "m" });
  const p = { x: 200, y: 100 };
  const idx = indexOf([n], [["m", p]]);
  const vis = depthVisualRect(p.x, p.y, { scale: 1, ty: 0 });
  const left = vis.cx - vis.hw;
  const top = vis.cy - vis.hh;
  // Tiny marquee covering only the sharp AABB corner (outside rx=10).
  const ids = nodesInRect(idx, left, top, left + 1, top + 1);
  assertDeepEqual(ids, ["m"], "marquee uses AABB, not rounded");
  assertEqual(hitTest(idx, left, top), null, "same corner is not a point hit");
}

function testMarqueeDepthVisualRect() {
  const n = sceneNode({ id: "s", depthScale: 0.5, depthTy: 8 });
  const p = { x: 0, y: 0 };
  const idx = indexOf([n], [["s", p]]);
  const vis = depthVisualRect(0, 0, { scale: 0.5, ty: 8 });
  const scaledRight = vis.cx + vis.hw;
  const scaledBottom = vis.cy + vis.hh;
  assertDeepEqual(
    nodesInRect(idx, vis.cx - 1, vis.cy - 1, vis.cx + 1, vis.cy + 1),
    ["s"],
    "scaled AABB center",
  );
  // Unscaled card extends to x = NODE_W/2 = 76; scaled only to scaledRight.
  assertDeepEqual(
    nodesInRect(idx, scaledRight + 4, vis.cy - 1, scaledRight + 20, vis.cy + 1),
    [],
    "outside scaled AABB (would hit unscaled)",
  );
  assert(
    scaledRight < NODE_W / 2,
    "scaled right is left of unscaled right",
  );
  void scaledBottom;
}

function testMarqueeEdgeTouchMiss() {
  const n = sceneNode({ id: "t" });
  const p = { x: 0, y: 0 };
  const idx = indexOf([n], [["t", p]]);
  const vis = depthVisualRect(0, 0, null);
  const right = vis.cx + vis.hw;
  const top = vis.cy - vis.hh;
  const bottom = vis.cy + vis.hh;
  assertDeepEqual(
    nodesInRect(idx, right, top, right + 10, bottom),
    [],
    "edge-touch miss (rectsOverlap strict)",
  );
}

function testMissingPosSkipped() {
  const n = sceneNode({ id: "gone" });
  const idx = buildHitIndex([n], new Map());
  assertEqual(hitTest(idx, 0, 0), null, "no pos");
  assertDeepEqual(nodesInRect(idx, -1000, -1000, 1000, 1000), [], "no pos rect");
}

function testLodHitUsesDrawnSizeAndFloor() {
  const n = sceneNode({ id: "a" });
  const p = { x: 200, y: 100 };
  const idx = indexOf([n], [["a", p]]);
  const c = cardCenterWorld(p, n);

  assertDeepEqual(
    hitTest(idx, c.x, c.y, LOD_FULL_K),
    { kind: "node", id: "a" },
    "center at k=0.5",
  );
  const cardLeft = c.x - NODE_W / 2 + 1;
  assertDeepEqual(
    hitTest(idx, cardLeft, c.y, LOD_FULL_K),
    { kind: "node", id: "a" },
    "card edge still hits at k=0.5",
  );

  const k = 0.25;
  const size = { hw: 0, hh: 0, rx: 0 };
  lodHitSize(1, k, 1, size);
  assertDeepEqual(
    hitTest(idx, c.x, c.y, k),
    { kind: "node", id: "a" },
    "square center hits",
  );
  assertEqual(
    hitTest(idx, cardLeft, c.y, k),
    null,
    "old card edge misses the square",
  );

  const drawnHalf = lodSquareWorld(k) / 2;
  const floorHalf = LOD_HIT_MIN_SCREEN_PX / k / 2;
  assert(floorHalf > drawnHalf, "floor is larger than the square");
  assertClose(size.hw, floorHalf, "hit half uses the 16px floor");
  const insideFloor = c.x + (drawnHalf + floorHalf) / 2;
  assertDeepEqual(
    hitTest(idx, insideFloor, c.y, k),
    { kind: "node", id: "a" },
    "point outside the square but inside the hit floor",
  );
  assertEqual(
    hitTest(idx, c.x + floorHalf + 2, c.y, k),
    null,
    "past the hit floor misses",
  );

  const pinned = sceneNode({ id: "p", pinned: true });
  const idxP = indexOf([pinned], [["p", p]]);
  const pin = pinWorld(p, pinned);
  assertDeepEqual(
    hitTest(idxP, pin.x, pin.y, LOD_FULL_K),
    { kind: "pin", id: "p" },
    "pin hits at full card zoom",
  );
  assertEqual(
    hitTest(idxP, pin.x, pin.y, k),
    null,
    "pin chrome is not hittable in square mode",
  );
}

function testThousandMatchesBrute() {
  const rand = mulberry32(0xc0ffee);
  const nodes: SceneNode[] = [];
  const pos = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < 1000; i++) {
    const depthScale = 1 - 0.02 * Math.floor(rand() * 6);
    const depthTy = Math.floor(rand() * 6) * 2;
    const clickable = rand() > 0.08;
    const depthOp = clickable ? 0.2 + rand() * 0.8 : rand() * 0.2;
    nodes.push(
      sceneNode({
        id: `n${i}`,
        pinned: rand() < 0.2,
        clickable,
        depthOp,
        depthScale,
        depthTy,
        layer: Math.round((1 - depthScale) / 0.02),
      }),
    );
    pos.set(`n${i}`, {
      x: rand() * 4000 - 200,
      y: rand() * 3000 - 150,
    });
  }
  // Cluster a few on the same point so draw-order ties are exercised.
  const cluster = { x: 500, y: 500 };
  for (let i = 0; i < 8; i++) pos.set(`n${i}`, cluster);

  const idx = buildHitIndex(nodes, pos);

  const queries: { x: number; y: number }[] = [];
  for (let i = 0; i < 250; i++) {
    queries.push({ x: rand() * 4200 - 300, y: rand() * 3200 - 250 });
  }
  for (let i = 0; i < nodes.length; i += 7) {
    const p = pos.get(nodes[i].id)!;
    queries.push(cardCenterWorld(p, nodes[i]));
    queries.push(pinWorld(p, nodes[i]));
    queries.push(worldFromCard(p, nodes[i], 0, 0));
    queries.push(worldFromCard(p, nodes[i], NODE_W, NODE_H));
  }

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    const got = hitTest(idx, q.x, q.y);
    const want = bruteHit(nodes, pos, q.x, q.y);
    assertDeepEqual(got, want, `hit ${i} @ ${q.x},${q.y}`);
  }

  const rects: [number, number, number, number][] = [];
  for (let i = 0; i < 80; i++) {
    const x = rand() * 4000 - 200;
    const y = rand() * 3000 - 150;
    rects.push([x, y, x + rand() * 400, y + rand() * 200]);
  }
  rects.push([-10000, -10000, 10000, 10000]);
  rects.push([500, 500, 500, 500]);
  rects.push([0, 0, 1, 1]);

  for (let i = 0; i < rects.length; i++) {
    const [minX, minY, maxX, maxY] = rects[i];
    const got = nodesInRect(idx, minX, minY, maxX, maxY);
    const want = bruteNodesInRect(nodes, pos, minX, minY, maxX, maxY);
    assertDeepEqual(got, want, `rect ${i}`);
  }
}

const tests: [string, () => void][] = [
  ["empty index misses", testEmptyMiss],
  ["basic node hit / far miss", testBasicNodeHit],
  ["overlapping cards: last drawn wins", testOverlapOrdering],
  ["pin r10 beats the card; unpinned is the card", testPinPriority],
  ["topmost node body covers a lower pin", testPinLosesToTopmostNode],
  ["depth scale shrinks the hit from the top-left", testDepthScaleEdges],
  ["non-clickable and depthOp<0.15 are skipped", testNonClickableSkip],
  ["marquee uses AABB (rounded corner still selected)", testMarqueeAabbNotRounded],
  ["marquee overlap uses depthVisualRect", testMarqueeDepthVisualRect],
  ["marquee edge-touch is a miss", testMarqueeEdgeTouchMiss],
  ["nodes without positions are omitted", testMissingPosSkipped],
  ["lod hit uses drawn size with a 16px floor", testLodHitUsesDrawnSizeAndFloor],
  ["1000-node random index matches brute force", testThousandMatchesBrute],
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
