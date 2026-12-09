import { lodHitSize, nodeLodT } from "./draw-nodes";
import {
  NODE_H,
  NODE_W,
  depthVisualRect,
  rectsOverlap,
} from "./graph-geometry";
import type { Hit, SceneNode } from "./types";

/** Card corner radius in local (pre-scale) px. Matches SVG `rx={10}`. */
const NODE_RX = 10;
/** Pin center in card space. Matches SVG `cx={w-12} cy={h-11}`. */
const PIN_LX = NODE_W - 12;
const PIN_LY = NODE_H - 11;
/** Pin hit radius in card space. Matches SVG `r={10}` hit circle. */
const PIN_HIT_R = 10;
/** Skip pointer hits below this depth opacity. Matches SVG `depthOp >= 0.15`. */
const CLICKABLE_DEPTH_OP = 0.15;
/** Uniform square cell ~ 2× card size so a point query only sees nearby nodes. */
const CELL_SIZE = 2 * Math.max(NODE_W, NODE_H);

type IndexedNode = {
  node: SceneNode;
  vis: { cx: number; cy: number; hw: number; hh: number };
};

/**
 * Spatial index of scene nodes in draw order (last entry is topmost).
 * Buckets are uniform-grid cells; a point query reads one cell.
 */
export type HitIndex = {
  cellSize: number;
  entries: IndexedNode[];
  buckets: Map<string, number[]>;
};

function bucketKey(ix: number, iy: number): string {
  return `${ix},${iy}`;
}

function cellOf(v: number, cellSize: number): number {
  return Math.floor(v / cellSize);
}

function visLeft(vis: IndexedNode["vis"]): number {
  return vis.cx - vis.hw;
}

function visTop(vis: IndexedNode["vis"]): number {
  return vis.cy - vis.hh;
}

function visWidth(vis: IndexedNode["vis"]): number {
  return vis.hw * 2;
}

function visHeight(vis: IndexedNode["vis"]): number {
  return vis.hh * 2;
}

/** Point in a rounded rect. Boundary counts as inside (SVG fill). */
function pointInRoundedRect(
  px: number,
  py: number,
  left: number,
  top: number,
  w: number,
  h: number,
  r: number,
): boolean {
  if (px < left || py < top || px > left + w || py > top + h) return false;
  const rr = Math.min(Math.max(r, 0), w / 2, h / 2);
  const x0 = left + rr;
  const x1 = left + w - rr;
  const y0 = top + rr;
  const y1 = top + h - rr;
  if (px >= x0 && px <= x1) return true;
  if (py >= y0 && py <= y1) return true;
  const cx = px < x0 ? x0 : x1;
  const cy = py < y0 ? y0 : y1;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= rr * rr;
}

function toCard(
  wx: number,
  wy: number,
  vis: IndexedNode["vis"],
  scale: number,
): { x: number; y: number } | null {
  if (scale === 0) return null;
  return {
    x: (wx - visLeft(vis)) / scale,
    y: (wy - visTop(vis)) / scale,
  };
}

function pinHits(local: { x: number; y: number }): boolean {
  const dx = local.x - PIN_LX;
  const dy = local.y - PIN_LY;
  return dx * dx + dy * dy <= PIN_HIT_R * PIN_HIT_R;
}

function nodeHits(local: { x: number; y: number }): boolean {
  return pointInRoundedRect(local.x, local.y, 0, 0, NODE_W, NODE_H, NODE_RX);
}

function insertIntoBuckets(
  buckets: Map<string, number[]>,
  cellSize: number,
  vis: IndexedNode["vis"],
  index: number,
): void {
  const left = visLeft(vis);
  const top = visTop(vis);
  const right = vis.cx + vis.hw;
  const bottom = vis.cy + vis.hh;
  const ix0 = cellOf(left, cellSize);
  const iy0 = cellOf(top, cellSize);
  const ix1 = cellOf(right, cellSize);
  const iy1 = cellOf(bottom, cellSize);
  for (let iy = iy0; iy <= iy1; iy++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const key = bucketKey(ix, iy);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = [];
        buckets.set(key, bucket);
      }
      bucket.push(index);
    }
  }
}

