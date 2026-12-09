/**
 * All Nodes project frames as wraps, not cages.
 *
 * A frame is a view of its members: the live member bbox in world space plus
 * `FRAME_PAD` and a `FRAME_LABEL_H` strip on top. It grows to that target on the
 * same paint and eases only when shrinking, so members never poke out. Frames
 * never feed back into the physics. Projects are packed once at layout
 * (`commitProjectPack`); the sim must not nudge whole projects every tick.
 */
import { GRAPH_EASE_TAU, graphEaseDt, graphEaseK } from "./graph-ease";

export const FRAME_PAD = 48;
export const FRAME_LABEL_H = 24;
/** Empty space kept between two project frames by `separateProjects`. */
export const FRAME_GAP = 32;
/** Edge-to-edge margin when project frames pack in layer order. */
export const PACK_GAP = 48;
/** Share of the remaining overlap resolved per tick (eased, never a snap). */
export const FRAME_SEPARATE_RATE = 0.2;
/** Stop easing a frame once every edge is within this many world px. */
export const FRAME_SETTLE_EPS = 0.1;
/** Column line-up spring stiffness (rad/s); ~0.5s to settle, soft start. */
export const PACK_SPRING_OMEGA = 9;

export type FrameBox = { minX: number; minY: number; maxX: number; maxY: number };

type Pt = { x: number; y: number };

/**
 * Wrap target for `ids`: card-edge bbox plus pad, label strip on top.
 * Writes `out` and returns true; false (out untouched) when no member has a position.
 */
export function frameTarget(
  ids: readonly string[],
  pos: { get(id: string): Pt | undefined },
  hw: number,
  hh: number,
  out: FrameBox,
  pad = FRAME_PAD,
  labelH = FRAME_LABEL_H,
): boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < ids.length; i++) {
    const p = pos.get(ids[i]);
    if (!p) continue;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (minX === Infinity) return false;
  out.minX = minX - hw - pad;
  out.maxX = maxX + hw + pad;
  out.minY = minY - hh - pad - labelH;
  out.maxY = maxY + hh + pad;
  return true;
}

export type EasedFrame = {
  cur: FrameBox;
  target: FrameBox;
  /** False until the first target lands; the first frame starts at its target. */
  seen: boolean;
};

export function createEasedFrame(): EasedFrame {
  return {
    cur: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    target: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    seen: false,
  };
}

/**
 * Cover `f.target`: grow each edge immediately (members never poke out) and
 * ease shrinking edges by `1 - exp(-dt/tau)`. The first call snaps.
 * Returns true once settled.
 */
export function easeFrame(
  f: EasedFrame,
  dt: number,
  tau = GRAPH_EASE_TAU,
  eps = FRAME_SETTLE_EPS,
): boolean {
  const c = f.cur;
  const t = f.target;
  if (!f.seen) {
    f.seen = true;
    c.minX = t.minX;
    c.minY = t.minY;
    c.maxX = t.maxX;
    c.maxY = t.maxY;
    return true;
  }
  const k = graphEaseK(dt, tau);
  if (t.minX < c.minX) c.minX = t.minX;
  else c.minX += (t.minX - c.minX) * k;
  if (t.minY < c.minY) c.minY = t.minY;
  else c.minY += (t.minY - c.minY) * k;
  if (t.maxX > c.maxX) c.maxX = t.maxX;
  else c.maxX += (t.maxX - c.maxX) * k;
  if (t.maxY > c.maxY) c.maxY = t.maxY;
  else c.maxY += (t.maxY - c.maxY) * k;
  const settled =
    Math.abs(t.minX - c.minX) < eps &&
    Math.abs(t.minY - c.minY) < eps &&
    Math.abs(t.maxX - c.maxX) < eps &&
    Math.abs(t.maxY - c.maxY) < eps;
  if (settled) {
    c.minX = t.minX;
    c.minY = t.minY;
    c.maxX = t.maxX;
    c.maxY = t.maxY;
  }
  return settled;
}

type SepAcc = FrameBox & { n: number; locked: boolean; dx: number; dy: number };

