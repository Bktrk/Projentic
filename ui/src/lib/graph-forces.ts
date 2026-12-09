import {
  circleFromMembers,
  circlesOverlap,
  DEFAULT_GROUP_PULL,
  GROUP_BLOB_PAD,
  normalizeGroupPull,
  type GroupCircle,
} from "./graph-group-physics";
import {
  applyAllNodeRepulsion,
  applyFamilyNodeRepulsion,
} from "./graph-quadtree";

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
/** Sim ticks per frame while a node is pinned by drag. */
export const FORCE_DRAG_TICKS = 1;
const REPULSE_CUTOFF_CAP = 1200;

export function repulsionCutoff2(rest: number): number {
  const cutoff = Math.min(rest * 2.6, REPULSE_CUTOFF_CAP);
  return cutoff * cutoff;
}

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

/** Decay of priority pull per hop. */
export const PRIORITY_PULL_DECAY = 0.5;
/** Stop propagating once the next hop would fall below this. */
export const PRIORITY_PULL_CUTOFF = 0.05;
/** Rest-length shrink: `rest * (1 - REST * w)`. */
export const PRIORITY_PULL_REST = 0.35;
/** Stiffness gain: `link * (1 + STIFF * w)`. */
export const PRIORITY_PULL_STIFF = 0.45;

/**
 * Per-node pull field: seed is normalized priority 0–1, then max over
 * undirected paths with `DECAY` per hop, stopping below `CUTOFF`.
 */
export function buildPriorityPull(
  seed: ReadonlyMap<string, number>,
  edges: readonly { from: string; to: string }[],
  decay = PRIORITY_PULL_DECAY,
  cutoff = PRIORITY_PULL_CUTOFF,
): Map<string, number> {
  const pull = new Map<string, number>();
  for (const [id, raw] of seed) {
    const v = raw > 1 ? 1 : raw < 0 ? 0 : raw;
    if (v > 0) pull.set(id, v);
  }
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    if (!a || !b || a === b) return;
    let list = adj.get(a);
    if (!list) {
      list = [];
      adj.set(a, list);
    }
    list.push(b);
  };
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    add(e.from, e.to);
    add(e.to, e.from);
  }
  const q: string[] = [];
  for (const id of pull.keys()) q.push(id);
  let qi = 0;
  while (qi < q.length) {
    const id = q[qi++];
    const v = pull.get(id) ?? 0;
    const next = v * decay;
    if (next < cutoff) continue;
    const nbs = adj.get(id);
    if (!nbs) continue;
    for (let i = 0; i < nbs.length; i++) {
      const nb = nbs[i];
      const cur = pull.get(nb) ?? 0;
      if (next > cur) {
        pull.set(nb, next);
        q.push(nb);
      }
    }
  }
  return pull;
}

type PadSlice = {
  key: string;
  bodies: Map<string, ForceBody>;
  edges: ForceEdge[];
  cx: number;
  cy: number;
  energy: number;
  awake: boolean;
};

type PadCache = {
  version: number;
  bodyCount: number;
  edgeKey: string;
  regionKeys: string[];
  projOf: Map<string, string>;
  bodyRef: Map<string, ForceBody>;
  slices: PadSlice[];
};

type FamilyBucket = {
  key: string;
  indices: number[];
  members: { x: number; y: number }[];
  circle: GroupCircle;
  /** Frozen gravity well; not the live centroid. */
  gx: number;
  gy: number;
};

/** Reused buffers so each tick does not allocate. */
export type ForceScratch = {
  list: ForceBody[];
  index: Map<string, number>;
  fx: Float64Array;
  fy: Float64Array;
  degree: Uint16Array;
  pin: Uint8Array;
  /** Per-index priority pull (0–1). Copied from the memoized map when it changes. */
  prio: Float64Array;
  /** Identity of the last `nodePull` map copied into `prio`. */
  pullSrc: ReadonlyMap<string, number> | null;
  maxDeg: number;
  idKey: string;
  edgeKey: string;
  cap: number;
  /** Per-project (and leftover) scratch, keyed by pad id. */
  nested: Map<string, ForceScratch>;
  padCache: PadCache;
  families: FamilyBucket[];
  famKeys: string[];
  famOf: Int16Array;
  overlap: boolean[][];
  familyN: number;
};

