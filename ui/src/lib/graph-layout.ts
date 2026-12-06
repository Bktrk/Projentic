/** All-nodes layout: weakly-connected dep components → rigid chains → packed side-by-side. */

export type GraphPos = { x: number; y: number };

export type ProjectRegion = {
  projectId: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

const REGION_PAD_GAP = 200;
const REGION_FRAME_PAD = 48;
const REGION_LABEL_H = 24;

export type LayoutTask = {
  id: string;
  name: string;
  order: number;
  dependsOnIds: string[];
  utilizeIds?: string[];
  mayUtilizeIds?: string[];
};

type Edge = { from: string; to: string };

export const ALL_NODE_W = 152;
export const ALL_NODE_H = 48;
const GAP_X = 48;
const COL_STEP = ALL_NODE_W + GAP_X;
const ROW_STEP = ALL_NODE_H + 72;
const COMPONENT_GAP = 120;
const ROW_WRAP_GAP = 140;
const MAX_ROW_W = 1400;

function connectedComponents(
  ids: string[],
  adj: Map<string, Set<string>>,
): string[][] {
  const visited = new Set<string>();
  const out: string[][] = [];
  for (const start of ids) {
    if (visited.has(start)) continue;
    const stack = [start];
    const comp: string[] = [];
    visited.add(start);
    while (stack.length) {
      const id = stack.pop()!;
      comp.push(id);
      for (const n of adj.get(id) ?? []) {
        if (visited.has(n)) continue;
        visited.add(n);
        stack.push(n);
      }
    }
    out.push(comp);
  }
  return out;
}

function rankInComponent(
  ids: string[],
  preds: Map<string, string[]>,
): Map<string, number> {
  const rank = new Map<string, number>();
  for (const id of ids) rank.set(id, 0);
  // Longest-path relaxation — works with cycles (ranks stabilize, nodes spread).
  for (let iter = 0; iter < ids.length; iter++) {
    let changed = false;
    for (const id of ids) {
      const ps = preds.get(id) ?? [];
      const next = ps.length
        ? Math.max(...ps.map((p) => (rank.get(p) ?? 0) + 1))
        : 0;
      if (next > (rank.get(id) ?? 0)) {
        rank.set(id, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return rank;
}

function chainRootOf(
  id: string,
  preds: Map<string, string[]>,
  memo: Map<string, string>,
): string {
  const hit = memo.get(id);
  if (hit) return hit;
  const ps = preds.get(id) ?? [];
  if (ps.length === 1) {
    const r = chainRootOf(ps[0], preds, memo);
    memo.set(id, r);
    return r;
  }
  memo.set(id, id);
  return id;
}

function layoutComponent(
  ids: string[],
  byId: Map<string, LayoutTask>,
  allEdges: Edge[],
  colStep: number,
  rowStep: number,
): Map<string, GraphPos> {
  const idSet = new Set(ids);
  const preds = new Map<string, string[]>();
  for (const id of ids) preds.set(id, []);
  for (const e of allEdges) {
    if (!idSet.has(e.from) || !idSet.has(e.to)) continue;
    preds.get(e.to)!.push(e.from);
  }

  const rank = rankInComponent(ids, preds);
  const roots = new Map<string, string>();
  for (const id of ids) chainRootOf(id, preds, roots);

  const maxRank = Math.max(0, ...ids.map((id) => rank.get(id) ?? 0));
  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => []);
  for (const id of ids) layers[rank.get(id) ?? 0].push(id);

  const byStable = (a: string, b: string) => {
    const ta = byId.get(a);
    const tb = byId.get(b);
    if (!ta || !tb) return a.localeCompare(b);
    if (ta.order !== tb.order) return ta.order - tb.order;
    return ta.name.localeCompare(tb.name);
  };
  for (const layer of layers) layer.sort(byStable);

  const pos = new Map<string, GraphPos>();
  const at = (id: string): GraphPos => {
    let p = pos.get(id);
    if (!p) {
      p = { x: 0, y: (rank.get(id) ?? 0) * rowStep };
      pos.set(id, p);
    }
    return p;
  };

  layers[0].forEach((id, i) => {
    pos.set(id, { x: i * colStep, y: 0 });
  });

  const shiftChain = (root: string, delta: number) => {
    for (const id of ids) {
      if ((roots.get(id) ?? id) !== root) continue;
      const p = pos.get(id);
      if (p) p.x += delta;
    }
  };

  for (let r = 1; r <= maxRank; r++) {
    for (const id of layers[r] ?? []) {
      const ps = (preds.get(id) ?? []).filter((p) => pos.has(p));
      let x = 0;
      if (ps.length === 1) x = at(ps[0]).x;
      else if (ps.length > 1) {
        x = ps.reduce((s, p) => s + at(p).x, 0) / ps.length;
      }
      pos.set(id, { x, y: r * rowStep });
    }

    for (let iter = 0; iter < 20; iter++) {
      const layer = (layers[r] ?? [])
        .slice()
        .sort((a, b) => at(a).x - at(b).x || a.localeCompare(b));
      let moved = false;
      for (let i = 1; i < layer.length; i++) {
        const left = layer[i - 1];
        const right = layer[i];
        const gap = at(right).x - at(left).x;
        if (gap >= colStep) continue;
        const delta = colStep - gap;
        const leftRoot = roots.get(left) ?? left;
        const rightRoot = roots.get(right) ?? right;
        if (leftRoot === rightRoot) {
          at(right).x += delta;
        } else {
          shiftChain(rightRoot, delta);
        }
        moved = true;
      }
      if (!moved) break;
    }
  }

  for (const id of ids) {
    if (!pos.has(id)) pos.set(id, { x: 0, y: (rank.get(id) ?? 0) * rowStep });
  }
  return pos;
}

function boundsOf(m: Map<string, GraphPos>) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of m.values()) {
    minX = Math.min(minX, p.x - ALL_NODE_W / 2);
    maxX = Math.max(maxX, p.x + ALL_NODE_W / 2);
    minY = Math.min(minY, p.y - ALL_NODE_H / 2);
    maxY = Math.max(maxY, p.y + ALL_NODE_H / 2);
  }
  if (!m.size) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

function packComponents(
  comps: Map<string, GraphPos>[],
  originX: number,
  originY: number,
): Map<string, GraphPos> {
  const out = new Map<string, GraphPos>();
  let cursorX = 0;
  let cursorY = 0;
  let rowH = 0;

  for (const m of comps) {
    const b = boundsOf(m);
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    if (cursorX > 0 && cursorX + w > MAX_ROW_W) {
      cursorX = 0;
      cursorY += rowH + ROW_WRAP_GAP;
      rowH = 0;
    }
    const ox = cursorX - b.minX;
    const oy = cursorY - b.minY;
    for (const [id, p] of m) {
      out.set(id, { x: p.x + ox, y: p.y + oy });
    }
    cursorX += w + COMPONENT_GAP;
    rowH = Math.max(rowH, h);
  }

  if (!out.size) return out;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of out.values()) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const dx = originX - (minX + maxX) / 2;
  const dy = originY - (minY + maxY) / 2;
  for (const p of out.values()) {
    p.x += dx;
    p.y += dy;
  }
  return out;
}

/** Pack each on-layer project separately, then place blocks with a larger gap. */
export function layoutAllNodesByProject(
  tasksByProject: Map<string, LayoutTask[]>,
  projectOrder: string[],
  origin = { x: 400, y: 300 },
): { positions: Map<string, GraphPos>; regions: ProjectRegion[] } {
  const positions = new Map<string, GraphPos>();
  const regions: ProjectRegion[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowH = 0;

  for (const pid of projectOrder) {
    const tasks = tasksByProject.get(pid) ?? [];
    if (!tasks.length) continue;
    const local = layoutAllNodes(tasks, { x: 0, y: 0 });
    const b = boundsOf(local);
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    if (cursorX > 0 && cursorX + w > MAX_ROW_W) {
      cursorX = 0;
      cursorY += rowH + ROW_WRAP_GAP;
      rowH = 0;
    }
    const ox = cursorX - b.minX;
    const oy = cursorY - b.minY;
    let rMinX = Infinity;
    let rMinY = Infinity;
    let rMaxX = -Infinity;
    let rMaxY = -Infinity;
    for (const [id, p] of local) {
      const x = p.x + ox;
      const y = p.y + oy;
      positions.set(id, { x, y });
      rMinX = Math.min(rMinX, x - ALL_NODE_W / 2);
      rMaxX = Math.max(rMaxX, x + ALL_NODE_W / 2);
      rMinY = Math.min(rMinY, y - ALL_NODE_H / 2);
      rMaxY = Math.max(rMaxY, y + ALL_NODE_H / 2);
    }
    regions.push({
      projectId: pid,
      minX: rMinX - REGION_FRAME_PAD,
      minY: rMinY - REGION_FRAME_PAD - REGION_LABEL_H,
      maxX: rMaxX + REGION_FRAME_PAD,
      maxY: rMaxY + REGION_FRAME_PAD,
    });
    cursorX += w + REGION_PAD_GAP;
    rowH = Math.max(rowH, h);
  }

  if (positions.size) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of positions.values()) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const dx = origin.x - (minX + maxX) / 2;
    const dy = origin.y - (minY + maxY) / 2;
    for (const p of positions.values()) {
      p.x += dx;
      p.y += dy;
    }
    for (const r of regions) {
      r.minX += dx;
      r.minY += dy;
      r.maxX += dx;
      r.maxY += dy;
    }
  }

  return { positions, regions };
}

/** Layout every task as independent dep-chains, packed horizontally. */
export function layoutAllNodes(
  tasks: LayoutTask[],
  origin = { x: 400, y: 300 },
): Map<string, GraphPos> {
  const colStep = COL_STEP;
  const rowStep = ROW_STEP;
  try {
    const ids = tasks.map((t) => t.id);
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const idSet = new Set(ids);

    const edges: Edge[] = [];
    const undirected = new Map<string, Set<string>>();
    const pair = new Set<string>();
    const addEdge = (from: string, to: string) => {
      const key = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (pair.has(key)) return;
      pair.add(key);
      edges.push({ from, to });
      undirected.get(from)?.add(to);
      undirected.get(to)?.add(from);
    };
    for (const id of ids) undirected.set(id, new Set());
    for (const t of tasks) {
      for (const dep of t.dependsOnIds ?? []) {
        if (!idSet.has(dep) || dep === t.id) continue;
        addEdge(dep, t.id);
      }
    }
    for (const t of tasks) {
      for (const id of t.utilizeIds ?? []) {
        if (!idSet.has(id) || id === t.id) continue;
        addEdge(id, t.id);
      }
      for (const id of t.mayUtilizeIds ?? []) {
        if (!idSet.has(id) || id === t.id) continue;
        addEdge(id, t.id);
      }
    }

    const components = connectedComponents(ids, undirected);
  components.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const oa = Math.min(...a.map((id) => byId.get(id)?.order ?? 0));
    const ob = Math.min(...b.map((id) => byId.get(id)?.order ?? 0));
    if (oa !== ob) return oa - ob;
    const na = a
      .map((id) => byId.get(id)?.name ?? id)
      .sort()
      .join("\0");
    const nb = b
      .map((id) => byId.get(id)?.name ?? id)
      .sort()
      .join("\0");
    return na.localeCompare(nb);
  });

    const laid = components.map((comp) =>
      layoutComponent(comp, byId, edges, colStep, rowStep),
    );
    return packComponents(laid, origin.x, origin.y);
  } catch {
    const fallback = new Map<string, GraphPos>();
    tasks.forEach((t, i) => {
      fallback.set(t.id, {
        x: origin.x + (i % 6) * colStep - 2.5 * colStep,
        y: origin.y + Math.floor(i / 6) * rowStep - rowStep,
      });
    });
    return fallback;
  }
}