/** Reused per-project accumulators so the per-tick pass does not allocate. */
export type SeparationScratch = { acc: Map<string, SepAcc>; list: SepAcc[] };

export function createSeparationScratch(): SeparationScratch {
  return { acc: new Map(), list: [] };
}

export type PackBox = FrameBox & { id: string };

export type PackShift = {
  x: number;
  y: number;
  tx: number;
  ty: number;
  seen: boolean;
  /** Spring velocity (world px/s) so a re-line-up starts soft instead of jumping. */
  vx?: number;
  vy?: number;
};

/** Reused across frames so packing does not allocate in the sim loop. */
export type PackState = {
  shifts: Map<string, PackShift>;
  originX: number;
  originY: number;
  lastMs: number;
  boxes: PackBox[];
  acc: Map<string, FrameBox & { n: number }>;
  live: Set<string>;
};

export function resetPackState(state: PackState): void {
  state.shifts.clear();
  state.lastMs = 0;
  state.boxes.length = 0;
  state.live.clear();
}

export function createPackState(): PackState {
  return {
    shifts: new Map(),
    originX: 0,
    originY: 0,
    lastMs: 0,
    boxes: [],
    acc: new Map(),
    live: new Set(),
  };
}

/**
 * Frame boxes for `order`, skipping projects with no positioned members.
 * Order is the stable layer order; unknown projects are omitted.
 */
export function boxesInOrder(
  points: Iterable<{ id: string; x: number; y: number }>,
  projectOf: { get(id: string): string | undefined },
  order: readonly string[],
  hw: number,
  hh: number,
  pad = FRAME_PAD,
  labelH = FRAME_LABEL_H,
): PackBox[] {
  const acc = new Map<string, FrameBox & { n: number }>();
  for (const p of points) {
    const pid = projectOf.get(p.id);
    if (!pid) continue;
    let a = acc.get(pid);
    if (!a) {
      a = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y, n: 0 };
      acc.set(pid, a);
    }
    a.n += 1;
    if (p.x < a.minX) a.minX = p.x;
    if (p.x > a.maxX) a.maxX = p.x;
    if (p.y < a.minY) a.minY = p.y;
    if (p.y > a.maxY) a.maxY = p.y;
  }
  const out: PackBox[] = [];
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    const a = acc.get(id);
    if (!a?.n) continue;
    out.push({
      id,
      minX: a.minX - hw - pad,
      maxX: a.maxX + hw + pad,
      minY: a.minY - hh - pad - labelH,
      maxY: a.maxY + hh + pad,
    });
  }
  return out;
}

/**
 * Shifts that stack `boxes` top-to-bottom, left edges on `originX`,
 * tops starting at `originY`, with `gap` between frame edges.
 */
export function columnPackTargets(
  boxes: readonly PackBox[],
  originX: number,
  originY: number,
  gap = PACK_GAP,
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  let y = originY;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    out.set(b.id, { x: originX - b.minX, y: y - b.minY });
    y += b.maxY - b.minY + gap;
  }
  return out;
}

function rebuildPackBoxes(
  state: PackState,
  points: Iterable<{ id: string; x: number; y: number }>,
  projectOf: { get(id: string): string | undefined },
  order: readonly string[],
  hw: number,
  hh: number,
): void {
  const { acc, boxes } = state;
  for (const a of acc.values()) {
    a.n = 0;
    a.minX = Infinity;
    a.minY = Infinity;
    a.maxX = -Infinity;
    a.maxY = -Infinity;
  }
  for (const p of points) {
    const pid = projectOf.get(p.id);
    if (!pid) continue;
    let a = acc.get(pid);
    if (!a) {
      a = {
        minX: Infinity,
        minY: Infinity,
        maxX: -Infinity,
        maxY: -Infinity,
        n: 0,
      };
      acc.set(pid, a);
    }
    a.n += 1;
    if (p.x < a.minX) a.minX = p.x;
    if (p.x > a.maxX) a.maxX = p.x;
    if (p.y < a.minY) a.minY = p.y;
    if (p.y > a.maxY) a.maxY = p.y;
  }
  boxes.length = 0;
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    const a = acc.get(id);
    if (!a?.n) continue;
    boxes.push({
      id,
      minX: a.minX - hw - FRAME_PAD,
      maxX: a.maxX + hw + FRAME_PAD,
      minY: a.minY - hh - FRAME_PAD - FRAME_LABEL_H,
      maxY: a.maxY + hh + FRAME_PAD,
    });
  }
}