/**
 * Build a uniform-grid hit index. `nodes` is paint order (last drawn on top).
 * Nodes missing from `pos` are omitted.
 */
export function buildHitIndex(
  nodes: SceneNode[],
  pos: Map<string, { x: number; y: number }>,
): HitIndex {
  const entries: IndexedNode[] = [];
  const buckets = new Map<string, number[]>();
  const cellSize = CELL_SIZE;
  for (const node of nodes) {
    const p = pos.get(node.id);
    if (!p) continue;
    const vis = depthVisualRect(p.x, p.y, {
      scale: node.depthScale,
      ty: node.depthTy,
    });
    const index = entries.length;
    entries.push({ node, vis });
    insertIntoBuckets(buckets, cellSize, vis, index);
  }
  return { cellSize, entries, buckets };
}

function isHitCandidate(node: SceneNode): boolean {
  return node.clickable && node.depthOp >= CLICKABLE_DEPTH_OP;
}

const lodHitScratch: { hw: number; hh: number; rx: number } = {
  hw: 0,
  hh: 0,
  rx: 0,
};

/**
 * World-space hit. Topmost (last drawn) candidate wins; its pin (when
 * pinned) beats its card. Skip `!clickable` and `depthOp < 0.15`.
 * `k` is camera zoom: hit rect matches the drawn lod size, with a ~16
 * screen-px floor so zoomed-out squares stay easy to grab.
 */
export function hitTest(
  index: HitIndex,
  wx: number,
  wy: number,
  k = 1,
): Hit {
  const key = bucketKey(cellOf(wx, index.cellSize), cellOf(wy, index.cellSize));
  const bucket = index.buckets.get(key);
  if (!bucket) return null;
  const lod = nodeLodT(k);
  const hit = lodHitScratch;
  for (let i = bucket.length - 1; i >= 0; i--) {
    const entry = index.entries[bucket[i]];
    const node = entry.node;
    if (!isHitCandidate(node)) continue;
    if (lod <= 0) {
      const local = toCard(wx, wy, entry.vis, node.depthScale);
      if (!local) continue;
      if (node.pinned && pinHits(local)) return { kind: "pin", id: node.id };
      if (nodeHits(local)) return { kind: "node", id: node.id };
      continue;
    }
    lodHitSize(node.depthScale, k, lod, hit);
    const vis = entry.vis;
    if (
      pointInRoundedRect(
        wx,
        wy,
        vis.cx - hit.hw,
        vis.cy - hit.hh,
        hit.hw * 2,
        hit.hh * 2,
        hit.rx,
      )
    ) {
      return { kind: "node", id: node.id };
    }
  }
  return null;
}

/**
 * Node ids whose depth-scaled visual AABB overlaps `[minX,minY]–[maxX,maxY]`.
 * Same test as marquee: `rectsOverlap` + `depthVisualRect`. Draw order.
 */
export function nodesInRect(
  index: HitIndex,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): string[] {
  const { entries, buckets, cellSize } = index;
  if (!entries.length) return [];
  let x0 = minX;
  let y0 = minY;
  let x1 = maxX;
  let y1 = maxY;
  if (x0 > x1) {
    const t = x0;
    x0 = x1;
    x1 = t;
  }
  if (y0 > y1) {
    const t = y0;
    y0 = y1;
    y1 = t;
  }
  const w = x1 - x0;
  const h = y1 - y0;
  const ix0 = cellOf(x0, cellSize);
  const iy0 = cellOf(y0, cellSize);
  const ix1 = cellOf(x1, cellSize);
  const iy1 = cellOf(y1, cellSize);
  const candidate = new Uint8Array(entries.length);
  for (let iy = iy0; iy <= iy1; iy++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const bucket = buckets.get(bucketKey(ix, iy));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) candidate[bucket[i]] = 1;
    }
  }
  const out: string[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (!candidate[i]) continue;
    const vis = entries[i].vis;
    if (
      rectsOverlap(
        visLeft(vis),
        visTop(vis),
        visWidth(vis),
        visHeight(vis),
        x0,
        y0,
        w,
        h,
      )
    ) {
      out.push(entries[i].node.id);
    }
  }
  return out;
}
