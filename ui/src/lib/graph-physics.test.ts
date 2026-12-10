/**
 * Graph physics unit tests. Run with `npm test` from ui/.
 * No node:test types — keep this file in the app tsconfig.
 */
import {
  circleFromMembers,
  nodeCorners,
  type Pt,
} from "./graph-group-physics";
import {
  DEFAULT_FORCE_PARAMS,
  PRIORITY_PULL_CUTOFF,
  PRIORITY_PULL_DECAY,
  buildPriorityPull,
  createForceScratch,
  padCacheVersion,
  stepForcesByPads,
  wakeForceScratch,
  type ForceBody,
  type ForceEdge,
  type ForcePad,
} from "./graph-forces";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
}

function cornerCircle(
  members: readonly Pt[],
  hw: number,
  hh: number,
  pad: number,
): { x: number; y: number; r: number } {
  if (!members.length) return { x: 0, y: 0, r: Math.max(0, pad) };
  let cx = 0;
  let cy = 0;
  for (const m of members) {
    cx += m.x;
    cy += m.y;
  }
  cx /= members.length;
  cy /= members.length;
  let r = 0;
  for (const m of members) {
    for (const c of nodeCorners(m.x, m.y, hw, hh)) {
      const d = Math.hypot(c.x - cx, c.y - cy);
      if (d > r) r = d;
    }
  }
  return { x: cx, y: cy, r: r + Math.max(0, pad) };
}

function testCircleRadiusMatchesFourCorners() {
  const cases: { members: Pt[]; hw: number; hh: number; pad: number }[] = [
    { members: [], hw: 76, hh: 24, pad: 48 },
    { members: [{ x: 0, y: 0 }], hw: 76, hh: 24, pad: 48 },
    { members: [{ x: 10, y: -4 }], hw: 76, hh: 24, pad: 0 },
    {
      members: [
        { x: 100, y: 50 },
        { x: 180, y: 90 },
        { x: 40, y: -20 },
      ],
      hw: 76,
      hh: 24,
      pad: 48,
    },
    {
      members: [
        { x: -12.5, y: 3.25 },
        { x: 0, y: 0 },
      ],
      hw: 1,
      hh: 2,
      pad: 5,
    },
  ];
  for (const c of cases) {
    const got = circleFromMembers(c.members, c.hw, c.hh, c.pad);
    const want = cornerCircle(c.members, c.hw, c.hh, c.pad);
    assertClose(got.x, want.x, "circle x");
    assertClose(got.y, want.y, "circle y");
    assertClose(got.r, want.r, "circle r");
  }
}

function body(
  id: string,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): ForceBody {
  return { id, x, y, vx, vy };
}

function cloneBodies(src: Map<string, ForceBody>): Map<string, ForceBody> {
  const out = new Map<string, ForceBody>();
  for (const b of src.values()) {
    out.set(b.id, { id: b.id, x: b.x, y: b.y, vx: b.vx, vy: b.vy });
  }
  return out;
}

function posKey(bodies: Map<string, ForceBody>): string {
  return [...bodies.values()]
    .map((b) => `${b.id}:${b.x.toFixed(8)},${b.y.toFixed(8)}`)
    .sort()
    .join("|");
}

function seedScene(): {
  bodies: Map<string, ForceBody>;
  edges: ForceEdge[];
  regions: ForcePad[];
  projectOf: Map<string, string>;
} {
  const bodies = new Map<string, ForceBody>([
    ["a", body("a", 0, 0)],
    ["b", body("b", 60, 20)],
    ["c", body("c", 30, 80)],
    ["d", body("d", 400, 0)],
    ["e", body("e", 460, 40)],
    ["f", body("f", 420, 90)],
  ]);
  const edges: ForceEdge[] = [
    { from: "a", to: "b", kind: "dep" },
    { from: "b", to: "c", kind: "utilize" },
    { from: "d", to: "e", kind: "dep" },
    { from: "e", to: "f", kind: "mayUtilize" },
  ];
  const regions: ForcePad[] = [
    { projectId: "p1", minX: -200, minY: -200, maxX: 200, maxY: 200 },
    { projectId: "p2", minX: 200, minY: -200, maxX: 600, maxY: 200 },
  ];
  const projectOf = new Map<string, string>([
    ["a", "p1"],
    ["b", "p1"],
    ["c", "p1"],
    ["d", "p2"],
    ["e", "p2"],
    ["f", "p2"],
  ]);
  return { bodies, edges, regions, projectOf };
}

