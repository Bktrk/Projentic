/**
 * Project frame wrap / ease / separation tests. Run with `npm test` from ui/.
 */
import {
  FRAME_GAP,
  FRAME_LABEL_H,
  FRAME_PAD,
  PACK_GAP,
  commitProjectPack,
  createEasedFrame,
  createPackState,
  createSeparationScratch,
  easeFrame,
  frameTarget,
  separateProjects,
  seedDriftByProject,
  stepProjectPack,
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

function testEaseGrowsImmediately() {
  const f = createEasedFrame();
  f.target = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  assert(easeFrame(f, GRAPH_EASE_DT_FALLBACK), "first frame lands on target");
  assertClose(f.cur.maxX, 100, "first frame snaps");

  f.target = { minX: -200, minY: -50, maxX: 400, maxY: 300 };
  assert(easeFrame(f, GRAPH_EASE_DT_FALLBACK), "grow-only step settles");
  assertClose(f.cur.minX, -200, "grows left immediately");
  assertClose(f.cur.minY, -50, "grows top immediately");
  assertClose(f.cur.maxX, 400, "grows right immediately");
  assertClose(f.cur.maxY, 300, "grows bottom immediately");
}

function testEaseShrinksSmoothly() {
  const f = createEasedFrame();
  f.target = { minX: -200, minY: -50, maxX: 400, maxY: 300 };
  assert(easeFrame(f, GRAPH_EASE_DT_FALLBACK), "first frame lands on target");

  f.target = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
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
    if (frames === 0) {
      assert(gap > 100, "first shrink step is a fraction, not a jump");
      assert(f.cur.minX < 0, "left edge has not snapped inward");
      assert(f.cur.maxX > 100, "right edge has not snapped inward");
    }
    prevGap = gap;
    frames++;
  }
  assert(settled, "settles");
  assert(frames < 60, `settles within a second at 60fps (took ${frames})`);
  assertClose(f.cur.minX, 0, "exact at rest");
  assert(f.cur.minX <= f.target.minX && f.cur.maxX >= 100, "shrink never undershoots");
}

function testEaseContainsOutwardMember() {
  const pos = new Map([["a", { x: 0, y: 0 }]]);
  const f = createEasedFrame();
  assert(frameTarget(["a"], pos, HW, HH, f.target), "has member");
  easeFrame(f, GRAPH_EASE_DT_FALLBACK);
  pos.set("a", { x: 500, y: -200 });
  assert(frameTarget(["a"], pos, HW, HH, f.target), "updated");
  easeFrame(f, GRAPH_EASE_DT_FALLBACK);
  const p = pos.get("a")!;
  assert(p.x - HW >= f.cur.minX - 1e-9, "card left inside");
  assert(p.x + HW <= f.cur.maxX + 1e-9, "card right inside");
  assert(p.y - HH >= f.cur.minY - 1e-9, "card top inside");
  assert(p.y + HH <= f.cur.maxY + 1e-9, "card bottom inside");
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

function farPair() {
  const bodies = [
    body("a1", 0, 0),
    body("a2", 200, 40),
    body("b1", 40, 900),
    body("b2", 240, 980),
  ];
  const projectOf = new Map([
    ["a1", "A"],
    ["a2", "A"],
    ["b1", "B"],
    ["b2", "B"],
  ]);
  return { bodies, projectOf };
}

function visualBox(bodies: B[], ids: string[], shift: { x: number; y: number }) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bodies) {
    if (!ids.includes(b.id)) continue;
    minX = Math.min(minX, b.x + shift.x);
    maxX = Math.max(maxX, b.x + shift.x);
    minY = Math.min(minY, b.y + shift.y);
    maxY = Math.max(maxY, b.y + shift.y);
  }
  return {
    minX: minX - HW - FRAME_PAD,
    maxX: maxX + HW + FRAME_PAD,
    minY: minY - HH - FRAME_PAD - FRAME_LABEL_H,
    maxY: maxY + HH + FRAME_PAD,
  };
}

function testCommitPackSnapsColumn() {
  const { bodies, projectOf } = farPair();
  const rel = bodies[1].x - bodies[0].x;
  const s = createPackState();
  commitProjectPack(s, bodies, projectOf, ["A", "B"], HW, HH);
  const A = visualBox(bodies, ["a1", "a2"], s.shifts.get("A")!);
  const B = visualBox(bodies, ["b1", "b2"], s.shifts.get("B")!);
  assertClose(B.minY - A.maxY, PACK_GAP, "frames pack with one margin", 1);
  assertClose(B.minX, A.minX, "left edges align", 1);
  assertClose(bodies[1].x - bodies[0].x, rel, "layout inside the box holds");
  assertClose(s.shifts.get("A")!.x, s.shifts.get("A")!.tx, "A shift snapped");
  assertClose(s.shifts.get("B")!.y, s.shifts.get("B")!.ty, "B shift snapped");
}

function testPackClosesGap() {
  const { bodies, projectOf } = farPair();
  const rel = bodies[1].x - bodies[0].x;
  const relY = bodies[1].y - bodies[0].y;
  const s = createPackState();
  const order = ["A", "B"];
  let now = 0;
  let first = 0;
  for (let t = 0; t < 90; t++) {
    now += 1000 / 60;
    const left = stepProjectPack(s, bodies, projectOf, order, HW, HH, now);
    if (t === 0) first = left;
    if (left < 0.5 && t > 2) break;
  }
  assert(first > 100, `first step eases, it does not snap (left ${first})`);
  const A = visualBox(bodies, ["a1", "a2"], s.shifts.get("A")!);
  const B = visualBox(bodies, ["b1", "b2"], s.shifts.get("B")!);
  assertClose(B.minY - A.maxY, PACK_GAP, "frames pack with one margin", 1);
  assertClose(B.minX, A.minX, "left edges align", 1);
  assertClose(bodies[1].x - bodies[0].x, rel, "layout inside the box holds");
  assertClose(bodies[1].y - bodies[0].y, relY, "layout inside the box holds");
  assert(A.minY < B.minY, "layer order is top to bottom");
}

