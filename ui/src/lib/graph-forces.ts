import {
  circleFromMembers,
  circlesOverlap,
  DEFAULT_GROUP_PULL,
  GROUP_BLOB_PAD,
  normalizeGroupPull,
  type GroupCircle,
} from "./graph-group-physics";

export type ForceEdgeKind = "dep" | "utilize" | "mayUtilize";

export type ForceEdge = {
  from: string;
  to: string;
  kind?: ForceEdgeKind;
};

export type ForceBody = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
};

export type ForceGrowDir = "right" | "left" | "down" | "up" | "free";

export type ForceParams = {
  push: number;
  pull: number;
  spacing: number;
  center: number;
  flow: number;
  /** Scales all resolved force outputs (1–10). */
  mult: number;
};

export const DEFAULT_FORCE_PARAMS: ForceParams = {
  push: 50,
  pull: 5,
  spacing: 15,
  center: 1,
  flow: 50,
  mult: 1,
};

export type JostleParams = {
  kick: number;
  dir: ForceGrowDir;
};

export const DEFAULT_JOSTLE_PARAMS: JostleParams = {
  kick: 78,
  dir: "free",
};

export const FORCE_MULT_MIN = 1;
export const FORCE_MULT_MAX = 10;

function clampSlider(n: unknown, fallback: number, max = 100) {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.max(0, Math.min(max, Math.round(v)));
}

function clampMult(n: unknown): number {
  const v =
    typeof n === "number" && Number.isFinite(n)
      ? n
      : DEFAULT_FORCE_PARAMS.mult;
  return Math.max(
    FORCE_MULT_MIN,
    Math.min(FORCE_MULT_MAX, Math.round(v)),
  );
}

export function normalizeForceParams(
  raw?: Partial<ForceParams> | null,
): ForceParams {
  return {
    push: clampSlider(raw?.push, DEFAULT_FORCE_PARAMS.push),
    pull: clampSlider(raw?.pull, DEFAULT_FORCE_PARAMS.pull),
    spacing: clampSlider(raw?.spacing, DEFAULT_FORCE_PARAMS.spacing),
    center: clampSlider(raw?.center, DEFAULT_FORCE_PARAMS.center),
    flow: clampSlider(raw?.flow, DEFAULT_FORCE_PARAMS.flow),
    mult: clampMult(raw?.mult),
  };
}

const GROW_DIRS = new Set<ForceGrowDir>(["right", "left", "down", "up", "free"]);

export function normalizeJostleParams(
  raw?: Partial<JostleParams> | null,
): JostleParams {
  return {
    kick: Math.max(
      0,
      Math.min(500, Math.round(raw?.kick ?? DEFAULT_JOSTLE_PARAMS.kick)),
    ),
    dir: raw?.dir && GROW_DIRS.has(raw.dir) ? raw.dir : DEFAULT_JOSTLE_PARAMS.dir,
  };
}

const MIN_D = 28;
const MAX_STEP = 14;
const DAMP = 0.8;
const COLLIDE_PUSH = 0.5;

export const FORCE_SLEEP_ENERGY = 0.22;
export const FORCE_SLEEP_FRAMES = 5;

function lerp(t: number, a: number, b: number) {
  return a + (Math.min(100, Math.max(0, t)) / 100) * (b - a);
}

let resolvedSrc: ForceParams | null = null;
let resolvedOut: ReturnType<typeof computeForceParams> | null = null;

function computeForceParams(p: ForceParams) {
  const m = clampMult(p.mult);
  const rest = lerp(p.spacing, 140, 340) * m;
  return {
    repulse: lerp(p.push, 1800, 28000) * m,
    link: lerp(p.pull, 0.008, 0.14) * m,
    rest,
    collide: rest * 0.9,
    gravity: lerp(p.center, 0, 0.045) * m,
    bias: lerp(p.flow, 0, 0.045) * m,
  };
}

