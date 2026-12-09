/**
 * Process-hop camera fit. Run with `npm test` from ui/.
 */
import { NODE_H, NODE_W } from "./graph-render/graph-geometry";
import {
  drawnNodePos,
  processHopBounds,
  type FocusFitMeta,
  type FocusFitPt,
} from "./graph-focus-fit";
import {
  getGraphGroupFocus,
  setGraphGroupFocus,
} from "../components/views/graph-focus";

function fail(msg: string): never {
  throw new Error(msg);
}
function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}
function assertClose(a: number, b: number, msg: string, eps = 1e-9) {
  if (!(Math.abs(a - b) <= eps)) fail(`${msg}: ${a} vs ${b}`);
}

const HW = NODE_W / 2;
const HH = NODE_H / 2;
const PAD = 80;

const SHIFT_B = { x: 40, y: 900 };

const sim: FocusFitPt[] = [
  { id: "a1", x: 0, y: 0 },
  { id: "a2", x: 200, y: 20 },
  { id: "b1", x: 10, y: 10 },
  { id: "b2", x: 180, y: 40 },
  { id: "gB", x: 90, y: 25 },
];

const projectOf: Record<string, string> = {
  a1: "A",
  a2: "A",
  b1: "B",
  b2: "B",
  gB: "B",
};
const groupOf: Record<string, string> = {
  a1: "g_old",
  a2: "g_old",
  b1: "g_new",
  b2: "g_new",
  gB: "g_new",
};
const stepOf: Record<string, boolean> = {
  a1: true,
  a2: true,
  b1: true,
  b2: true,
  gB: false,
};

function drawnWithPack(): FocusFitPt[] {
  return sim.map((p) => {
    const shift = projectOf[p.id] === "B" ? SHIFT_B : { x: 0, y: 0 };
    const d = drawnNodePos(p, shift);
    return { id: p.id, x: d.x, y: d.y };
  });
}

function metaOf(id: string): FocusFitMeta | undefined {
  const projectId = projectOf[id];
  if (!projectId) return undefined;
  return {
    groupId: groupOf[id] ?? null,
    projectId,
    step: stepOf[id] ?? false,
  };
}

function testPackShiftAndOnlyThatProcess() {
  const drawn = drawnWithPack();
  setGraphGroupFocus("g_old");
  setGraphGroupFocus("g_new");
  assert(getGraphGroupFocus() === "g_new", "focused id updates to the new Process");
  assert(getGraphGroupFocus() !== "g_old", "previous Process is no longer focused");

  const fit = processHopBounds(drawn, metaOf, {
    memberGroupIds: new Set(["g_new"]),
    projectId: "B",
    hw: HW,
    hh: HH,
    pad: PAD,
  });
  assert(fit, "has a fit");
  assert(fit.source === "process", "uses the Process's Steps, not the System");

  const b1 = drawnNodePos({ x: 10, y: 10 }, SHIFT_B);
  const b2 = drawnNodePos({ x: 180, y: 40 }, SHIFT_B);
  assertClose(fit.box.minX, Math.min(b1.x, b2.x) - HW - PAD, "minX is packed B steps");
  assertClose(fit.box.maxX, Math.max(b1.x, b2.x) + HW + PAD, "maxX is packed B steps");
  assertClose(fit.box.minY, Math.min(b1.y, b2.y) - HH - PAD, "minY includes pack shift");
  assertClose(fit.box.maxY, Math.max(b1.y, b2.y) + HH + PAD, "maxY includes pack shift");

  const midY = (fit.box.minY + fit.box.maxY) / 2;
  const simMidY = (10 + 40) / 2;
  assert(Math.abs(midY - simMidY) > 500, "does not use unpacked sim positions");
}

function testIgnoresOtherProcess() {
  const drawn = drawnWithPack();
  const fit = processHopBounds(drawn, metaOf, {
    memberGroupIds: new Set(["g_new"]),
    projectId: "B",
    hw: HW,
    hh: HH,
    pad: PAD,
  });
  assert(fit && fit.source === "process", "process source");
  const a1 = drawn.find((p) => p.id === "a1")!;
  assert(a1.y < 50, "previous Process sits in unpacked space");
  assert(fit.box.minY > 700, "previous Process is outside the hopped box");
}

function testEmptyProcessFallsBackToSystem() {
  const drawn = drawnWithPack();
  const fit = processHopBounds(drawn, metaOf, {
    memberGroupIds: new Set(["g_empty"]),
    projectId: "B",
    hw: HW,
    hh: HH,
    pad: PAD,
  });
  assert(fit, "empty Process still has a camera target");
  assert(fit.source === "system", "falls back to the System box");
  const b1 = drawnNodePos({ x: 10, y: 10 }, SHIFT_B);
  const b2 = drawnNodePos({ x: 180, y: 40 }, SHIFT_B);
  const gB = drawnNodePos({ x: 90, y: 25 }, SHIFT_B);
  const xs = [b1.x, b2.x, gB.x];
  const ys = [b1.y, b2.y, gB.y];
  assertClose(fit.box.minX, Math.min(...xs) - HW - PAD, "system minX includes pack shift");
  assertClose(fit.box.maxX, Math.max(...xs) + HW + PAD, "system maxX includes pack shift");
  assertClose(fit.box.minY, Math.min(...ys) - HH - PAD, "system minY includes pack shift");
  assertClose(fit.box.maxY, Math.max(...ys) + HH + PAD, "system maxY includes pack shift");
}

function testHiddenStepsFallBackToVisibleSystem() {
  const drawn = drawnWithPack();
  const fit = processHopBounds(drawn, metaOf, {
    memberGroupIds: new Set(["g_new"]),
    projectId: "B",
    visibleIds: new Set(["a1", "a2", "gB"]),
    hw: HW,
    hh: HH,
    pad: PAD,
  });
  assert(fit && fit.source === "system", "hidden Steps → System, not empty origin");
  const gB = drawnNodePos({ x: 90, y: 25 }, SHIFT_B);
  assertClose(fit.box.minX, gB.x - HW - PAD, "system box is the visible System node");
  assertClose(fit.box.minY, gB.y - HH - PAD, "packed, not (400,300) origin");
}

const tests: [string, () => void][] = [
  [
    "pack shift + only the new Process's Steps; focus id updates",
    testPackShiftAndOnlyThatProcess,
  ],
  ["ignores the previous Process and unpacked sim coords", testIgnoresOtherProcess],
  ["empty Process falls back to packed System box", testEmptyProcessFallsBackToSystem],
  [
    "hidden Steps fall back to the visible System box",
    testHiddenStepsFallBackToVisibleSystem,
  ],
];

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(err);
  }
}
if (failed) throw new Error(`${failed} failed`);
console.log(`${tests.length} passed`);
