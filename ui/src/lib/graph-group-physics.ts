/** Live family circles + blob frames for All Nodes group physics. */

export type Pt = { x: number; y: number };

export type GroupCircle = {
  x: number;
  y: number;
  r: number;
};

/** Matches the All Nodes rectangle frame pad. */
export const GROUP_BLOB_PAD = 48;

export const DEFAULT_GROUP_PHYSICS = false;
export const DEFAULT_GROUP_PULL = 12;

export function normalizeGroupPull(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : DEFAULT_GROUP_PULL;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function nodeCorners(x: number, y: number, hw: number, hh: number): Pt[] {
  return [
    { x: x - hw, y: y - hh },
    { x: x + hw, y: y - hh },
    { x: x + hw, y: y + hh },
    { x: x - hw, y: y + hh },
  ];
}

/**
 * Centroid of members; radius reaches the farthest node corner plus pad.
 * Uses hypot(|m.x-cx|+hw, |m.y-cy|+hh) so it matches the 4-corner result
 * without allocating corner objects. Pass `out` to reuse a circle.
 */
export function circleFromMembers(
  members: readonly Pt[],
  hw: number,
  hh: number,
  pad: number,
  out?: GroupCircle,
): GroupCircle {
  const dest = out ?? { x: 0, y: 0, r: 0 };
  if (!members.length) {
    dest.x = 0;
    dest.y = 0;
    dest.r = Math.max(0, pad);
    return dest;
  }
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
    const d = Math.hypot(Math.abs(m.x - cx) + hw, Math.abs(m.y - cy) + hh);
    if (d > r) r = d;
  }
  dest.x = cx;
  dest.y = cy;
  dest.r = r + Math.max(0, pad);
  return dest;
}

export function circlesOverlap(a: GroupCircle, b: GroupCircle): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const rr = a.r + b.r;
  return dx * dx + dy * dy < rr * rr;
}

function cross(o: Pt, a: Pt, b: Pt) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Monotone-chain hull, CCW. Degenerate inputs collapse to unique points. */
export function convexHull(points: readonly Pt[]): Pt[] {
  if (points.length <= 1) return points.slice();
  const pts = points
    .slice()
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .filter((p, i, arr) => i === 0 || p.x !== arr[i - 1].x || p.y !== arr[i - 1].y);
  if (pts.length <= 2) return pts;
  const lower: Pt[] = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Offset a CCW convex polygon along outward normals by `pad`. */
export function padHull(hull: readonly Pt[], pad: number): Pt[] {
  const n = hull.length;
  if (n === 0) return [];
  if (pad === 0) return hull.map((p) => ({ x: p.x, y: p.y }));
  if (n === 1) {
    const p = hull[0];
    return [
      { x: p.x - pad, y: p.y - pad },
      { x: p.x + pad, y: p.y - pad },
      { x: p.x + pad, y: p.y + pad },
      { x: p.x - pad, y: p.y + pad },
    ];
  }
  if (n === 2) {
    const a = hull[0];
    const b = hull[1];
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const px = -dy * pad;
    const py = dx * pad;
    return [
      { x: a.x - dx * pad + px, y: a.y - dy * pad + py },
      { x: b.x + dx * pad + px, y: b.y + dy * pad + py },
      { x: b.x + dx * pad - px, y: b.y + dy * pad - py },
      { x: a.x - dx * pad - px, y: a.y - dy * pad - py },
    ];
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = hull[(i - 1 + n) % n];
    const cur = hull[i];
    const next = hull[(i + 1) % n];
    const e1x = cur.x - prev.x;
    const e1y = cur.y - prev.y;
    const e2x = next.x - cur.x;
    const e2y = next.y - cur.y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const l2 = Math.hypot(e2x, e2y) || 1;
    // CCW outward = (dy, -dx)
    const n1x = e1y / l1;
    const n1y = -e1x / l1;
    const n2x = e2y / l2;
    const n2y = -e2x / l2;
    let nx = n1x + n2x;
    let ny = n1y + n2y;
    const nl = Math.hypot(nx, ny);
    if (nl < 1e-6) {
      out.push({ x: cur.x + n1x * pad, y: cur.y + n1y * pad });
      continue;
    }
    nx /= nl;
    ny /= nl;
    const dot = nx * n1x + ny * n1y;
    const scale = pad / Math.max(0.35, Math.abs(dot));
    out.push({ x: cur.x + nx * scale, y: cur.y + ny * scale });
  }
  return out;
}

/** Closed Catmull-Rom through `pts`, emitted as cubic Béziers. */
export function smoothClosedPath(pts: readonly Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) {
    return `M${pts[0].x} ${pts[0].y}Z`;
  }
  if (n === 2) {
    return smoothClosedPath(padHull(pts, 1));
  }
  const at = (i: number) => pts[(i + n) % n];
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += `C${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
  }
  return `${d}Z`;
}

export function blobFromMembers(
  members: readonly Pt[],
  hw: number,
  hh: number,
  pad: number,
): { d: string; minX: number; minY: number } | null {
  if (!members.length) return null;
  const corners: Pt[] = [];
  for (const m of members) {
    const cs = nodeCorners(m.x, m.y, hw, hh);
    for (let i = 0; i < cs.length; i++) corners.push(cs[i]);
  }
  const hull = padHull(convexHull(corners), pad);
  if (!hull.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  for (const p of hull) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
  }
  return { d: smoothClosedPath(hull), minX, minY };
}

/** Ray-cast test for a closed polygon (used by tests / path checks). */
export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const hit =
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
    if (hit) inside = !inside;
  }
  return inside;
}
