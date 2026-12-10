/**
 * Graph camera / drag exponential-ease unit tests. Run with `npm test` from ui/.
 * No node:test types — keep this file in the app tsconfig.
 */
import {
  GRAPH_EASE_DT_FALLBACK,
  GRAPH_EASE_DT_MAX,
  GRAPH_EASE_SETTLE_EPS,
  GRAPH_EASE_TAU,
  SCENE_HIDE_BEZIER_X1,
  SCENE_HIDE_BEZIER_X2,
  SCENE_HIDE_BEZIER_Y1,
  SCENE_HIDE_BEZIER_Y2,
  easeToward,
  graphEaseDt,
  graphEaseK,
  panZoomAboutPoint,
  unitBezierY,
  type GraphPt,
} from "./graph-ease";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
}

function testEaseK() {
  assertClose(graphEaseK(0), 0, "dt=0 → k=0");
  assertClose(graphEaseK(GRAPH_EASE_TAU), 1 - Math.exp(-1), "dt=tau → 1-1/e");
  assert(graphEaseK(1) > 0.99, "large dt nearly snaps");
  assert(graphEaseK(GRAPH_EASE_DT_FALLBACK) > 0, "60fps step is nonzero");
  assert(
    graphEaseK(GRAPH_EASE_DT_FALLBACK) < 0.5,
    "60fps step is a fraction, not a snap",
  );
}

function testGraphEaseDt() {
  assertClose(graphEaseDt(1000, 0), GRAPH_EASE_DT_FALLBACK, "no last → 1/60");
  assertClose(graphEaseDt(1016, 1000), 0.016, "16ms frame");
  assertClose(
    graphEaseDt(2000, 1000),
    GRAPH_EASE_DT_MAX,
    "hitch clamps to 50ms",
  );
}

function testEaseTowardStep() {
  const pos: GraphPt = { x: 0, y: 0 };
  const target: GraphPt = { x: 100, y: 40 };
  const dt = GRAPH_EASE_TAU;
  const k = 1 - Math.exp(-1);
  const settled = easeToward(pos, target, dt);
  assertClose(pos.x, 100 * k, "x += (target-x)*k");
  assertClose(pos.y, 40 * k, "y += (target-y)*k");
  assert(!settled, "far from target is not settled");
}

function testEaseTowardMutatesOnlyPos() {
  const pos: GraphPt = { x: 10, y: 20 };
  const target: GraphPt = { x: 30, y: 40 };
  easeToward(pos, target, 0.016);
  assertClose(target.x, 30, "target x unchanged");
  assertClose(target.y, 40, "target y unchanged");
}

function testSettleEps() {
  const pos: GraphPt = { x: 0, y: 0 };
  const inside = easeToward(pos, { x: GRAPH_EASE_SETTLE_EPS * 0.5, y: 0 }, 0);
  assert(inside, "already within 0.1px is settled (k=0 at dt=0)");
  assertClose(pos.x, 0, "dt=0 does not move");

  const far: GraphPt = { x: 0, y: 0 };
  const notYet = easeToward(far, { x: 1, y: 0 }, 0);
  assert(!notYet, "1px away at dt=0 is not settled");

  const coast: GraphPt = { x: 0, y: 0 };
  const snapped = easeToward(coast, { x: 0.05, y: 0 }, 1);
  assert(snapped, "long dt from 0.05px lands inside settle eps");
  assert(
    Math.hypot(0.05 - coast.x, 0 - coast.y) < GRAPH_EASE_SETTLE_EPS,
    "coasted position is within settle eps of target",
  );
}

function testPanZoomAboutPointKeepsWorld() {
  const pan: GraphPt = { x: 12, y: -8 };
  const origin: GraphPt = { x: 200, y: 90 };
  const prev = 1;
  const next = 2;
  const wx = (origin.x - pan.x) / prev;
  const wy = (origin.y - pan.y) / prev;
  const out = panZoomAboutPoint(pan, origin, prev, next);
  assertClose(out.x, origin.x - wx * next, "x matches zoom-about-point");
  assertClose(out.y, origin.y - wy * next, "y matches zoom-about-point");
  assertClose((origin.x - out.x) / next, wx, "world x under origin is fixed");
  assertClose((origin.y - out.y) / next, wy, "world y under origin is fixed");
  assertClose(pan.x, 12, "input pan is not mutated");
}

function testPanZoomTransformsTargetWithPan() {
  const pan: GraphPt = { x: 100, y: 50 };
  const target: GraphPt = { x: 110, y: 54 };
  const origin: GraphPt = { x: 0, y: 0 };
  const prev = 1;
  const next = 2;
  const pan2 = panZoomAboutPoint(pan, origin, prev, next);
  const target2 = panZoomAboutPoint(target, origin, prev, next);
  assertClose(
    target2.x - pan2.x,
    (target.x - pan.x) * (next / prev),
    "remaining pan error scales with zoom so they do not fight",
  );
  assertClose(
    target2.y - pan2.y,
    (target.y - pan.y) * (next / prev),
    "remaining pan error y scales with zoom",
  );
}

function testPinchPanThenZoomAboutNewMid() {
  const pan0: GraphPt = { x: 40, y: 10 };
  const oldMid: GraphPt = { x: 80, y: 30 };
  const newMid: GraphPt = { x: 95, y: 38 };
  const prev = 1;
  const next = 1.5;
  const dmid = { x: newMid.x - oldMid.x, y: newMid.y - oldMid.y };
  const translated = { x: pan0.x + dmid.x, y: pan0.y + dmid.y };
  const out = panZoomAboutPoint(translated, newMid, prev, next);
  const worldX = (oldMid.x - pan0.x) / prev;
  const worldY = (oldMid.y - pan0.y) / prev;
  assertClose(
    out.x,
    newMid.x - worldX * next,
    "add midpoint delta then zoom about new mid keeps the old-mid world point",
  );
  assertClose(out.y, newMid.y - worldY * next, "same for y");
}

function testUnitBezierHideCurve() {
  const y = (x: number) =>
    unitBezierY(
      SCENE_HIDE_BEZIER_X1,
      SCENE_HIDE_BEZIER_Y1,
      SCENE_HIDE_BEZIER_X2,
      SCENE_HIDE_BEZIER_Y2,
      x,
    );
  assertClose(y(0), 0, "t=0 is 0");
  assertClose(y(1), 1, "t=1 is 1");
  const mid = y(0.5);
  assert(mid > 0.05 && mid < 0.99, `mid is a fraction, not a snap (${mid})`);
  assert(y(0.2) < y(0.8), "curve is increasing");
}

const tests: [string, () => void][] = [
  ["hide-all-Systems cubic-bezier does not snap", testUnitBezierHideCurve],
  ["graphEaseK matches 1-exp(-dt/tau)", testEaseK],
  ["graphEaseDt fallback and hitch clamp", testGraphEaseDt],
  ["easeToward one step is pos+=(target-pos)*k", testEaseTowardStep],
  ["easeToward mutates pos only", testEaseTowardMutatesOnlyPos],
  ["settle eps is 0.1px; dt=0 does not move", testSettleEps],
  ["panZoomAboutPoint keeps world point under origin", testPanZoomAboutPointKeepsWorld],
  ["zooming pan and target together scales leftover pan error", testPanZoomTransformsTargetWithPan],
  ["pinch: dmid then zoom-about new mid is world-tracking pan", testPinchPanThenZoomAboutNewMid],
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
