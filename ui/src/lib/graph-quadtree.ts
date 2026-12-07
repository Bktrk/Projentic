/**
 * Barnes-Hut quadtree for graph node repulsion.
 *
 * Same pairwise law as the old O(n^2) loop in stepForces:
 *   f = repulse / d^2, plus a short-range collide push when d < collide,
 *   skipped when d^2 > cutoff2, with a MIN_D jitter when two bodies coincide.
 *
 * Opening angle theta = 0.8, using distance-to-cell so a neighbour on the
 * near face of a large cell is not absorbed into the monopole. Cells entirely
 * outside the cutoff are skipped. Multipole terms use the inverse-square part
 * only; the collide extra is applied at leaves.
 */

export const BH_THETA = 0.8;
const THETA2 = BH_THETA * BH_THETA;
const MAX_DEPTH = 24;
const MIN_CELL = 1e-8;
const SELF_EPS = 1e-20;

type Pt = { x: number; y: number };

export type Quadtree = {
  x0: Float64Array;
  y0: Float64Array;
  size: Float64Array;
  cx: Float64Array;
  cy: Float64Array;
  mass: Float64Array;
  body: Int32Array;
  child: Int32Array;
  next: Int32Array;
  nodeCount: number;
  nodeCap: number;
  nextCap: number;
  stack: Int32Array;
};

function makeNodeArrays(cap: number) {
  const child = new Int32Array(cap * 4);
  child.fill(-1);
  const body = new Int32Array(cap);
  body.fill(-1);
  return {
    x0: new Float64Array(cap),
    y0: new Float64Array(cap),
    size: new Float64Array(cap),
    cx: new Float64Array(cap),
    cy: new Float64Array(cap),
    mass: new Float64Array(cap),
    body,
    child,
  };
}

export function createQuadtree(): Quadtree {
  const cap = 32;
  return {
    ...makeNodeArrays(cap),
    next: new Int32Array(32),
    nodeCount: 0,
    nodeCap: cap,
    nextCap: 32,
    stack: new Int32Array(64),
  };
}

function growNodes(qt: Quadtree, need: number) {
  let cap = qt.nodeCap;
  while (cap < need) cap *= 2;
  const next = makeNodeArrays(cap);
  next.x0.set(qt.x0);
  next.y0.set(qt.y0);
  next.size.set(qt.size);
  next.cx.set(qt.cx);
  next.cy.set(qt.cy);
  next.mass.set(qt.mass);
  next.body.set(qt.body);
  next.child.set(qt.child);
  qt.x0 = next.x0;
  qt.y0 = next.y0;
  qt.size = next.size;
  qt.cx = next.cx;
  qt.cy = next.cy;
  qt.mass = next.mass;
  qt.body = next.body;
  qt.child = next.child;
  qt.nodeCap = cap;
  if (qt.stack.length < cap) qt.stack = new Int32Array(cap);
}

function growNext(qt: Quadtree, n: number) {
  if (n <= qt.nextCap) return;
  let cap = qt.nextCap;
  while (cap < n) cap *= 2;
  qt.next = new Int32Array(cap);
  qt.nextCap = cap;
}

function allocNode(qt: Quadtree, x0: number, y0: number, size: number): number {
  if (qt.nodeCount >= qt.nodeCap) growNodes(qt, qt.nodeCount + 1);
  const i = qt.nodeCount++;
  qt.x0[i] = x0;
  qt.y0[i] = y0;
  qt.size[i] = size;
  qt.cx[i] = 0;
  qt.cy[i] = 0;
  qt.mass[i] = 0;
  qt.body[i] = -1;
  const c = i * 4;
  qt.child[c] = -1;
  qt.child[c + 1] = -1;
  qt.child[c + 2] = -1;
  qt.child[c + 3] = -1;
  return i;
}

function quadrant(qt: Quadtree, ni: number, x: number, y: number): number {
  const hs = qt.size[ni] * 0.5;
  return (x >= qt.x0[ni] + hs ? 1 : 0) + (y >= qt.y0[ni] + hs ? 2 : 0);
}

function subdivide(qt: Quadtree, ni: number) {
  // Grow first so child-pointer writes land on the live typed arrays.
  if (qt.nodeCount + 4 > qt.nodeCap) growNodes(qt, qt.nodeCount + 4);
  const hs = qt.size[ni] * 0.5;
  const x0 = qt.x0[ni];
  const y0 = qt.y0[ni];
  const c0 = allocNode(qt, x0, y0, hs);
  const c1 = allocNode(qt, x0 + hs, y0, hs);
  const c2 = allocNode(qt, x0, y0 + hs, hs);
  const c3 = allocNode(qt, x0 + hs, y0 + hs, hs);
  const base = ni * 4;
  qt.child[base] = c0;
  qt.child[base + 1] = c1;
  qt.child[base + 2] = c2;
  qt.child[base + 3] = c3;
}