function emptyPadCache(): PadCache {
  return {
    version: 0,
    bodyCount: -1,
    edgeKey: "\x00",
    regionKeys: [],
    projOf: new Map(),
    bodyRef: new Map(),
    slices: [],
  };
}

export function createForceScratch(): ForceScratch {
  const cap = 32;
  return {
    list: [],
    index: new Map(),
    fx: new Float64Array(cap),
    fy: new Float64Array(cap),
    degree: new Uint16Array(cap),
    pin: new Uint8Array(cap),
    prio: new Float64Array(cap),
    pullSrc: null,
    maxDeg: 1,
    idKey: "",
    edgeKey: "",
    cap,
    nested: new Map(),
    padCache: emptyPadCache(),
    families: [],
    famKeys: [],
    famOf: new Int16Array(16),
    overlap: [],
    familyN: -1,
  };
}

export function padCacheVersion(s: ForceScratch): number {
  return s.padCache.version;
}

/** Mark every pad awake so the next tick does not skip them. */
export function wakeForceScratch(s: ForceScratch): void {
  for (const sl of s.padCache.slices) {
    sl.awake = true;
    sl.energy = Infinity;
  }
}

function padScratch(parent: ForceScratch, key: string): ForceScratch {
  let child = parent.nested.get(key);
  if (!child) {
    child = createForceScratch();
    parent.nested.set(key, child);
  }
  return child;
}

