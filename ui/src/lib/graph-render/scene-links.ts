/** Cross-project edges in the all-nodes canvas scene. */

export type LinkEnds = { from: string; to: string };

export function isCrossProjectEdge(
  from: string,
  to: string,
  projectOf: Map<string, string> | null | undefined,
): boolean {
  if (!projectOf) return false;
  const pf = projectOf.get(from);
  const pt = projectOf.get(to);
  return !!pf && !!pt && pf !== pt;
}

/** Per-node count of edges whose other end lives in a different project. */
export function outsideLinkCounts(
  edges: readonly LinkEnds[],
  projectOf: Map<string, string> | null | undefined,
): Map<string, number> {
  const counts = new Map<string, number>();
  if (!projectOf) return counts;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!isCrossProjectEdge(e.from, e.to, projectOf)) continue;
    counts.set(e.from, (counts.get(e.from) ?? 0) + 1);
    counts.set(e.to, (counts.get(e.to) ?? 0) + 1);
  }
  return counts;
}

/**
 * Same-project edges always draw. Cross-project edges draw only when an
 * end is selected or the find highlight, and only in multi-project all-nodes.
 */
export function sceneEdgeVisible(
  from: string,
  to: string,
  projectOf: Map<string, string> | null | undefined,
  selectedSet: Set<string>,
  findId: string | null,
  layeredAllMode: boolean,
): boolean {
  if (!layeredAllMode || !isCrossProjectEdge(from, to, projectOf)) return true;
  if (findId && (from === findId || to === findId)) return true;
  return selectedSet.has(from) || selectedSet.has(to);
}
