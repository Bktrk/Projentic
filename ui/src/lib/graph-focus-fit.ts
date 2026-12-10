/**
 * Camera-fit helpers for graph Process (group) hops.
 *
 * Positions must already be in drawn space: sim position + per-System pack
 * shift (`commitProjectPack` / `stepProjectPack`). Do not pass raw sim coords
 * while a pack shift is on screen.
 */

export type FocusFitPt = { id: string; x: number; y: number };

export type FocusFitMeta = {
  groupId: string | null;
  projectId: string | null;
  /** True for Step (task) cards. Process group-cards are not Steps. */
  step: boolean;
};

export type WorldBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type ProcessHopFit = {
  box: WorldBox;
  /** "process" = that Process's visible Steps; "system" = empty Process → System box. */
  source: "process" | "system";
  /** Node ids the box was built from, so the camera can keep tracking them. */
  ids: string[];
};

/** Same pad the graph camera uses when fitting a hop. */
export const FOCUS_FIT_PAD = 80;

/** Drawn (world) position: sim + per-System pack shift. */
export function drawnNodePos(
  sim: { x: number; y: number },
  shift: { x: number; y: number } | undefined | null,
): { x: number; y: number } {
  return { x: sim.x + (shift?.x ?? 0), y: sim.y + (shift?.y ?? 0) };
}

export function pointsWorldBounds(
  pts: readonly { x: number; y: number }[],
  pad: number,
  hw: number,
  hh: number,
): WorldBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    minX = Math.min(minX, p.x - hw);
    minY = Math.min(minY, p.y - hh);
    maxX = Math.max(maxX, p.x + hw);
    maxY = Math.max(maxY, p.y + hh);
  }
  if (!Number.isFinite(minX)) return null;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function collectFocusFitPoints(
  drawn: Iterable<FocusFitPt>,
  metaOf: (id: string) => FocusFitMeta | undefined,
  keep: (meta: FocusFitMeta) => boolean,
  visibleIds?: Set<string> | null,
): FocusFitPt[] {
  const out: FocusFitPt[] = [];
  for (const p of drawn) {
    if (visibleIds && !visibleIds.has(p.id)) continue;
    const meta = metaOf(p.id);
    if (!meta) continue;
    if (!keep(meta)) continue;
    out.push(p);
  }
  return out;
}

/**
 * Bounding box for hopping the camera to a Process.
 *
 * Uses only that Process's visible Step nodes, in drawn coordinates (pack
 * shift already applied). If the Process has no visible Steps, falls back to
 * the parent System box instead of an empty origin.
 */
export function processHopBounds(
  drawn: Iterable<FocusFitPt>,
  metaOf: (id: string) => FocusFitMeta | undefined,
  args: {
    memberGroupIds: Set<string>;
    projectId: string | null;
    visibleIds?: Set<string> | null;
    pad?: number;
    hw: number;
    hh: number;
  },
): ProcessHopFit | null {
  const pad = args.pad ?? FOCUS_FIT_PAD;
  const { memberGroupIds, projectId, visibleIds, hw, hh } = args;
  const steps = collectFocusFitPoints(
    drawn,
    metaOf,
    (m) => m.step && memberGroupIds.has(m.groupId ?? ""),
    visibleIds,
  );
  const stepBox = pointsWorldBounds(steps, pad, hw, hh);
  if (stepBox) return { box: stepBox, source: "process", ids: steps.map((p) => p.id) };
  if (!projectId) return null;
  const sys = collectFocusFitPoints(
    drawn,
    metaOf,
    (m) => m.projectId === projectId,
    visibleIds,
  );
  const sysBox = pointsWorldBounds(sys, pad, hw, hh);
  if (sysBox) return { box: sysBox, source: "system", ids: sys.map((p) => p.id) };
  return null;
}

/**
 * Center of the drawn bounds of `ids` (half-sizes cancel out). Null when none
 * of them are drawn. Allocation-free so it can run every frame.
 */
export function idsDrawnCenter(
  drawn: { get(id: string): { x: number; y: number } | undefined },
  ids: readonly string[],
  /** Per-id card offset (same order as `ids`), e.g. from `depthCardOffset`. */
  offsets?: readonly { x: number; y: number }[] | null,
): { x: number; y: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < ids.length; i++) {
    const p = drawn.get(ids[i]);
    if (!p) continue;
    const o = offsets?.[i];
    const x = p.x + (o?.x ?? 0);
    const y = p.y + (o?.y ?? 0);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

/**
 * Where a depth-layered card's visual center sits relative to its body.
 * Cards scale from their top-left and drop by `ty`, so deep cards draw up to
 * dozens of world px left of / below the body point.
 */
export function depthCardOffset(
  depth: { scale: number; ty: number } | null | undefined,
  nodeW: number,
  nodeH: number,
): { x: number; y: number } {
  if (!depth) return { x: 0, y: 0 };
  const shrink = 1 - depth.scale;
  return { x: -(nodeW / 2) * shrink, y: depth.ty - (nodeH / 2) * shrink };
}