export function resolveForceParams(p: ForceParams) {
  if (
    resolvedOut &&
    resolvedSrc &&
    resolvedSrc.push === p.push &&
    resolvedSrc.pull === p.pull &&
    resolvedSrc.spacing === p.spacing &&
    resolvedSrc.center === p.center &&
    resolvedSrc.flow === p.flow &&
    resolvedSrc.mult === p.mult
  ) {
    return resolvedOut;
  }
  resolvedSrc = p;
  resolvedOut = computeForceParams(p);
  return resolvedOut;
}

export function restLength(kind: ForceEdgeKind | undefined, base: number): number {
  if (kind === "utilize") return base + 18;
  if (kind === "mayUtilize") return base + 42;
  return base;
}

/** Reused buffers so each tick does not allocate. */
export type ForceScratch = {
  list: ForceBody[];
  index: Map<string, number>;
  fx: Float64Array;
  fy: Float64Array;
  degree: Uint16Array;
  pin: Uint8Array;
  maxDeg: number;
  idKey: string;
  edgeKey: string;
  cap: number;
};

export function createForceScratch(): ForceScratch {
  const cap = 32;
  return {
    list: [],
    index: new Map(),
    fx: new Float64Array(cap),
    fy: new Float64Array(cap),
    degree: new Uint16Array(cap),
    pin: new Uint8Array(cap),
    maxDeg: 1,
    idKey: "",
    edgeKey: "",
    cap,
  };
}

function growScratch(s: ForceScratch, n: number) {
  if (n <= s.cap) return;
  let cap = s.cap;
  while (cap < n) cap *= 2;
  s.fx = new Float64Array(cap);
  s.fy = new Float64Array(cap);
  s.degree = new Uint16Array(cap);
  s.pin = new Uint8Array(cap);
  s.cap = cap;
  s.idKey = "";
  s.edgeKey = "";
}

function syncScratch(
  s: ForceScratch,
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  edgeKey: string,
) {
  const n = bodies.size;
  growScratch(s, n);
  const list = s.list;
  let same = list.length === n;
  if (same) {
    let i = 0;
    for (const b of bodies.values()) {
      if (list[i++] !== b) {
        same = false;
        break;
      }
    }
  }
  if (!same) {
    list.length = 0;
    for (const b of bodies.values()) list.push(b);
    s.idKey = "";
    s.edgeKey = "";
  }
  if (s.idKey === "" || s.edgeKey !== edgeKey) {
    s.idKey = "1";
    s.edgeKey = edgeKey;
    const index = s.index;
    index.clear();
    const degree = s.degree;
    degree.fill(0);
    for (let i = 0; i < n; i++) index.set(list[i].id, i);
    for (const e of edges) {
      if (e.from === e.to) continue;
      const i = index.get(e.from);
      const j = index.get(e.to);
      if (i == null || j == null) continue;
      degree[i] += 1;
      degree[j] += 1;
    }
    let maxDeg = 1;
    for (let i = 0; i < n; i++) {
      if (degree[i] > maxDeg) maxDeg = degree[i];
    }
    s.maxDeg = maxDeg;
  }
  const pin = s.pin;
  const fx = s.fx;
  const fy = s.fy;
  for (let i = 0; i < n; i++) {
    pin[i] = pinned.has(list[i].id) ? 1 : 0;
    fx[i] = 0;
    fy[i] = 0;
  }
}