/**
 * Snap each on-layer project onto a packed column. One translation per
 * project so nodes keep their layout inside the box. Call at layout time,
 * not from the sim loop.
 */
export function commitProjectPack(
  state: PackState,
  points: Iterable<{ id: string; x: number; y: number }>,
  projectOf: { get(id: string): string | undefined },
  order: readonly string[],
  hw: number,
  hh: number,
  gap = PACK_GAP,
): void {
  rebuildPackBoxes(state, points, projectOf, order, hw, hh);
  const { shifts, boxes } = state;
  if (!boxes.length) {
    shifts.clear();
    return;
  }
  let carry = false;
  for (let i = 0; i < boxes.length; i++) {
    if (shifts.get(boxes[i].id)?.seen) {
      carry = true;
      break;
    }
  }
  if (!carry) {
    state.originX = boxes[0].minX;
    state.originY = boxes[0].minY;
  }
  const live = state.live;
  live.clear();
  let cursorY = state.originY;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    live.add(b.id);
    const tx = state.originX - b.minX;
    const ty = cursorY - b.minY;
    cursorY += b.maxY - b.minY + gap;
    let s = shifts.get(b.id);
    if (!s) {
      s = { x: tx, y: ty, tx, ty, seen: true };
      shifts.set(b.id, s);
    } else {
      s.tx = tx;
      s.ty = ty;
      s.x = tx;
      s.y = ty;
      s.seen = true;
    }
  }
  for (const id of shifts.keys()) {
    if (!live.has(id)) shifts.delete(id);
  }
}

/**
 * Ease each on-layer project toward a packed column. The shift is one
 * translation for the whole project, so nodes keep their layout inside the box.
 * The first arrangement anchors the column; later resizes and toggles slide.
 * Returns the largest remaining shift (world px).
 */
export function stepProjectPack(
  state: PackState,
  points: Iterable<{ id: string; x: number; y: number }>,
  projectOf: { get(id: string): string | undefined },
  order: readonly string[],
  hw: number,
  hh: number,
  nowMs: number,
  gap = PACK_GAP,
  holdId?: string | null,
): number {
  // Drag writes the held body as cursor − shift. Rebuilding this box from
  // that body makes the target shift depend on the shift itself, so the
  // column runs away (every other node slides) until the node comes back.
  // Hold the shifts that are already on screen; release eases once.
  if (holdId) {
    const holdProject = projectOf.get(holdId);
    const held = holdProject ? state.shifts.get(holdProject) : undefined;
    if (held?.seen) {
      state.lastMs = nowMs;
      const left = Math.max(Math.abs(held.tx - held.x), Math.abs(held.ty - held.y));
      return left < FRAME_SETTLE_EPS ? 0 : left;
    }
  }
  const { shifts, boxes } = state;
  rebuildPackBoxes(state, points, projectOf, order, hw, hh);
  if (!boxes.length) return 0;

  let carry = false;
  for (let i = 0; i < boxes.length; i++) {
    if (shifts.get(boxes[i].id)?.seen) {
      carry = true;
      break;
    }
  }
  if (!carry) {
    state.originX = boxes[0].minX;
    state.originY = boxes[0].minY;
  }

  const dt = graphEaseDt(nowMs, state.lastMs);
  state.lastMs = nowMs;
  const w = PACK_SPRING_OMEGA;
  const live = state.live;
  live.clear();
  let cursorY = state.originY;
  let maxLeft = 0;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    live.add(b.id);
    const tx = state.originX - b.minX;
    const ty = cursorY - b.minY;
    cursorY += b.maxY - b.minY + gap;
    let s = shifts.get(b.id);
    if (!s) {
      s = { x: 0, y: 0, tx, ty, seen: false };
      shifts.set(b.id, s);
    }
    s.tx = tx;
    s.ty = ty;
    s.seen = true;
    // Critically damped spring: zero start velocity, no overshoot.
    let vx = s.vx ?? 0;
    let vy = s.vy ?? 0;
    vx += (w * w * (s.tx - s.x) - 2 * w * vx) * dt;
    vy += (w * w * (s.ty - s.y) - 2 * w * vy) * dt;
    s.x += vx * dt;
    s.y += vy * dt;
    s.vx = vx;
    s.vy = vy;
    const left = Math.max(Math.abs(s.tx - s.x), Math.abs(s.ty - s.y));
    if (left < FRAME_SETTLE_EPS && Math.hypot(vx, vy) < 1) {
      s.x = s.tx;
      s.y = s.ty;
      s.vx = 0;
      s.vy = 0;
    } else if (left > maxLeft) {
      maxLeft = left;
    }
  }
  for (const id of shifts.keys()) {
    if (!live.has(id)) shifts.delete(id);
  }
  return maxLeft;
}

