/**
 * Project frame wrap / ease / separation tests. Run with `npm test` from ui/.
 */
import {
  FRAME_GAP,
  FRAME_LABEL_H,
  FRAME_PAD,
  createEasedFrame,
  createSeparationScratch,
  easeFrame,
  frameTarget,
  separateProjects,
  seedDriftByProject,
  syncBodies,
  updateFrameTargets,
  type FrameBox,
} from "./graph-frames";
import { GRAPH_EASE_DT_FALLBACK } from "./graph-ease";

function fail(msg: string): never {
  throw new Error(msg);
}
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}
function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
}

const HW = 76;
const HH = 24;
type B = { id: string; x: number; y: number; vx: number; vy: number };
const body = (id: string, x: number, y: number): B => ({ id, x, y, vx: 0, vy: 0 });

function testFrameTarget() {
  const pos = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 300, y: 100 }],
  ]);
  const out: FrameBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  assert(frameTarget(["a", "b", "missing"], pos, HW, HH, out), "has members");
  assertClose(out.minX, -HW - FRAME_PAD, "minX");
  assertClose(out.maxX, 300 + HW + FRAME_PAD, "maxX");
  assertClose(out.minY, -HH - FRAME_PAD - FRAME_LABEL_H, "minY has label strip");
  assertClose(out.maxY, 100 + HH + FRAME_PAD, "maxY");
  const keep = { ...out };
  assert(!frameTarget(["missing"], pos, HW, HH, out), "no members → false");
  assert(out.minX === keep.minX && out.maxY === keep.maxY, "empty leaves out untouched");
}

function testEaseConverges() {
  const f = createEasedFrame();
  f.target = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  assert(easeFrame(f, GRAPH_EASE_DT_FALLBACK), "first frame lands on target");
  assertClose(f.cur.maxX, 100, "first frame snaps");

  f.target = { minX: -200, minY: -50, maxX: 400, maxY: 300 };
  let prevGap = Infinity;
  let settled = false;
  let frames = 0;
  while (!settled && frames < 600) {
    settled = easeFrame(f, GRAPH_EASE_DT_FALLBACK);
    const gap = Math.max(
      Math.abs(f.target.minX - f.cur.minX),
      Math.abs(f.target.maxX - f.cur.maxX),
      Math.abs(f.target.minY - f.cur.minY),
      Math.abs(f.target.maxY - f.cur.maxY),
    );
    assert(gap <= prevGap, "gap never grows");
    if (frames === 0) assert(gap > 100, "first step is a fraction, not a jump");
    prevGap = gap;
    frames++;
  }
  assert(settled, "settles");
  assert(frames < 60, `settles within a second at 60fps (took ${frames})`);
  assertClose(f.cur.minX, -200, "exact at rest");
  assert(f.cur.minX >= f.target.minX && f.cur.maxX <= 400, "no overshoot");
}

function overlapOf(bodies: B[], projectOf: Map<string, string>): number {
  const boxes = new Map<string, FrameBox>();
  for (const b of bodies) {
    const pid = projectOf.get(b.id)!;
    const r = boxes.get(pid) ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    r.minX = Math.min(r.minX, b.x - HW - FRAME_PAD);
    r.maxX = Math.max(r.maxX, b.x + HW + FRAME_PAD);
    r.minY = Math.min(r.minY, b.y - HH - FRAME_PAD - FRAME_LABEL_H);
    r.maxY = Math.max(r.maxY, b.y + HH + FRAME_PAD);
    boxes.set(pid, r);
  }
  const list = [...boxes.values()];
  let worst = 0;
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i];
      const C = list[j];
      const ox = Math.min(A.maxX, C.maxX) - Math.max(A.minX, C.minX);
      const oy = Math.min(A.maxY, C.maxY) - Math.max(A.minY, C.minY);
      if (ox > 0 && oy > 0) worst = Math.max(worst, Math.min(ox, oy));
    }
  return worst;
}

function threeOverlapping() {
  const bodies: B[] = [];
  const projectOf = new Map<string, string>();
  const add = (pid: string, n: number, ox: number, oy: number) => {
    for (let i = 0; i < n; i++) {
      const id = `${pid}${i}`;
      bodies.push(body(id, ox + (i % 5) * 200, oy + Math.floor(i / 5) * 120));
      projectOf.set(id, pid);
    }
  };
  add("A", 3, 0, 0);
  add("B", 12, 150, 60);
  add("C", 40, 500, -100);
  return { bodies, projectOf };
}

function testSeparation() {
  const { bodies, projectOf } = threeOverlapping();
  assert(overlapOf(bodies, projectOf) > 0, "starts overlapping");
  const s = createSeparationScratch();
  const pinned = new Set<string>();
  let prevShift = Infinity;
  let grew = 0;
  let last = 0;
  for (let t = 0; t < 400; t++) {
    const shift = separateProjects(bodies, projectOf, pinned, HW, HH, s);
    if (shift > prevShift + 1e-6) grew++;
    prevShift = shift;
    last = shift;
  }
  assertClose(overlapOf(bodies, projectOf), 0, "no frame overlap after N steps");
  assert(last < 0.5, `motion dies out (last shift ${last})`);
  assert(grew <= 3, `shift does not oscillate (grew ${grew} times)`);

  // At rest, a further pass does nothing.
  const snap = bodies.map((b) => [b.x, b.y]);
  for (let t = 0; t < 50; t++) separateProjects(bodies, projectOf, pinned, HW, HH, s);
  let drift = 0;
  bodies.forEach((b, i) => (drift = Math.max(drift, Math.hypot(b.x - snap[i][0], b.y - snap[i][1]))));
  assert(drift < 2, `rests in place (drift ${drift})`);
}