/** One integration step. Pinned ids keep position and lose velocity. Returns max speed. */
export function stepForces(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  cx: number,
  cy: number,
  params: ForceParams = DEFAULT_FORCE_PARAMS,
  grow: ForceGrowDir = "right",
  scratch?: ForceScratch | null,
  edgeKey = "",
): number {
  const { repulse, link, rest, collide, gravity, bias } = resolveForceParams(params);
  const s = scratch ?? createForceScratch();
  syncScratch(s, bodies, edges, pinned, edgeKey);
  const list = s.list;
  const n = list.length;
  if (n === 0) return 0;
  if (n === 1) {
    const b = list[0];
    if (!s.pin[0]) {
      b.vx += (cx - b.x) * gravity;
      b.vy += (cy - b.y) * gravity;
      b.vx *= DAMP;
      b.vy *= DAMP;
      b.x += b.vx;
      b.y += b.vy;
    } else {
      b.vx = 0;
      b.vy = 0;
    }
    return Math.hypot(b.vx, b.vy);
  }

  const fx = s.fx;
  const fy = s.fy;
  const index = s.index;
  const degree = s.degree;
  const pin = s.pin;
  const maxDeg = s.maxDeg;
  const cutoff2 = (rest * 2.6) * (rest * 2.6);

  for (let i = 0; i < n; i++) {
    const a = list[i];
    const pi = pin[i];
    for (let j = i + 1; j < n; j++) {
      if (pi && pin[j]) continue;
      const b = list[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 > cutoff2) continue;
      if (d2 < MIN_D * MIN_D) {
        dx = (Math.random() - 0.5) * MIN_D;
        dy = (Math.random() - 0.5) * MIN_D;
        d2 = dx * dx + dy * dy;
      }
      const d = Math.sqrt(d2);
      let f = repulse / d2;
      if (d < collide) f += ((collide - d) / d) * COLLIDE_PUSH;
      const ux = dx / d;
      const uy = dy / d;
      if (!pi) {
        fx[i] += ux * f;
        fy[i] += uy * f;
      }
      if (!pin[j]) {
        fx[j] -= ux * f;
        fy[j] -= uy * f;
      }
    }
  }

  for (const e of edges) {
    const i = index.get(e.from);
    const j = index.get(e.to);
    if (i == null || j == null || i === j) continue;
    if (pin[i] && pin[j]) continue;
    const a = list[i];
    const b = list[j];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.max(Math.hypot(dx, dy), MIN_D);
    const hi = Math.max(degree[i], degree[j]) / maxDeg;
    const edgeRest = restLength(e.kind, rest) * (1 + 0.3 * hi);
    const pull = ((d - edgeRest) * link) / d;
    const spring = Math.max(-4, Math.min(4, pull));
    if (!pin[i]) {
      fx[i] += dx * spring;
      fy[i] += dy * spring;
    }
    if (!pin[j]) {
      fx[j] -= dx * spring;
      fy[j] -= dy * spring;
    }
    if (e.kind !== "mayUtilize" && grow !== "free" && bias > 0) {
      const span = edgeRest * 0.85;
      const cap = 2.8;
      const apply = (axis: "x" | "y", target: number) => {
        const want = Math.max(-cap, Math.min(cap, (target - b[axis]) * bias));
        if (axis === "x") {
          if (!pin[j]) fx[j] += want;
          if (!pin[i]) fx[i] -= want;
        } else {
          if (!pin[j]) fy[j] += want;
          if (!pin[i]) fy[i] -= want;
        }
      };
      if (grow === "right") apply("x", a.x + span);
      else if (grow === "left") apply("x", a.x - span);
      else if (grow === "down") apply("y", a.y + span);
      else if (grow === "up") apply("y", a.y - span);
    }
  }

  let maxV = 0;
  for (let i = 0; i < n; i++) {
    const b = list[i];
    if (pin[i]) {
      b.vx = 0;
      b.vy = 0;
      continue;
    }
    const hub = Math.pow(degree[i] / maxDeg, 1.2);
    fx[i] += (cx - b.x) * gravity * (1 - 0.9 * hub);
    fy[i] += (cy - b.y) * gravity * (1 - 0.9 * hub);
    if (hub > 0.22) {
      let rdx = b.x - cx;
      let rdy = b.y - cy;
      let r = Math.hypot(rdx, rdy);
      if (r < 10) {
        if (grow === "left") {
          rdx = 1;
          rdy = 0;
        } else if (grow === "down") {
          rdx = 0;
          rdy = -1;
        } else if (grow === "up") {
          rdx = 0;
          rdy = 1;
        } else {
          rdx = -1;
          rdy = 0;
        }
        r = 1;
      }
      const targetR = rest * (1.05 + 1.7 * hub);
      if (r < targetR) {
        const out = ((targetR - r) / targetR) * (1.4 + 3.4 * hub);
        fx[i] += (rdx / r) * out;
        fy[i] += (rdy / r) * out;
      }
    }
    b.vx = (b.vx + fx[i]) * (DAMP - 0.06 * hub);
    b.vy = (b.vy + fy[i]) * (DAMP - 0.06 * hub);
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_STEP) {
      b.vx = (b.vx / sp) * MAX_STEP;
      b.vy = (b.vy / sp) * MAX_STEP;
    }
    b.x += b.vx;
    b.y += b.vy;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) {
      b.x = cx;
      b.y = cy;
      b.vx = 0;
      b.vy = 0;
    }
    maxV = Math.max(maxV, Math.hypot(b.vx, b.vy) || 0);
  }
  return maxV;
}