type Body = { id: string; x: number; y: number };

/**
 * Push overlapping project frames apart by translating whole projects.
 * Each tick resolves `rate` of the overlap (plus `gap`) along the shallower axis,
 * split between the two projects; a project holding a pinned body does not move
 * and the other takes the full share. Bodies with no project are left alone.
 * Returns the largest shift applied (world px), so callers can keep the sim awake.
 */
export function separateProjects(
  bodies: ReadonlyMap<string, Body> | readonly Body[],
  projectOf: { get(id: string): string | undefined },
  pinned: { has(id: string): boolean },
  hw: number,
  hh: number,
  s: SeparationScratch,
  rate = FRAME_SEPARATE_RATE,
  gap = FRAME_GAP,
  pad = FRAME_PAD,
  labelH = FRAME_LABEL_H,
): number {
  const { acc, list } = s;
  for (const a of acc.values()) {
    a.n = 0;
    a.locked = false;
    a.dx = 0;
    a.dy = 0;
    a.minX = Infinity;
    a.minY = Infinity;
    a.maxX = -Infinity;
    a.maxY = -Infinity;
  }
  for (const b of bodies.values()) {
    const pid = projectOf.get(b.id);
    if (!pid) continue;
    let a = acc.get(pid);
    if (!a) {
      a = {
        minX: Infinity,
        minY: Infinity,
        maxX: -Infinity,
        maxY: -Infinity,
        n: 0,
        locked: false,
        dx: 0,
        dy: 0,
      };
      acc.set(pid, a);
    }
    a.n += 1;
    if (pinned.has(b.id)) a.locked = true;
    if (b.x < a.minX) a.minX = b.x;
    if (b.x > a.maxX) a.maxX = b.x;
    if (b.y < a.minY) a.minY = b.y;
    if (b.y > a.maxY) a.maxY = b.y;
  }
  list.length = 0;
  for (const a of acc.values()) {
    if (!a.n) continue;
    a.minX -= hw + pad;
    a.maxX += hw + pad;
    a.minY -= hh + pad + labelH;
    a.maxY += hh + pad;
    list.push(a);
  }
  if (list.length < 2) return 0;

  for (let i = 0; i < list.length; i++) {
    const A = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const B = list[j];
      const ox = Math.min(A.maxX, B.maxX) - Math.max(A.minX, B.minX) + gap;
      if (ox <= 0) continue;
      const oy = Math.min(A.maxY, B.maxY) - Math.max(A.minY, B.minY) + gap;
      if (oy <= 0) continue;
      if (A.locked && B.locked) continue;
      const shareA = A.locked ? 0 : B.locked ? 1 : 0.5;
      const shareB = 1 - shareA;
      if (ox <= oy) {
        const dir = A.minX + A.maxX <= B.minX + B.maxX ? -1 : 1;
        const m = ox * rate;
        A.dx += dir * m * shareA;
        B.dx -= dir * m * shareB;
      } else {
        const dir = A.minY + A.maxY <= B.minY + B.maxY ? -1 : 1;
        const m = oy * rate;
        A.dy += dir * m * shareA;
        B.dy -= dir * m * shareB;
      }
    }
  }

  let maxShift = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const m = Math.max(Math.abs(a.dx), Math.abs(a.dy));
    if (m > maxShift) maxShift = m;
  }
  if (maxShift === 0) return 0;
  for (const b of bodies.values()) {
    const pid = projectOf.get(b.id);
    if (!pid) continue;
    const a = acc.get(pid);
    if (!a || (a.dx === 0 && a.dy === 0)) continue;
    b.x += a.dx;
    b.y += a.dy;
  }
  return maxShift;
}