function growScratch(s: ForceScratch, n: number) {
  if (n <= s.cap) return;
  let cap = s.cap;
  while (cap < n) cap *= 2;
  s.fx = new Float64Array(cap);
  s.fy = new Float64Array(cap);
  s.degree = new Uint16Array(cap);
  s.pin = new Uint8Array(cap);
  s.prio = new Float64Array(cap);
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
  nodePull?: ReadonlyMap<string, number> | null,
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
  let rebuilt = false;
  if (s.idKey === "" || s.edgeKey !== edgeKey) {
    rebuilt = true;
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
  const src = nodePull ?? null;
  if (rebuilt || s.pullSrc !== src) {
    s.pullSrc = src;
    const prio = s.prio;
    if (!src || src.size === 0) {
      prio.fill(0, 0, n);
    } else {
      for (let i = 0; i < n; i++) prio[i] = src.get(list[i].id) ?? 0;
    }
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

/** Edge springs: priority pull shrinks rest and raises stiffness; hub spacing stays for low-w. */
function applyEdgeSprings(
  edges: ForceEdge[],
  index: Map<string, number>,
  list: ForceBody[],
  pin: Uint8Array,
  degree: Uint16Array,
  maxDeg: number,
  prio: Float64Array,
  rest: number,
  link: number,
  grow: ForceGrowDir,
  bias: number,
  fx: Float64Array,
  fy: Float64Array,
): void {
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
    let w = prio[i];
    if (prio[j] > w) w = prio[j];
    if (w < 0) w = 0;
    else if (w > 1) w = 1;
    const edgeRest =
      restLength(e.kind, rest) *
      (1 + 0.3 * hi * (1 - w)) *
      (1 - PRIORITY_PULL_REST * w);
    const stiff = link * (1 + PRIORITY_PULL_STIFF * w);
    const pull = ((d - edgeRest) * stiff) / d;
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
  nodePull?: ReadonlyMap<string, number> | null,
): number {
  const { repulse, link, rest, collide, gravity, bias } = resolveForceParams(params);
  const s = scratch ?? createForceScratch();
  syncScratch(s, bodies, edges, pinned, edgeKey, nodePull);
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
  const cutoff2 = repulsionCutoff2(rest);

  applyAllNodeRepulsion(
    list,
    fx,
    fy,
    pin,
    n,
    repulse,
    collide,
    cutoff2,
    MIN_D,
    COLLIDE_PUSH,
  );

  applyEdgeSprings(
    edges,
    index,
    list,
    pin,
    degree,
    maxDeg,
    s.prio,
    rest,
    link,
    grow,
    bias,
    fx,
    fy,
  );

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
  nodePull?: ReadonlyMap<string, number> | null,
): number {
  let energy = 0;
  for (let i = 0; i < ticks; i++) {
    energy = stepForces(
      bodies,
      edges,
      pinned,
      cx,
      cy,
      params,
      grow,
      scratch,
      edgeKey,
      nodePull,
    );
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
 * Center of an axis-aligned bbox over node positions.
 * Uniform card size means card-AABB and center-AABB share this point.
 * Empty → fallback (single-project origin).
 */
export function bodiesBBoxCenter(
  bodies: Iterable<{ x: number; y: number }>,
  fallbackCx: number,
  fallbackCy: number,
): { cx: number; cy: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let n = 0;
  for (const b of bodies) {
    n += 1;
    if (b.x < minX) minX = b.x;
    if (b.x > maxX) maxX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.y > maxY) maxY = b.y;
  }
  if (!n) return { cx: fallbackCx, cy: fallbackCy };
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function regionKeyList(
  regions: readonly ForcePad[] | null | undefined,
): string[] {
  if (!regions?.length) return [];
  const keys: string[] = [];
  for (let i = 0; i < regions.length; i++) keys.push(regions[i].projectId);
  return keys;
}

function sameRegionKeys(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function padsNeedRebuild(
  cache: PadCache,
  bodies: Map<string, ForceBody>,
  projectOf: Map<string, string> | null | undefined,
  edgeKey: string,
  regionKeys: string[],
  split: boolean,
): boolean {
  if (cache.bodyCount !== bodies.size) return true;
  if (cache.edgeKey !== edgeKey) return true;
  if (!sameRegionKeys(cache.regionKeys, regionKeys)) return true;
  if (!split) {
    if (cache.slices.length !== 1 || cache.slices[0].bodies !== bodies) return true;
    for (const [id, b] of bodies) {
      if (cache.bodyRef.get(id) !== b) return true;
    }
    return false;
  }
  for (const [id, b] of bodies) {
    if (cache.bodyRef.get(id) !== b) return true;
    if ((cache.projOf.get(id) ?? "") !== (projectOf?.get(id) ?? "")) return true;
  }
  return false;
}

/**
 * Refresh only leftover / unsplit wells to the shared origin.
 * Project-pad cx/cy stay frozen from rebuild (that pad's body bbox) so
 * gravity does not chase a live AABB — including a shared global one.
 */
function updatePadCenters(
  cache: PadCache,
  regions: readonly ForcePad[] | null | undefined,
  fallbackCx: number,
  fallbackCy: number,
) {
  if (!regions?.length) {
    for (let i = 0; i < cache.slices.length; i++) {
      cache.slices[i].cx = fallbackCx;
      cache.slices[i].cy = fallbackCy;
    }
    return;
  }
  for (let i = 0; i < cache.slices.length; i++) {
    const sl = cache.slices[i];
    if (sl.key === "" || sl.key === "leftover") {
      sl.cx = fallbackCx;
      sl.cy = fallbackCy;
    }
  }
}

function rebuildPadCache(
  cache: PadCache,
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  regions: readonly ForcePad[] | null | undefined,
  projectOf: Map<string, string> | null | undefined,
  fallbackCx: number,
  fallbackCy: number,
  edgeKey: string,
  regionKeys: string[],
  split: boolean,
) {
  cache.version += 1;
  cache.bodyCount = bodies.size;
  cache.edgeKey = edgeKey;
  cache.regionKeys = regionKeys;
  cache.projOf.clear();
  cache.bodyRef.clear();
  for (const [id, b] of bodies) {
    cache.bodyRef.set(id, b);
    cache.projOf.set(id, projectOf?.get(id) ?? "");
  }

  if (!split) {
    cache.slices = [
      {
        key: "",
        bodies,
        edges,
        cx: fallbackCx,
        cy: fallbackCy,
        energy: Infinity,
        awake: true,
      },
    ];
    return;
  }

  const regionIds = new Set<string>();
  for (let i = 0; i < regions!.length; i++) regionIds.add(regions![i].projectId);

  const buckets = new Map<string, Map<string, ForceBody>>();
  const leftover = new Map<string, ForceBody>();
  for (const [id, b] of bodies) {
    const pid = cache.projOf.get(id) ?? "";
    if (pid && regionIds.has(pid)) {
      let m = buckets.get(pid);
      if (!m) {
        m = new Map();
        buckets.set(pid, m);
      }
      m.set(id, b);
    } else {
      leftover.set(id, b);
    }
  }

  const edgeBuckets = new Map<string, ForceEdge[]>();
  const leftoverEdges: ForceEdge[] = [];
  for (const e of edges) {
    const pf = cache.projOf.get(e.from) ?? "";
    const pt = cache.projOf.get(e.to) ?? "";
    if (pf && pf === pt) {
      const bucket = buckets.get(pf);
      if (bucket?.has(e.from) && bucket.has(e.to)) {
        let list = edgeBuckets.get(pf);
        if (!list) {
          list = [];
          edgeBuckets.set(pf, list);
        }
        list.push(e);
        continue;
      }
    }
    if (leftover.has(e.from) && leftover.has(e.to)) leftoverEdges.push(e);
  }

  const slices: PadSlice[] = [];
  for (let i = 0; i < regions!.length; i++) {
    const r = regions![i];
    const subset = buckets.get(r.projectId);
    if (!subset?.size) continue;
    const mid = bodiesBBoxCenter(subset.values(), fallbackCx, fallbackCy);
    slices.push({
      key: r.projectId,
      bodies: subset,
      edges: edgeBuckets.get(r.projectId) ?? [],
      cx: mid.cx,
      cy: mid.cy,
      energy: Infinity,
      awake: true,
    });
  }
  if (leftover.size) {
    slices.push({
      key: "leftover",
      bodies: leftover,
      edges: leftoverEdges,
      cx: fallbackCx,
      cy: fallbackCy,
      energy: Infinity,
      awake: true,
    });
  }
  cache.slices = slices;
}

function syncPadCache(
  s: ForceScratch,
  bodies: Map<string, ForceBody>,
  edges: ForceEdge[],
  regions: readonly ForcePad[] | null | undefined,
  projectOf: Map<string, string> | null | undefined,
  fallbackCx: number,
  fallbackCy: number,
  edgeKey: string,
): PadCache {
  const split = !!(regions?.length && projectOf);
  const regionKeys = regionKeyList(regions);
  const cache = s.padCache;
  if (padsNeedRebuild(cache, bodies, projectOf, edgeKey, regionKeys, split)) {
    rebuildPadCache(
      cache,
      bodies,
      edges,
      regions,
      projectOf,
      fallbackCx,
      fallbackCy,
      edgeKey,
      regionKeys,
      split,
    );
  } else {
    updatePadCenters(cache, regions, fallbackCx, fallbackCy);
  }
  return cache;
}

/**
 * Walk each project pad as its own soup (own bodies, own edges, gravity at
 * that pad's frozen body-bbox center). Pads with no nodes are skipped. Bodies
 * whose project is missing from `regions` run as one leftover soup at
 * (fallbackCx, fallbackCy). Empty `regions` → one visit of the whole map
 * (ego / single-layer graph) at the fallback origin.
 * Body/edge maps are cached on `scratch` and rebuilt only when membership
 * or edges change (one partition pass over the bodies, not one per region).
 * Gravity wells are captured at that rebuild so they do not drift with the
 * bodies they pull, and they ignore a shared/global region AABB.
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
  scratch?: ForceScratch | null,
  edgeKey = "",
): void {
  const s = scratch ?? createForceScratch();
  const cache = syncPadCache(
    s,
    bodies,
    edges,
    regions,
    projectOf,
    fallbackCx,
    fallbackCy,
    edgeKey,
  );
  for (let i = 0; i < cache.slices.length; i++) {
    const sl = cache.slices[i];
    visit(sl.bodies, sl.edges, sl.cx, sl.cy, sl.key);
  }
}

const CIRCLE_PUSH = 0.018;
const FAMILY_PULL_MAX = 0.038;

function familyPullK(pull: number, mult: number) {
  return (normalizeGroupPull(pull) / 100) * FAMILY_PULL_MAX * Math.max(1, mult);
}

function familiesChanged(
  s: ForceScratch,
  list: ForceBody[],
  projectOf: Map<string, string> | null | undefined,
): boolean {
  if (s.familyN !== list.length) return true;
  for (let i = 0; i < list.length; i++) {
    if ((s.famKeys[i] ?? "") !== (projectOf?.get(list[i].id) ?? "")) return true;
  }
  return false;
}

function rebuildFamilies(
  s: ForceScratch,
  list: ForceBody[],
  projectOf: Map<string, string> | null | undefined,
  pad: number,
) {
  const n = list.length;
  s.familyN = n;
  s.famKeys.length = n;
  const buckets = new Map<string, FamilyBucket>();
  for (let i = 0; i < n; i++) {
    const b = list[i];
    const key = projectOf?.get(b.id) ?? "";
    s.famKeys[i] = key;
    let fam = buckets.get(key);
    if (!fam) {
      fam = {
        key,
        indices: [],
        members: [],
        circle: { x: 0, y: 0, r: pad },
        gx: 0,
        gy: 0,
      };
      buckets.set(key, fam);
    }
    fam.indices.push(i);
    fam.members.push(b);
  }
  s.families.length = 0;
  for (const fam of buckets.values()) {
    const mid = bodiesBBoxCenter(fam.members, 0, 0);
    fam.gx = mid.cx;
    fam.gy = mid.cy;
    s.families.push(fam);
  }
  if (s.famOf.length < n) {
    let cap = s.famOf.length || 16;
    while (cap < n) cap *= 2;
    s.famOf = new Int16Array(cap);
  }
  s.famOf.fill(-1, 0, n);
  for (let f = 0; f < s.families.length; f++) {
    const idxs = s.families[f].indices;
    for (let k = 0; k < idxs.length; k++) s.famOf[idxs[k]] = f;
  }
  const fc = s.families.length;
  if (s.overlap.length !== fc) {
    const overlap: boolean[][] = new Array(fc);
    for (let i = 0; i < fc; i++) overlap[i] = new Array(fc).fill(false);
    s.overlap = overlap;
  }
}

function syncFamilies(
  s: ForceScratch,
  list: ForceBody[],
  projectOf: Map<string, string> | null | undefined,
  hw: number,
  hh: number,
  pad: number,
): FamilyBucket[] {
  if (familiesChanged(s, list, projectOf)) {
    rebuildFamilies(s, list, projectOf, pad);
  }
  const families = s.families;
  for (let i = 0; i < families.length; i++) {
    const fam = families[i];
    circleFromMembers(fam.members, hw, hh, pad, fam.circle);
  }
  const overlap = s.overlap;
  for (let a = 0; a < families.length; a++) {
    overlap[a][a] = true;
    for (let b = a + 1; b < families.length; b++) {
      const hit = circlesOverlap(families[a].circle, families[b].circle);
      overlap[a][b] = hit;
      overlap[b][a] = hit;
    }
  }
  return families;
}

function familyGravityWell(
  fam: FamilyBucket | undefined,
  slices: PadSlice[],
  fallbackCx: number,
  fallbackCy: number,
): { gx: number; gy: number } {
  if (!fam) return { gx: fallbackCx, gy: fallbackCy };
  const key = fam.key;
  if (key) {
    for (let i = 0; i < slices.length; i++) {
      if (slices[i].key === key) {
        return { gx: slices[i].cx, gy: slices[i].cy };
      }
    }
  }
  return { gx: fam.gx, gy: fam.gy };
}

/**
 * All-nodes group physics: intra-family soup as usual, cross-family repulsion
 * only when live family circles overlap, plus a soft circle push and a light
 * pull toward each family's frozen body-bbox center (not the live centroid,
 * which exerts no net hold and lets families slide onto one shared point).
 * No pad clamp — caller must skip that.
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
  regions?: readonly ForcePad[] | null,
  nodePull?: ReadonlyMap<string, number> | null,
): number {
  const { repulse, link, rest, collide, gravity, bias } = resolveForceParams(params);
  const s = scratch ?? createForceScratch();
  if (regions?.length && projectOf) {
    syncPadCache(s, bodies, edges, regions, projectOf, cx, cy, edgeKey);
  }
  syncScratch(s, bodies, edges, pinned, edgeKey, nodePull);
  const list = s.list;
  const n = list.length;
  if (n === 0) return 0;

  const families = syncFamilies(s, list, projectOf, hw, hh, pad);
  const famOf = s.famOf;
  const overlap = s.overlap;
  const padSlices = s.padCache.slices;

  const pullK = familyPullK(groupPull, params.mult);
  const fx = s.fx;
  const fy = s.fy;
  const index = s.index;
  const degree = s.degree;
  const pin = s.pin;
  const maxDeg = s.maxDeg;
  const cutoff2 = repulsionCutoff2(rest);

  if (n === 1) {
    const b = list[0];
    if (!pin[0]) {
      const fam = families[famOf[0]];
      const well = familyGravityWell(fam, padSlices, cx, cy);
      const gx = well.gx;
      const gy = well.gy;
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

  applyFamilyNodeRepulsion(
    list,
    fx,
    fy,
    pin,
    families,
    overlap,
    repulse,
    collide,
    cutoff2,
    MIN_D,
    COLLIDE_PUSH,
  );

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

  applyEdgeSprings(
    edges,
    index,
    list,
    pin,
    degree,
    maxDeg,
    s.prio,
    rest,
    link,
    grow,
    bias,
    fx,
    fy,
  );

  let maxV = 0;
  for (let i = 0; i < n; i++) {
    const b = list[i];
    if (pin[i]) {
      b.vx = 0;
      b.vy = 0;
      continue;
    }
    const fam = families[famOf[i]];
    const well = familyGravityWell(fam, padSlices, cx, cy);
    const gx = well.gx;
    const gy = well.gy;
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
  regions?: readonly ForcePad[] | null,
  nodePull?: ReadonlyMap<string, number> | null,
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
      regions,
      nodePull,
    );
    if (energy < FORCE_SLEEP_ENERGY) break;
  }
  return energy;
}

function padContainsPinned(
  bodies: Map<string, ForceBody>,
  pinned: Set<string>,
): boolean {
  if (!pinned.size) return false;
  if (pinned.size <= bodies.size) {
    for (const id of pinned) if (bodies.has(id)) return true;
  } else {
    for (const id of bodies.keys()) if (pinned.has(id)) return true;
  }
  return false;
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
  nodePull?: ReadonlyMap<string, number> | null,
): number {
  const s = scratch ?? createForceScratch();
  const cache = syncPadCache(
    s,
    bodies,
    edges,
    regions,
    projectOf,
    cx,
    cy,
    edgeKey,
  );
  let energy = 0;
  for (let i = 0; i < cache.slices.length; i++) {
    const sl = cache.slices[i];
    const held = padContainsPinned(sl.bodies, pinned);
    if (!sl.awake && !held) continue;
    const e = stepForces(
      sl.bodies,
      sl.edges,
      pinned,
      sl.cx,
      sl.cy,
      params,
      grow,
      padScratch(s, sl.key),
      edgeKey,
      nodePull,
    );
    sl.energy = e;
    sl.awake = e >= FORCE_SLEEP_ENERGY || held;
    energy = Math.max(energy, e);
  }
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
  nodePull?: ReadonlyMap<string, number> | null,
): number {
  const s = scratch ?? createForceScratch();
  const cache = syncPadCache(
    s,
    bodies,
    edges,
    regions,
    projectOf,
    cx,
    cy,
    edgeKey,
  );
  let energy = 0;
  for (let i = 0; i < cache.slices.length; i++) {
    const sl = cache.slices[i];
    const e = runQuietTicks(
      sl.bodies,
      sl.edges,
      pinned,
      sl.cx,
      sl.cy,
      ticks,
      params,
      grow,
      padScratch(s, sl.key),
      edgeKey,
      nodePull,
    );
    sl.energy = e;
    sl.awake = e >= FORCE_SLEEP_ENERGY;
    energy = Math.max(energy, e);
  }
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