export function snapshotBodies(
  bodies: Map<string, ForceBody>,
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  for (const b of bodies.values()) out.set(b.id, { x: b.x, y: b.y });
  return out;
}

export function runQuietTicks(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  cx: number,
  cy: number,
  ticks: number,
  params: ForceParams = DEFAULT_FORCE_PARAMS,
  grow: ForceGrowDir = "right",
  scratch?: ForceScratch | null,
  edgeKey = "",
): number {
  let energy = 0;
  for (let i = 0; i < ticks; i++) {
    energy = stepForces(bodies, edges, pinned, cx, cy, params, grow, scratch, edgeKey);
    if (energy < FORCE_SLEEP_ENERGY) break;
  }
  return energy;
}

/** Axis-aligned pad the all-nodes graph draws around one project. */
export type ForcePad = {
  projectId: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

/**
 * Walk each project pad as its own soup (own bodies, own edges, gravity at
 * the pad midpoint). Pads with no nodes are skipped. Bodies whose project is
 * missing from `regions` run as one leftover soup at (fallbackCx, fallbackCy).
 * Empty `regions` → one visit of the whole map (ego / single-layer graph).
 */
export function eachForcePad(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  regions: readonly ForcePad[] | null | undefined,
  projectOf: Map<string, string> | null | undefined,
  fallbackCx: number,
  fallbackCy: number,
  visit: (
    padBodies: Map<string, ForceBody>,
    padEdges: ForceEdge[],
    cx: number,
    cy: number,
    padKey: string,
  ) => void,
): void {
  if (!regions?.length || !projectOf) {
    visit(bodies, edges, fallbackCx, fallbackCy, "");
    return;
  }
  const assigned = new Set<string>();
  for (const r of regions) {
    const subset = new Map<string, ForceBody>();
    for (const [id, b] of bodies) {
      if (projectOf.get(id) === r.projectId) {
        subset.set(id, b);
        assigned.add(id);
      }
    }
    if (!subset.size) continue;
    const padEdges: ForceEdge[] = [];
    for (const e of edges) {
      if (subset.has(e.from) && subset.has(e.to)) padEdges.push(e);
    }
    visit(
      subset,
      padEdges,
      (r.minX + r.maxX) / 2,
      (r.minY + r.maxY) / 2,
      r.projectId,
    );
  }
  if (assigned.size >= bodies.size) return;
  const leftover = new Map<string, ForceBody>();
  for (const [id, b] of bodies) {
    if (!assigned.has(id)) leftover.set(id, b);
  }
  const padEdges: ForceEdge[] = [];
  for (const e of edges) {
    if (leftover.has(e.from) && leftover.has(e.to)) padEdges.push(e);
  }
  visit(leftover, padEdges, fallbackCx, fallbackCy, "leftover");
}

function padEdgeKey(edgeKey: string, padKey: string) {
  return padKey ? `${edgeKey}#${padKey}` : edgeKey;
}

const CIRCLE_PUSH = 0.018;
const FAMILY_PULL_MAX = 0.038;

function familyPullK(pull: number, mult: number) {
  return (normalizeGroupPull(pull) / 100) * FAMILY_PULL_MAX * Math.max(1, mult);
}

type FamilyBucket = {
  key: string;
  indices: number[];
  members: { x: number; y: number }[];
  circle: GroupCircle;
};

function collectFamilies(
  list: ForceBody[],
  projectOf: Map<string, string> | null | undefined,
  hw: number,
  hh: number,
  pad: number,
): FamilyBucket[] {
  const buckets = new Map<string, FamilyBucket>();
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const key = projectOf?.get(b.id) ?? "";
    let fam = buckets.get(key);
    if (!fam) {
      fam = { key, indices: [], members: [], circle: { x: 0, y: 0, r: pad } };
      buckets.set(key, fam);
    }
    fam.indices.push(i);
    fam.members.push(b);
  }
  const out: FamilyBucket[] = [];
  for (const fam of buckets.values()) {
    fam.circle = circleFromMembers(fam.members, hw, hh, pad);
    out.push(fam);
  }
  return out;
}