function chainBody(qt: Quadtree, ni: number, bi: number, x: number, y: number) {
  const mass = qt.mass[ni];
  qt.next[bi] = qt.body[ni];
  qt.body[ni] = bi;
  qt.cx[ni] = (qt.cx[ni] * mass + x) / (mass + 1);
  qt.cy[ni] = (qt.cy[ni] * mass + y) / (mass + 1);
  qt.mass[ni] = mass + 1;
}

function insert(
  qt: Quadtree,
  ni: number,
  bi: number,
  x: number,
  y: number,
  depth: number,
  list: readonly Pt[],
) {
  if (ni < 0) return;
  const mass = qt.mass[ni];
  if (mass === 0) {
    qt.body[ni] = bi;
    qt.mass[ni] = 1;
    qt.cx[ni] = x;
    qt.cy[ni] = y;
    return;
  }

  if (depth >= MAX_DEPTH || qt.size[ni] < MIN_CELL) {
    chainBody(qt, ni, bi, x, y);
    return;
  }

  const isLeaf = qt.child[ni * 4] < 0;
  if (isLeaf) {
    subdivide(qt, ni);
    let b = qt.body[ni];
    qt.body[ni] = -1;
    qt.mass[ni] = 0;
    while (b >= 0) {
      const nxt = qt.next[b];
      qt.next[b] = -1;
      const pb = list[b];
      insertIntoChild(qt, ni, b, pb.x, pb.y, depth, list);
      b = nxt;
    }
    insertIntoChild(qt, ni, bi, x, y, depth, list);
    return;
  }

  insertIntoChild(qt, ni, bi, x, y, depth, list);
}

function insertIntoChild(
  qt: Quadtree,
  ni: number,
  bi: number,
  x: number,
  y: number,
  depth: number,
  list: readonly Pt[],
) {
  const ch = qt.child[ni * 4 + quadrant(qt, ni, x, y)];
  if (ch < 0) {
    chainBody(qt, ni, bi, x, y);
    return;
  }
  const mass = qt.mass[ni];
  qt.cx[ni] = mass === 0 ? x : (qt.cx[ni] * mass + x) / (mass + 1);
  qt.cy[ni] = mass === 0 ? y : (qt.cy[ni] * mass + y) / (mass + 1);
  qt.mass[ni] = mass + 1;
  insert(qt, ch, bi, x, y, depth + 1, list);
}

export function rebuildQuadtree(
  qt: Quadtree,
  list: readonly Pt[],
  indices?: ArrayLike<number> | null,
  count?: number,
): void {
  const n = count ?? (indices ? indices.length : list.length);
  growNext(qt, list.length);
  qt.next.fill(-1, 0, list.length);
  qt.nodeCount = 0;
  if (n <= 0) return;
  if (n * 8 > qt.nodeCap) growNodes(qt, n * 8);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let k = 0; k < n; k++) {
    const b = list[indices ? indices[k] : k];
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x > maxX) maxX = b.x;
    if (b.y > maxY) maxY = b.y;
  }
  let size = Math.max(maxX - minX, maxY - minY);
  if (!(size > 0)) size = 1;
  const pad = size * 0.02 + 1;
  minX -= pad;
  minY -= pad;
  size += pad * 2;

  allocNode(qt, minX, minY, size);
  for (let k = 0; k < n; k++) {
    const i = indices ? indices[k] : k;
    const b = list[i];
    insert(qt, 0, i, b.x, b.y, 0, list);
  }
}

