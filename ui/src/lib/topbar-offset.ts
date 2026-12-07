/** How far to shift the floating top-right buttons when a right rail is open. */
export function topbarActionsOffsetPx(open: boolean, panelWidthPx: number): number {
  if (!open) return 0;
  if (!Number.isFinite(panelWidthPx) || panelWidthPx <= 0) return 0;
  return Math.round(panelWidthPx);
}