function testPadCacheMatchesUncached() {
  const seed = seedScene();
  const cached = cloneBodies(seed.bodies);
  const uncached = cloneBodies(seed.bodies);
  const scratch = createForceScratch();
  const pinned = new Set<string>();
  // First tick: both rebuilds capture the same seed bbox. Later ticks diverge
  // because a live scratch freezes that well and a fresh scratch recaptures.
  stepForcesByPads(
    cached,
    seed.edges,
    pinned,
    400,
    300,
    DEFAULT_FORCE_PARAMS,
    "right",
    scratch,
    "e1",
    seed.regions,
    seed.projectOf,
  );
  stepForcesByPads(
    uncached,
    seed.edges,
    pinned,
    400,
    300,
    DEFAULT_FORCE_PARAMS,
    "right",
    null,
    "e1",
    seed.regions,
    seed.projectOf,
  );
  const got = posKey(cached);
  const want = posKey(uncached);
  assert(got === want, `cached vs uncached after 1 step\n${got}\n${want}`);
}

function testPadCacheRebuildsOnMembershipChange() {
  const seed = seedScene();
  const bodies = cloneBodies(seed.bodies);
  const scratch = createForceScratch();
  const pinned = new Set<string>();
  const projectOf = new Map(seed.projectOf);

  stepForcesByPads(
    bodies,
    seed.edges,
    pinned,
    400,
    300,
    DEFAULT_FORCE_PARAMS,
    "right",
    scratch,
    "e1",
    seed.regions,
    projectOf,
  );
  const v1 = padCacheVersion(scratch);
  assert(v1 > 0, "first step should build the pad cache");

  stepForcesByPads(
    bodies,
    seed.edges,
    pinned,
    400,
    300,
    DEFAULT_FORCE_PARAMS,
    "right",
    scratch,
    "e1",
    seed.regions,
    projectOf,
  );
  assert(
    padCacheVersion(scratch) === v1,
    "same membership and edges must not rebuild",
  );

  projectOf.set("c", "p2");
  stepForcesByPads(
    bodies,
    seed.edges,
    pinned,
    400,
    300,
    DEFAULT_FORCE_PARAMS,
    "right",
    scratch,
    "e1",
    seed.regions,
    projectOf,
  );
  const v2 = padCacheVersion(scratch);
  assert(v2 > v1, "moving a node to another project must rebuild");

  stepForcesByPads(
    bodies,
    seed.edges,
    pinned,
    400,
    300,
    DEFAULT_FORCE_PARAMS,
    "right",
    scratch,
    "e2",
    seed.regions,
    projectOf,
  );
  assert(padCacheVersion(scratch) > v2, "edge key change must rebuild");
}

function comOf(bodies: Map<string, ForceBody>, ids: string[]) {
  let x = 0;
  let y = 0;
  for (const id of ids) {
    const b = bodies.get(id);
    assert(b, `missing body ${id}`);
    x += b.x;
    y += b.y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

function globalAabb(bodies: Map<string, ForceBody>): ForcePad {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bodies.values()) {
    if (b.x < minX) minX = b.x;
    if (b.x > maxX) maxX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.y > maxY) maxY = b.y;
  }
  return { projectId: "", minX, minY, maxX, maxY };
}

/**
 * Two pads, high centering, no springs. Regions are a shared/global AABB
 * (the failure mode: per-tick region midpoint = one well for every project)
 * and fallback is another shared origin. Each pad must still settle at its
 * own initial body-bbox center.
 */
