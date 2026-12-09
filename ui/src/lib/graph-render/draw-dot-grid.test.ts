/**
 * Warped graph-paper dots. Run with `npm test` from ui/.
 */
import {
  GRAPH_GRID_BASE,
  GRAPH_GRID_MAX_DISP,
  GRAPH_GRID_MAX_WELLS,
  GRAPH_GRID_MIN,
  graphGridLodAlpha,
  graphGridWorldPitch,
  pickGridWells,
  warpGridPoint,
  type GridWell,
} from "./draw-dot-grid";
import type { ForceBody } from "../graph-forces";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
}

function testPitchLod() {
  assertClose(graphGridWorldPitch(1), GRAPH_GRID_BASE, "zoom 1 = 24 world");
  assertClose(graphGridWorldPitch(2), GRAPH_GRID_BASE, "zoom in keeps 24 world");
  assert(
    graphGridWorldPitch(GRAPH_GRID_MIN / GRAPH_GRID_BASE / 2) >= GRAPH_GRID_BASE * 2,
    "zoom-out doubles world pitch so screen pitch stays ≥ 12",
  );
  assertClose(graphGridLodAlpha(1), 1, "zoom 1 is fully the fine lattice");
  assert(graphGridLodAlpha(0.4) < 1, "near the LOD threshold the coarse layer blends in");
}

function testStrongerWellPullsMore() {
  const pitch = GRAPH_GRID_BASE;
  const at = { x: 0, y: 0 };
  const weak: GridWell[] = [{ x: 40, y: 0, mass: 0.15 }];
  const strong: GridWell[] = [{ x: 40, y: 0, mass: 1 }];
  const a = warpGridPoint(at.x, at.y, weak, pitch);
  const b = warpGridPoint(at.x, at.y, strong, pitch);
  assert(b.x - at.x > a.x - at.x + 0.5, "higher mass pulls farther toward the well");
  assert(Math.abs(b.y) < 1e-9 && Math.abs(a.y) < 1e-9, "on-axis well stays on axis");
}

function testNeighborsDoNotCross() {
  const pitch = GRAPH_GRID_BASE;
  const well: GridWell[] = [{ x: pitch / 2, y: 0, mass: 1 }];
  const left = warpGridPoint(0, 0, well, pitch);
  const right = warpGridPoint(pitch, 0, well, pitch);
  const gap = right.x - left.x;
  assert(gap > pitch * 0.15, `neighbors stay apart (gap ${gap})`);
  const mid = warpGridPoint(0, 0, well, pitch);
  const disp = Math.hypot(mid.x, mid.y);
  assert(
    disp <= GRAPH_GRID_MAX_DISP + 1e-6,
    `displacement capped near ${GRAPH_GRID_MAX_DISP}, got ${disp}`,
  );
}

function testPickCapsWells() {
  const positions = new Map<string, ForceBody>();
  const mass = new Map<string, number>();
  for (let i = 0; i < 40; i++) {
    const id = `t${i}`;
    positions.set(id, { id, x: i * 10, y: 0, vx: 0, vy: 0 });
    mass.set(id, (i + 1) / 40);
  }
  const wells = pickGridWells(positions, mass, GRAPH_GRID_MAX_WELLS);
  assert(wells.length === GRAPH_GRID_MAX_WELLS, "caps at max wells");
  for (let i = 1; i < wells.length; i++) {
    assert(wells[i - 1]!.mass >= wells[i]!.mass, "strongest wells first");
  }
  const low = pickGridWells(
    new Map([["leaf", { id: "leaf", x: 0, y: 0, vx: 0, vy: 0 }]]),
    new Map([["leaf", 0.01]]),
  );
  assert(low.length === 0, "near-zero mass is skipped");
}

const tests: [string, () => void][] = [
  ["grid pitch LOD matches the CSS paper", testPitchLod],
  ["higher-priority well pulls farther", testStrongerWellPullsMore],
  ["warped neighbors never cross", testNeighborsDoNotCross],
  ["only the strongest wells are kept", testPickCapsWells],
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