function testSeparationSteps() {
  const { bodies, projectOf } = threeOverlapping();
  const s = createSeparationScratch();
  const before = bodies.map((b) => [b.x, b.y]);
  separateProjects(bodies, projectOf, new Set(), HW, HH, s);
  let maxMove = 0;
  bodies.forEach((b, i) => (maxMove = Math.max(maxMove, Math.hypot(b.x - before[i][0], b.y - before[i][1]))));
  assert(maxMove > 0, "first step moves");
  assert(maxMove < 400 * 0.5, "one step is eased, not a snap apart");
}

function testPinnedProjectHolds() {
  const { bodies, projectOf } = threeOverlapping();
  const pinned = new Set(["B0"]);
  const bBefore = bodies.filter((b) => projectOf.get(b.id) === "B").map((b) => [b.x, b.y]);
  const s = createSeparationScratch();
  for (let t = 0; t < 400; t++) separateProjects(bodies, projectOf, pinned, HW, HH, s);
  const bAfter = bodies.filter((b) => projectOf.get(b.id) === "B");
  bAfter.forEach((b, i) => {
    assertClose(b.x, bBefore[i][0], "pinned project x holds");
    assertClose(b.y, bBefore[i][1], "pinned project y holds");
  });
  assertClose(overlapOf(bodies, projectOf), 0, "others still clear it");
}

function testGapKept() {
  const bodies = [body("a", 0, 0), body("b", 0, 0)];
  const projectOf = new Map([
    ["a", "A"],
    ["b", "B"],
  ]);
  const s = createSeparationScratch();
  for (let t = 0; t < 400; t++) separateProjects(bodies, projectOf, new Set(), HW, HH, s);
  const dx = Math.abs(bodies[0].x - bodies[1].x);
  const dy = Math.abs(bodies[0].y - bodies[1].y);
  const wide = 2 * (HW + FRAME_PAD);
  const tall = 2 * HH + 2 * FRAME_PAD + FRAME_LABEL_H;
  assert(dx >= wide + FRAME_GAP - 1 || dy >= tall + FRAME_GAP - 1, "frames end a gap apart");
}

function testReseedKeepsLive() {
  const bodies = new Map<string, B>([
    ["a", body("a", 123.4, -56.7)],
    ["b", body("b", 999, 888)],
    ["gone", body("gone", 1, 1)],
  ]);
  const a = bodies.get("a")!;
  const added = syncBodies(bodies, ["a", "b", "new"], () => ({ x: 0, y: 0 }), body);
  assert(added.length === 1 && added[0] === "new", "only new is added");
  assert(!bodies.has("gone"), "removed id drops");
  assert(bodies.get("a") === a, "existing body object kept");
  assertClose(a.x, 123.4, "existing x untouched");
  assertClose(a.y, -56.7, "existing y untouched");
  assertClose(bodies.get("b")!.x, 999, "other existing untouched");
}

function testSeedDrift() {
  const live = new Map([
    ["a", { x: 110, y: 20 }],
    ["b", { x: 210, y: 40 }],
    ["c", { x: 0, y: 0 }],
  ]);
  const seed = new Map([
    ["a", { x: 10, y: 0 }],
    ["b", { x: 110, y: 0 }],
    ["c", { x: 0, y: 0 }],
    ["new", { x: 500, y: 500 }],
  ]);
  const projectOf = new Map([
    ["a", "A"],
    ["b", "A"],
    ["c", "C"],
    ["new", "A"],
  ]);
  const d = seedDriftByProject(live, seed, projectOf);
  assertClose(d.get("A")!.dx, 100, "A drift x");
  assertClose(d.get("A")!.dy, 30, "A drift y");
  assertClose(d.get("C")!.dx, 0, "C did not drift");
}

function testUpdateFrameTargets() {
  const bodies = new Map([
    ["a", { x: 0, y: 0 }],
    ["b", { x: 300, y: 100 }],
    ["c", { x: 1000, y: 0 }],
    ["loose", { x: 5000, y: 5000 }],
  ]);
  const projectOf = new Map([
    ["a", "A"],
    ["b", "A"],
    ["c", "C"],
  ]);
  const frames = new Map<string, ReturnType<typeof createEasedFrame>>();
  frames.set("gone", createEasedFrame());
  const seen = new Set<string>();
  updateFrameTargets(bodies, projectOf, HW, HH, frames, seen);
  assert(!frames.has("gone"), "frame of a vanished project drops");
  const A = frames.get("A")!.target;
  const ref: FrameBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  frameTarget(["a", "b"], bodies, HW, HH, ref);
  assertClose(A.minX, ref.minX, "matches frameTarget minX");
  assertClose(A.minY, ref.minY, "matches frameTarget minY");
  assertClose(A.maxX, ref.maxX, "matches frameTarget maxX");
  assertClose(A.maxY, ref.maxY, "matches frameTarget maxY");
  const objA = frames.get("A");
  updateFrameTargets(bodies, projectOf, HW, HH, frames, seen);
  assert(frames.get("A") === objA, "frame objects are reused");
  assertClose(frames.get("A")!.target.minX, ref.minX, "stable on a second pass");
}

testFrameTarget();
testUpdateFrameTargets();
testSeedDrift();
testEaseConverges();
testSeparation();
testSeparationSteps();
testPinnedProjectHolds();
testGapKept();
testReseedKeepsLive();
console.log("graph-frames tests passed");