function testPackSlidesWhenBoxGrows() {
  const { bodies, projectOf } = farPair();
  const s = createPackState();
  const order = ["A", "B"];
  let now = 0;
  for (let t = 0; t < 90; t++) {
    now += 1000 / 60;
    stepProjectPack(s, bodies, projectOf, order, HW, HH, now);
  }
  const before = s.shifts.get("B")!.y;
  bodies[1].y += 300;
  let moved = 0;
  for (let t = 0; t < 90; t++) {
    now += 1000 / 60;
    const left = stepProjectPack(s, bodies, projectOf, order, HW, HH, now);
    if (t === 0) {
      const full = s.shifts.get("B")!.ty - before;
      moved = s.shifts.get("B")!.y - before;
      assert(full > 200, "the slot moves by the growth");
      assert(moved > 0 && moved < full * 0.1, `resize starts soft (spring), it does not jump (step ${moved} of ${full})`);
    }
    if (left < 0.5 && t > 2) break;
  }
  const A = visualBox(bodies, ["a1", "a2"], s.shifts.get("A")!);
  const B = visualBox(bodies, ["b1", "b2"], s.shifts.get("B")!);
  assertClose(B.minY - A.maxY, PACK_GAP, "gap holds after a resize", 1);
}

function testPackSlidesWhenProjectLeaves() {
  const { bodies, projectOf } = farPair();
  const s = createPackState();
  let now = 0;
  for (let t = 0; t < 90; t++) {
    now += 1000 / 60;
    stepProjectPack(s, bodies, projectOf, ["A", "B"], HW, HH, now);
  }
  const kept = bodies.filter((b) => projectOf.get(b.id) === "B");
  const yBefore = s.shifts.get("B")!.y;
  let now2 = now;
  for (let t = 0; t < 90; t++) {
    now2 += 1000 / 60;
    const left = stepProjectPack(s, kept, projectOf, ["B"], HW, HH, now2);
    if (t === 0) {
      const full = Math.abs(s.shifts.get("B")!.ty - yBefore);
      const stepped = Math.abs(s.shifts.get("B")!.y - yBefore);
      assert(full > 40, "the column closes up");
      assert(stepped > 0 && stepped < full * 0.1, "turning a project off eases the rest (soft start)");
    }
    if (left < 0.5 && t > 2) break;
  }
  const B = visualBox(kept, ["b1", "b2"], s.shifts.get("B")!);
  assertClose(B.minY, s.originY, "remaining box slides up to the column", 1);
  assert(!s.shifts.has("A"), "the hidden project drops out");
}

function testDragLeftDoesNotFling() {
  // View drag writes the held body as visual target − current pack shift.
  // Chasing that box makes the shift target depend on the shift, so siblings
  // slide right forever until the node is moved back.
  const bodies = [
    body("park", 0, 0),
    body("a2", 220, 30),
    body("b1", 40, 700),
    body("b2", 240, 760),
  ];
  const projectOf = new Map([
    ["park", "A"],
    ["a2", "A"],
    ["b1", "B"],
    ["b2", "B"],
  ]);
  const s = createPackState();
  const order = ["A", "B"];
  let now = 0;
  for (let t = 0; t < 90; t++) {
    now += 1000 / 60;
    const left = stepProjectPack(s, bodies, projectOf, order, HW, HH, now);
    if (left < 0.5 && t > 2) break;
  }
  const a2Before = bodies[1].x + s.shifts.get("A")!.x;
  const b1Before = bodies[2].x + s.shifts.get("B")!.x;
  const targetX = bodies[0].x + s.shifts.get("A")!.x - 480;
  const targetY = bodies[0].y + s.shifts.get("A")!.y;
  for (let t = 0; t < 180; t++) {
    now += 1000 / 60;
    const off = s.shifts.get("A")!;
    bodies[0].x = targetX - off.x;
    bodies[0].y = targetY - off.y;
    stepProjectPack(s, bodies, projectOf, order, HW, HH, now, PACK_GAP, "park");
  }
  const a2After = bodies[1].x + s.shifts.get("A")!.x;
  const b1After = bodies[2].x + s.shifts.get("B")!.x;
  assertClose(a2After, a2Before, "sibling stays while the node is dragged left", 1.5);
  assertClose(b1After, b1Before, "other project stays while the node is dragged left", 1.5);
  assert(Math.abs(s.shifts.get("A")!.x) < 1e5, "held shift stays finite");

  let settled = false;
  for (let t = 0; t < 120; t++) {
    now += 1000 / 60;
    const left = stepProjectPack(s, bodies, projectOf, order, HW, HH, now);
    if (left < 0.5 && t > 2) {
      settled = true;
      break;
    }
  }
  assert(settled, "column settles after the drag is released");
  assert(Number.isFinite(bodies[1].x + s.shifts.get("A")!.x), "sibling remains finite");
}

testFrameTarget();
testCommitPackSnapsColumn();
testPackClosesGap();
testPackSlidesWhenBoxGrows();
testPackSlidesWhenProjectLeaves();
testDragLeftDoesNotFling();
testUpdateFrameTargets();
testSeedDrift();
testEaseGrowsImmediately();
testEaseShrinksSmoothly();
testEaseContainsOutwardMember();
testSeparation();
testSeparationSteps();
testPinnedProjectHolds();
testGapKept();
testReseedKeepsLive();
console.log("graph-frames tests passed");