/**
 * All-nodes group physics: intra-family soup as usual, cross-family repulsion
 * only when live family circles overlap, plus a soft circle push and a light
 * pull toward each family's centroid. No pad clamp — caller must skip that.
 */
export function stepGroupPhysics(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  cx: number,
  cy: number,
  params: ForceParams = DEFAULT_FORCE_PARAMS,
  grow: ForceGrowDir = "right",
  scratch?: ForceScratch | null,
  edgeKey = "",
  projectOf?: Map<string, string> | null,
  groupPull = DEFAULT_GROUP_PULL,
  hw = 76,
  hh = 24,
  pad = GROUP_BLOB_PAD,
): number {
  const { repulse, link, rest, collide, gravity, bias } = resolveForceParams(params);
  const s = scratch ?? createForceScratch();
  syncScratch(s, bodies, edges, pinned, edgeKey);
  const list = s.list;
  const n = list.length;
  if (n === 0) return 0;

  const families = collectFamilies(list, projectOf, hw, hh, pad);
  const famOf = new Int16Array(n);
  famOf.fill(-1);
  for (let f = 0; f < families.length; f++) {
    const idxs = families[f].indices;
    for (let k = 0; k < idxs.length; k++) famOf[idxs[k]] = f;
  }
  const overlap: boolean[][] = Array.from({ length: families.length }, () =>
    new Array(families.length).fill(false),
  );
  for (let a = 0; a < families.length; a++) {
    overlap[a][a] = true;
    for (let b = a + 1; b < families.length; b++) {
      const hit = circlesOverlap(families[a].circle, families[b].circle);
      overlap[a][b] = hit;
      overlap[b][a] = hit;
    }
  }

  const pullK = familyPullK(groupPull, params.mult);
  const fx = s.fx;
  const fy = s.fy;
  const index = s.index;
  const degree = s.degree;
  const pin = s.pin;
  const maxDeg = s.maxDeg;
  const cutoff2 = (rest * 2.6) * (rest * 2.6);

  if (n === 1) {
    const b = list[0];
    if (!pin[0]) {
      const fam = families[famOf[0]];
      const gx = fam?.circle.x ?? cx;
      const gy = fam?.circle.y ?? cy;
      b.vx += (gx - b.x) * (gravity + pullK);
      b.vy += (gy - b.y) * (gravity + pullK);
      b.vx *= DAMP;
      b.vy *= DAMP;
      b.x += b.vx;
      b.y += b.vy;
    } else {
      b.vx = 0;
      b.vy = 0;
    }
    return Math.hypot(b.vx, b.vy);
  }

  for (let i = 0; i < n; i++) {
    const a = list[i];
    const pi = pin[i];
    const fi = famOf[i];
    for (let j = i + 1; j < n; j++) {
      if (pi && pin[j]) continue;
      const fj = famOf[j];
      if (fi !== fj && (fi < 0 || fj < 0 || !overlap[fi][fj])) continue;
      const b = list[j];
      let dx = a.x - b.x;
      let dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 > cutoff2) continue;
      if (d2 < MIN_D * MIN_D) {
        dx = (Math.random() - 0.5) * MIN_D;
        dy = (Math.random() - 0.5) * MIN_D;
        d2 = dx * dx + dy * dy;
      }
      const d = Math.sqrt(d2);
      let f = repulse / d2;
      if (d < collide) f += ((collide - d) / d) * COLLIDE_PUSH;
      const ux = dx / d;
      const uy = dy / d;
      if (!pi) {
        fx[i] += ux * f;
        fy[i] += uy * f;
      }
      if (!pin[j]) {
        fx[j] -= ux * f;
        fy[j] -= uy * f;
      }
    }
  }

  for (let a = 0; a < families.length; a++) {
    for (let b = a + 1; b < families.length; b++) {
      if (!overlap[a][b]) continue;
      const ca = families[a].circle;
      const cb = families[b].circle;
      let dx = ca.x - cb.x;
      let dy = ca.y - cb.y;
      let d = Math.hypot(dx, dy);
      if (d < MIN_D) {
        dx = MIN_D;
        dy = 0;
        d = MIN_D;
      }
      const gap = ca.r + cb.r - d;
      if (gap <= 0) continue;
      const f = gap * CIRCLE_PUSH;
      const ux = dx / d;
      const uy = dy / d;
      const ia = families[a].indices;
      const ib = families[b].indices;
      for (let k = 0; k < ia.length; k++) {
        const i = ia[k];
        if (pin[i]) continue;
        fx[i] += ux * f;
        fy[i] += uy * f;
      }
      for (let k = 0; k < ib.length; k++) {
        const j = ib[k];
        if (pin[j]) continue;
        fx[j] -= ux * f;
        fy[j] -= uy * f;
      }
    }
  }

  for (const e of edges) {
    const i = index.get(e.from);
    const j = index.get(e.to);
    if (i == null || j == null || i === j) continue;
    if (pin[i] && pin[j]) continue;
    const a = list[i];
    const b = list[j];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.max(Math.hypot(dx, dy), MIN_D);
    const hi = Math.max(degree[i], degree[j]) / maxDeg;
    const edgeRest = restLength(e.kind, rest) * (1 + 0.3 * hi);
    const pull = ((d - edgeRest) * link) / d;
    const spring = Math.max(-4, Math.min(4, pull));
    if (!pin[i]) {
      fx[i] += dx * spring;
      fy[i] += dy * spring;
    }
    if (!pin[j]) {
      fx[j] -= dx * spring;
      fy[j] -= dy * spring;
    }
    if (e.kind !== "mayUtilize" && grow !== "free" && bias > 0) {
      const span = edgeRest * 0.85;
      const cap = 2.8;
      const apply = (axis: "x" | "y", target: number) => {
        const want = Math.max(-cap, Math.min(cap, (target - b[axis]) * bias));
        if (axis === "x") {
          if (!pin[j]) fx[j] += want;
          if (!pin[i]) fx[i] -= want;
        } else {
          if (!pin[j]) fy[j] += want;
          if (!pin[i]) fy[i] -= want;
        }
      };
      if (grow === "right") apply("x", a.x + span);
      else if (grow === "left") apply("x", a.x - span);
      else if (grow === "down") apply("y", a.y + span);
      else if (grow === "up") apply("y", a.y - span);
    }
  }

  let maxV = 0;
  for (let i = 0; i < n; i++) {
    const b = list[i];
    if (pin[i]) {
      b.vx = 0;
      b.vy = 0;
      continue;
    }
    const fam = families[famOf[i]];
    const gx = fam?.circle.x ?? cx;
    const gy = fam?.circle.y ?? cy;
    const hub = Math.pow(degree[i] / maxDeg, 1.2);
    fx[i] += (gx - b.x) * (gravity * (1 - 0.9 * hub) + pullK);
    fy[i] += (gy - b.y) * (gravity * (1 - 0.9 * hub) + pullK);
    if (hub > 0.22) {
      let rdx = b.x - gx;
      let rdy = b.y - gy;
      let r = Math.hypot(rdx, rdy);
      if (r < 10) {
        if (grow === "left") {
          rdx = 1;
          rdy = 0;
        } else if (grow === "down") {
          rdx = 0;
          rdy = -1;
        } else if (grow === "up") {
          rdx = 0;
          rdy = 1;
        } else {
          rdx = -1;
          rdy = 0;
        }
        r = 1;
      }
      const targetR = rest * (1.05 + 1.7 * hub);
      if (r < targetR) {
        const out = ((targetR - r) / targetR) * (1.4 + 3.4 * hub);
        fx[i] += (rdx / r) * out;
        fy[i] += (rdy / r) * out;
      }
    }
    b.vx = (b.vx + fx[i]) * (DAMP - 0.06 * hub);
    b.vy = (b.vy + fy[i]) * (DAMP - 0.06 * hub);
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_STEP) {
      b.vx = (b.vx / sp) * MAX_STEP;
      b.vy = (b.vy / sp) * MAX_STEP;
    }
    b.x += b.vx;
    b.y += b.vy;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) {
      b.x = gx;
      b.y = gy;
      b.vx = 0;
      b.vy = 0;
    }
    maxV = Math.max(maxV, Math.hypot(b.vx, b.vy) || 0);
  }
  return maxV;
}

