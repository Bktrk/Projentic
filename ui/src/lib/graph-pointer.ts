/** Pointer-down helpers for the graph canvas. */

/** True when Shift is held, so pointer-down should start a selection marquee. */
export function pointerStartsMarquee(
  e: { shiftKey: boolean },
  shiftHeld = false,
): boolean {
  return e.shiftKey || shiftHeld;
}