function dist2Aabb(
  px: number,
  py: number,
  x0: number,
  y0: number,
  size: number,
): number {
  const x1 = x0 + size;
  const y1 = y0 + size;
  const cx = px < x0 ? x0 : px > x1 ? x1 : px;
  const cy = py < y0 ? y0 : py > y1 ? y1 : py;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

export function applyBarnesHutRepulsion(
  qt: Quadtree,
  list: readonly Pt[],
  fx: Float64Array,
  fy: Float64Array,
  pin: Uint8Array,
  queries: ArrayLike<number> | null,
  repulse: number,
  collide: number,
  cutoff2: number,
  minD: number,
  collidePush: number,
): void {
  if (qt.nodeCount <= 0 || qt.mass[0] === 0) return;
  const qn = queries ? queries.length : list.length;
  if (qn <= 0) return;

  const x0a = qt.x0;
  const y0a = qt.y0;
  const sizeA = qt.size;
  const cxa = qt.cx;
  const cya = qt.cy;
  const massA = qt.mass;
  const bodyA = qt.body;
  const childA = qt.child;
  const nextA = qt.next;
  if (qt.stack.length < qt.nodeCount + 8) {
    qt.stack = new Int32Array(Math.max(qt.nodeCap, qt.nodeCount + 8));
  }
  const stack = qt.stack;
  const minD2 = minD * minD;

  for (let k = 0; k < qn; k++) {
    const qi = queries ? queries[k] : k;
    if (pin[qi]) continue;
    const q = list[qi];
    const qx = q.x;
    const qy = q.y;
    let sp = 0;
    stack[sp++] = 0;
    while (sp > 0) {
      const ni = stack[--sp];
      const mass = massA[ni];
      if (mass === 0) continue;
      const size = sizeA[ni];
      const closest2 = dist2Aabb(qx, qy, x0a[ni], y0a[ni], size);
      if (closest2 > cutoff2) continue;

      const cbase = ni * 4;
      const isInternal = childA[cbase] >= 0;
      const dx = qx - cxa[ni];
      const dy = qy - cya[ni];
      const d2 = dx * dx + dy * dy;

      // Open on distance-to-cell (not COM) so a neighbour on the near face of
      // a large cell is not swallowed by the monopole. theta ≈ 0.8.
      if (
        isInternal &&
        closest2 > SELF_EPS &&
        d2 > SELF_EPS &&
        size * size < THETA2 * closest2
      ) {
        if (d2 <= cutoff2) {
          const d = Math.sqrt(d2);
          const f = (repulse * mass) / d2;
          fx[qi] += (dx / d) * f;
          fy[qi] += (dy / d) * f;
        }
        continue;
      }

      if (isInternal) {
        const c0 = childA[cbase];
        const c1 = childA[cbase + 1];
        const c2 = childA[cbase + 2];
        const c3 = childA[cbase + 3];
        if (c0 > 0 && massA[c0] > 0) stack[sp++] = c0;
        if (c1 > 0 && massA[c1] > 0) stack[sp++] = c1;
        if (c2 > 0 && massA[c2] > 0) stack[sp++] = c2;
        if (c3 > 0 && massA[c3] > 0) stack[sp++] = c3;
        continue;
      }

      let b = bodyA[ni];
      while (b >= 0) {
        if (b !== qi) {
          const other = list[b];
          let odx = qx - other.x;
          let ody = qy - other.y;
          let od2 = odx * odx + ody * ody;
          if (od2 <= cutoff2) {
            if (od2 < minD2) {
              odx = (Math.random() - 0.5) * minD;
              ody = (Math.random() - 0.5) * minD;
              od2 = odx * odx + ody * ody;
              if (!(od2 > 0)) {
                odx = minD;
                ody = 0;
                od2 = minD2;
              }
            }
            const d = Math.sqrt(od2);
            let f = repulse / od2;
            if (d < collide) f += ((collide - d) / d) * collidePush;
            fx[qi] += (odx / d) * f;
            fy[qi] += (ody / d) * f;
          }
        }
        b = nextA[b];
      }
    }
  }
}

let sharedTree: Quadtree | null = null;
const treePool: Quadtree[] = [];

/** All-vs-all repulsion (the stepForces path). */
export function applyAllNodeRepulsion(
  list: readonly Pt[],
  fx: Float64Array,
  fy: Float64Array,
  pin: Uint8Array,
  n: number,
  repulse: number,
  collide: number,
  cutoff2: number,
  minD: number,
  collidePush: number,
): void {
  if (n < 2) return;
  if (!sharedTree) sharedTree = createQuadtree();
  rebuildQuadtree(sharedTree, list, null, n);
  applyBarnesHutRepulsion(
    sharedTree,
    list,
    fx,
    fy,
    pin,
    null,
    repulse,
    collide,
    cutoff2,
    minD,
    collidePush,
  );
}

/**
 * Intra-family BH plus cross-family BH only for overlapping family pairs
 * (the stepGroupPhysics path).
 */
export function applyFamilyNodeRepulsion(
  list: readonly Pt[],
  fx: Float64Array,
  fy: Float64Array,
  pin: Uint8Array,
  families: readonly { indices: readonly number[] }[],
  overlap: readonly (readonly boolean[])[],
  repulse: number,
  collide: number,
  cutoff2: number,
  minD: number,
  collidePush: number,
): void {
  const fcount = families.length;
  if (fcount === 0) return;
  while (treePool.length < fcount) treePool.push(createQuadtree());
  for (let f = 0; f < fcount; f++) {
    rebuildQuadtree(treePool[f], list, families[f].indices);
  }
  for (let f = 0; f < fcount; f++) {
    applyBarnesHutRepulsion(
      treePool[f],
      list,
      fx,
      fy,
      pin,
      families[f].indices,
      repulse,
      collide,
      cutoff2,
      minD,
      collidePush,
    );
  }
  for (let a = 0; a < fcount; a++) {
    for (let b = 0; b < fcount; b++) {
      if (a === b || !overlap[a][b]) continue;
      applyBarnesHutRepulsion(
        treePool[b],
        list,
        fx,
        fy,
        pin,
        families[a].indices,
        repulse,
        collide,
        cutoff2,
        minD,
        collidePush,
      );
    }
  }
}