function testTwoPadsConvergeToOwnBBoxCentersNotShared() {
  const bodies = new Map<string, ForceBody>([
    ["a", body("a", -40, 30)],
    ["b", body("b", 40, -30)],
    ["c", body("c", 960, 30)],
    ["d", body("d", 1040, -30)],
  ]);
  const p1 = ["a", "b"];
  const p2 = ["c", "d"];
  const want1 = comOf(bodies, p1);
  const want2 = comOf(bodies, p2);
  const projectOf = new Map<string, string>([
    ["a", "p1"],
    ["b", "p1"],
    ["c", "p2"],
    ["d", "p2"],
  ]);
  const params = {
    ...DEFAULT_FORCE_PARAMS,
    center: 100,
    push: 0,
    pull: 0,
    flow: 0,
    spacing: 15,
  };
  const scratch = createForceScratch();
  const pinned = new Set<string>();
  const fallbackCx = 400;
  const fallbackCy = 300;
  for (let i = 0; i < 250; i++) {
    const g = globalAabb(bodies);
    const regions: ForcePad[] = [
      { ...g, projectId: "p1" },
      { ...g, projectId: "p2" },
    ];
    stepForcesByPads(
      bodies,
      [],
      pinned,
      fallbackCx,
      fallbackCy,
      DEFAULT_FORCE_PARAMS,
      "right",
      scratch,
      "e-center",
      regions,
      projectOf,
    );
  }
  const got1 = comOf(bodies, p1);
  const got2 = comOf(bodies, p2);
  const sharedX = (want1.x + want2.x) / 2;
  assert(
    Math.hypot(got1.x - want1.x, got1.y - want1.y) < 25,
    `p1 should stay at its bbox center ${want1.x},${want1.y} not ${got1.x},${got1.y}`,
  );
  assert(
    Math.hypot(got2.x - want2.x, got2.y - want2.y) < 25,
    `p2 should stay at its bbox center ${want2.x},${want2.y} not ${got2.x},${got2.y}`,
  );
  assert(
    Math.abs(got1.x - got2.x) > 500,
    `pads must not collapse together (p1.x=${got1.x} p2.x=${got2.x})`,
  );
  assert(
    Math.abs(got1.x - sharedX) > 200 && Math.abs(got2.x - sharedX) > 200,
    `must not share the midpoint ${sharedX}: p1=${got1.x} p2=${got2.x}`,
  );
  assert(
    Math.abs(got1.x - fallbackCx) > 200 && Math.abs(got2.x - fallbackCx) > 200,
    `must not use fallback ${fallbackCx}: p1=${got1.x} p2=${got2.x}`,
  );
}

/**
 * Quiet ticks / a previous settle mark pads asleep. The next live tick must
 * not skip them after wakeForceScratch — otherwise the graph sits still until
 * a drag or Reset kicks the sim.
 */