export function runQuietTicksGrouped(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  cx: number,
  cy: number,
  ticks: number,
  params: ForceParams = DEFAULT_FORCE_PARAMS,
  grow: ForceGrowDir = "right",
  scratch?: ForceScratch | null,
  edgeKey = "",
  projectOf?: Map<string, string> | null,
  groupPull = DEFAULT_GROUP_PULL,
  hw = 76,
  hh = 24,
  pad = GROUP_BLOB_PAD,
): number {
  let energy = 0;
  for (let i = 0; i < ticks; i++) {
    energy = stepGroupPhysics(
      bodies,
      edges,
      pinned,
      cx,
      cy,
      params,
      grow,
      scratch,
      edgeKey,
      projectOf,
      groupPull,
      hw,
      hh,
      pad,
    );
    if (energy < FORCE_SLEEP_ENERGY) break;
  }
  return energy;
}

/** Same `stepForces`, once per pad when boxes exist. */
export function stepForcesByPads(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  cx: number,
  cy: number,
  params: ForceParams = DEFAULT_FORCE_PARAMS,
  grow: ForceGrowDir = "right",
  scratch?: ForceScratch | null,
  edgeKey = "",
  regions?: readonly ForcePad[] | null,
  projectOf?: Map<string, string> | null,
): number {
  let energy = 0;
  eachForcePad(
    bodies,
    edges,
    regions,
    projectOf,
    cx,
    cy,
    (padBodies, padEdges, pcx, pcy, padKey) => {
      energy = Math.max(
        energy,
        stepForces(
          padBodies,
          padEdges,
          pinned,
          pcx,
          pcy,
          params,
          grow,
          scratch,
          padEdgeKey(edgeKey, padKey),
        ),
      );
    },
  );
  return energy;
}