/**
 * Reseed: drop bodies whose ids left, add new ones at `placedOf`, and leave every
 * existing body exactly where the sim had it. Returns the ids that were added.
 */
export function syncBodies<B extends { id: string; x: number; y: number; vx: number; vy: number }>(
  bodies: Map<string, B>,
  ids: readonly string[],
  placedOf: (id: string) => Pt,
  make: (id: string, x: number, y: number) => B,
): string[] {
  const idSet = new Set(ids);
  for (const id of [...bodies.keys()]) {
    if (!idSet.has(id)) bodies.delete(id);
  }
  const added: string[] = [];
  for (const id of ids) {
    if (bodies.has(id)) continue;
    const p = placedOf(id);
    bodies.set(id, make(id, p.x, p.y));
    added.push(id);
  }
  return added;
}

/**
 * How far each project drifted from its seed layout: mean(live) − mean(seed)
 * over bodies present in both. A new node seeds at `seed + drift` so it lands
 * beside its project instead of where the fresh layout would put it.
 */
export function seedDriftByProject(
  bodies: ReadonlyMap<string, { x: number; y: number }>,
  seed: ReadonlyMap<string, { x: number; y: number }>,
  projectOf: { get(id: string): string | undefined },
): Map<string, { dx: number; dy: number }> {
  const acc = new Map<string, { dx: number; dy: number; n: number }>();
  for (const [id, b] of bodies) {
    const pid = projectOf.get(id);
    const s = seed.get(id);
    if (!pid || !s) continue;
    let a = acc.get(pid);
    if (!a) {
      a = { dx: 0, dy: 0, n: 0 };
      acc.set(pid, a);
    }
    a.dx += b.x - s.x;
    a.dy += b.y - s.y;
    a.n += 1;
  }
  const out = new Map<string, { dx: number; dy: number }>();
  for (const [pid, a] of acc) out.set(pid, { dx: a.dx / a.n, dy: a.dy / a.n });
  return out;
}

/**
 * Per-project wrap targets straight from bodies (one pass, no member lists).
 * Creates an `EasedFrame` the first time a project shows up; frames whose
 * project has no bodies this pass are deleted. Pass a reused `seen` set.
 */
export function updateFrameTargets(
  bodies: ReadonlyMap<string, { x: number; y: number }>,
  projectOf: { get(id: string): string | undefined },
  hw: number,
  hh: number,
  frames: Map<string, EasedFrame>,
  seen: Set<string>,
  pad = FRAME_PAD,
  labelH = FRAME_LABEL_H,
): void {
  seen.clear();
  for (const [id, b] of bodies) {
    const pid = projectOf.get(id);
    if (!pid) continue;
    let f = frames.get(pid);
    if (!f) {
      f = createEasedFrame();
      frames.set(pid, f);
    }
    const t = f.target;
    if (!seen.has(pid)) {
      seen.add(pid);
      t.minX = b.x;
      t.maxX = b.x;
      t.minY = b.y;
      t.maxY = b.y;
      continue;
    }
    if (b.x < t.minX) t.minX = b.x;
    if (b.x > t.maxX) t.maxX = b.x;
    if (b.y < t.minY) t.minY = b.y;
    if (b.y > t.maxY) t.maxY = b.y;
  }
  for (const [pid, f] of frames) {
    if (!seen.has(pid)) {
      frames.delete(pid);
      continue;
    }
    const t = f.target;
    t.minX -= hw + pad;
    t.maxX += hw + pad;
    t.minY -= hh + pad + labelH;
    t.maxY += hh + pad;
  }
}