function testAsleepPadsSkipUntilWoken() {
  const mk = () => {
    const bodies = new Map<string, ForceBody>([
      ["a", body("a", 0, 0)],
      ["b", body("b", 8, 0)],
    ]);
    const scratch = createForceScratch();
    const pinned = new Set<string>();
    stepForcesByPads(
      bodies,
      [],
      pinned,
      0,
      0,
      DEFAULT_FORCE_PARAMS,
      "right",
      scratch,
      "wake",
    );
    return { bodies, scratch, pinned };
  };

  const asleep = mk();
  const seed = posKey(asleep.bodies);
  for (const sl of asleep.scratch.padCache.slices) sl.awake = false;
  asleep.bodies.get("a")!.x = 0;
  asleep.bodies.get("a")!.y = 0;
  asleep.bodies.get("a")!.vx = 0;
  asleep.bodies.get("a")!.vy = 0;
  asleep.bodies.get("b")!.x = 8;
  asleep.bodies.get("b")!.y = 0;
  asleep.bodies.get("b")!.vx = 0;
  asleep.bodies.get("b")!.vy = 0;
  const frozen = posKey(asleep.bodies);
  stepForcesByPads(
    asleep.bodies,
    [],
    asleep.pinned,
    0,
    0,
    DEFAULT_FORCE_PARAMS,
    "right",
    asleep.scratch,
    "wake",
  );
  assert(
    posKey(asleep.bodies) === frozen,
    "asleep pads must not move until woken",
  );

  const woken = mk();
  for (const sl of woken.scratch.padCache.slices) sl.awake = false;
  woken.bodies.get("a")!.x = 0;
  woken.bodies.get("a")!.y = 0;
  woken.bodies.get("a")!.vx = 0;
  woken.bodies.get("a")!.vy = 0;
  woken.bodies.get("b")!.x = 8;
  woken.bodies.get("b")!.y = 0;
  woken.bodies.get("b")!.vx = 0;
  woken.bodies.get("b")!.vy = 0;
  wakeForceScratch(woken.scratch);
  stepForcesByPads(
    woken.bodies,
    [],
    woken.pinned,
    0,
    0,
    DEFAULT_FORCE_PARAMS,
    "right",
    woken.scratch,
    "wake",
  );
  assert(
    posKey(woken.bodies) !== posKey(asleep.bodies) ||
      posKey(woken.bodies) !== frozen,
    "waking asleep pads applies forces again",
  );
  assert(
    posKey(woken.bodies) !== frozen,
    "overlapping nodes must move after wake",
  );
  assert(seed.length > 0, "first tick built a pad cache");
}

function testPriorityPullDecayMaxAndCutoff() {
  const chain: ForceEdge[] = [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "c", to: "d" },
    { from: "d", to: "e" },
    { from: "e", to: "f" },
    { from: "f", to: "g" },
  ];
  const p = buildPriorityPull(new Map([["a", 1]]), chain);
  assertClose(p.get("a")!, 1, "seed stays 1");
  assertClose(p.get("b")!, PRIORITY_PULL_DECAY, "1 hop");
  assertClose(p.get("c")!, PRIORITY_PULL_DECAY ** 2, "2 hops");
  assertClose(p.get("d")!, PRIORITY_PULL_DECAY ** 3, "3 hops");
  const hop4 = PRIORITY_PULL_DECAY ** 4;
  assert(hop4 >= PRIORITY_PULL_CUTOFF, "4 hops still at/above cutoff");
  assertClose(p.get("e")!, hop4, "4 hops kept");
  const hop5 = PRIORITY_PULL_DECAY ** 5;
  assert(hop5 < PRIORITY_PULL_CUTOFF, "5 hops below cutoff");
  assert((p.get("f") ?? 0) === 0, "fades to 0 past cutoff");
  assert((p.get("g") ?? 0) === 0, "further hops stay 0");

  const twoPaths = buildPriorityPull(
    new Map([
      ["hi", 1],
      ["lo", 0.2],
    ]),
    [
      { from: "hi", to: "mid" },
      { from: "lo", to: "mid" },
    ],
  );
  assertClose(
    twoPaths.get("mid")!,
    PRIORITY_PULL_DECAY,
    "max over paths takes the stronger source",
  );
  assert(twoPaths.get("mid")! > 0.2 * PRIORITY_PULL_DECAY, "weaker path is ignored");
}

const tests: [string, () => void][] = [
  ["priority pull decays per hop, max over paths, fades to 0", testPriorityPullDecayMaxAndCutoff],
  ["asleep pads skip until wakeForceScratch", testAsleepPadsSkipUntilWoken],
  ["alloc-free circle radius equals 4-corner result", testCircleRadiusMatchesFourCorners],
  ["per-pad cache matches uncached positions", testPadCacheMatchesUncached],
  ["pad cache rebuilds when membership or edges change", testPadCacheRebuildsOnMembershipChange],
  [
    "two pads converge to their own bbox centers, not a shared one",
    testTwoPadsConvergeToOwnBBoxCentersNotShared,
  ],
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