export function runQuietTicksByPads(
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  pinned: Set<string>,
  cx: number,
  cy: number,
  ticks: number,
  params: ForceParams = DEFAULT_FORCE_PARAMS,
  grow: ForceGrowDir = "right",
  scratch?: ForceScratch | null,
  edgeKey = "",
  regions?: readonly ForcePad[] | null,
  projectOf?: Map<string, string> | null,
): number {
  let energy = 0;
  eachForcePad(
    bodies,
    edges,
    regions,
    projectOf,
    cx,
    cy,
    (padBodies, padEdges, pcx, pcy, padKey) => {
      energy = Math.max(
        energy,
        runQuietTicks(
          padBodies,
          padEdges,
          pinned,
          pcx,
          pcy,
          ticks,
          params,
          grow,
          scratch,
          padEdgeKey(edgeKey, padKey),
        ),
      );
    },
  );
  return energy;
}

export function jostleBodiesByPads(
  bodies: Map<string, ForceBody>,
  pinned: Set<string>,
  kick = 72,
  dir: ForceGrowDir = "free",
  edges: ForceEdge[] = [],
  regions?: readonly ForcePad[] | null,
  projectOf?: Map<string, string> | null,
): number {
  let n = 0;
  eachForcePad(
    bodies,
    edges,
    regions,
    projectOf,
    0,
    0,
    (padBodies, padEdges) => {
      n += jostleBodies(padBodies, pinned, kick, dir, padEdges);
    },
  );
  return n;
}

/** Rotate a down-growing layout (increasing y = downstream) into another grow dir. */
export function reorientLayout(
  pos: Map<string, { x: number; y: number }>,
  from: ForceGrowDir,
  to: ForceGrowDir,
  cx: number,
  cy: number,
): Map<string, { x: number; y: number }> {
  if (from === to || to === "free" || from === "free") return pos;
  const toDown = (x: number, y: number): { x: number; y: number } => {
    if (from === "down") return { x, y };
    if (from === "up") return { x, y: 2 * cy - y };
    if (from === "right") return { x: cx - (y - cy), y: cy + (x - cx) };
    return { x: cx + (y - cy), y: cy - (x - cx) };
  };
  const fromDown = (x: number, y: number): { x: number; y: number } => {
    if (to === "down") return { x, y };
    if (to === "up") return { x, y: 2 * cy - y };
    if (to === "right") return { x: cx + (y - cy), y: cy - (x - cx) };
    return { x: cx - (y - cy), y: cy + (x - cx) };
  };
  const out = new Map<string, { x: number; y: number }>();
  for (const [id, p] of pos) {
    const d = toDown(p.x, p.y);
    out.set(id, fromDown(d.x, d.y));
  }
  return out;
}

export function forcesAreDefault(p: ForceParams): boolean {
  return (
    p.push === DEFAULT_FORCE_PARAMS.push &&
    p.pull === DEFAULT_FORCE_PARAMS.pull &&
    p.spacing === DEFAULT_FORCE_PARAMS.spacing &&
    p.center === DEFAULT_FORCE_PARAMS.center &&
    p.flow === DEFAULT_FORCE_PARAMS.flow &&
    p.mult === DEFAULT_FORCE_PARAMS.mult
  );
}

/** How many hubs to kick: one per ~10 nodes, capped so huge graphs stay sane. */
export function jostleHubCount(nodeCount: number): number {
  if (nodeCount <= 0) return 0;
  return Math.min(8, Math.max(1, Math.ceil(nodeCount / 10)));
}

/** Kick the highest-degree free nodes so a tangle can uncross. `kick` is 0–500. */
export function jostleBodies(
  bodies: Map<string, ForceBody>,
  pinned: Set<string>,
  kick = 72,
  dir: ForceGrowDir = "free",
  edges: ForceEdge[] = [],
): number {
  const free = [...bodies.values()].filter((b) => !pinned.has(b.id));
  if (free.length === 0) return 0;

  const degree = new Map<string, number>();
  for (const b of free) degree.set(b.id, 0);
  for (const e of edges) {
    if (e.from === e.to) continue;
    if (degree.has(e.from)) degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    if (degree.has(e.to)) degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }

  const ranked = [...free].sort(
    (a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0),
  );
  const topDeg = degree.get(ranked[0]?.id ?? "") ?? 0;
  if (topDeg <= 0) return 0;

  const slots = Math.min(ranked.length, jostleHubCount(bodies.size));
  const picked = ranked
    .filter((b) => (degree.get(b.id) ?? 0) >= 1)
    .slice(0, slots);
  if (picked.length === 0) return 0;

  const t = Math.min(500, Math.max(0, kick)) / 100;
  const impulse = 80 + t * 420;
  const vel = 16 + t * 44;
  const base =
    dir === "right"
      ? 0
      : dir === "down"
        ? Math.PI / 2
        : dir === "left"
          ? Math.PI
          : dir === "up"
            ? -Math.PI / 2
            : null;
  const maxD = topDeg || 1;
  for (const b of picked) {
    const a =
      base == null
        ? Math.random() * Math.PI * 2
        : base + (Math.random() - 0.5) * 0.85;
    const weight = 0.7 + 0.5 * ((degree.get(b.id) ?? 0) / maxD);
    const mag = impulse * weight * (0.8 + Math.random() * 0.35);
    b.x += Math.cos(a) * mag;
    b.y += Math.sin(a) * mag;
    b.vx += Math.cos(a) * vel * weight;
    b.vy += Math.sin(a) * vel * weight;
  }
  return picked.length;
}
