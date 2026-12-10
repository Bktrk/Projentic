/** What a graph-view wheel event should do. First match in `wheelMode` wins. */
export type WheelMode = "none" | "reachBack" | "reachAhead" | "zoom" | "focusZ";

export type WheelModeEvent = {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  deltaX: number;
  deltaY: number;
};

export type WheelModeState = {
  ctrlHeld: boolean;
  altHeld: boolean;
  depthActive: boolean;
  marquee: boolean;
};

/**
 * Held Ctrl/Alt after this wheel tick's cleanup (pure; no React).
 *
 * Hold model: arm/clear on keydown/keyup/blur — never from e.ctrlKey
 * (trackpad pinch reports ctrl). Shift cancels both. Ctrl also unlatches
 * if the wheel reports it up (reliable). Alt does NOT unlatch from
 * e.altKey: on Windows the wheel often reports altKey=false while Alt is
 * still held, which would kill reach-ahead mid-scroll.
 */
export function wheelHeldAfter(
  e: Pick<WheelModeEvent, "shiftKey" | "ctrlKey" | "metaKey">,
  held: { ctrlHeld: boolean; altHeld: boolean },
): { ctrlHeld: boolean; altHeld: boolean } {
  let ctrlHeld = held.ctrlHeld;
  let altHeld = held.altHeld;
  if (e.shiftKey) {
    ctrlHeld = false;
    altHeld = false;
  }
  if (!e.ctrlKey && !e.metaKey) ctrlHeld = false;
  return { ctrlHeld, altHeld };
}

/**
 * Decide one wheel action. Priority:
 * 1. Marquee or a zero-delta event → none
 * 2. Depth + held Ctrl (not Shift, not Alt) → reachBack
 * 3. Depth + held Alt (not Shift, not Ctrl) → reachAhead
 * 4. Trackpad pinch (ctrl/meta on the event, Ctrl not held) → zoom
 * 5. Shift + depth on → focusZ
 * 6. Plain wheel, or Shift with depth off → zoom
 *
 * Pinch reads the incoming Ctrl latch, not the post-Shift latch: Shift
 * cancels a real hold, and the wheel still reports ctrlKey, which would
 * otherwise look like a pinch and steal focusZ. Shift+wheel is often
 * deltaX-only (deltaY 0) on Linux/Windows. Callers that zoom or step
 * focusZ must use `deltaY || deltaX`, not deltaY alone.
 */
export function wheelMode(e: WheelModeEvent, s: WheelModeState): WheelMode {
  if (s.marquee) return "none";
  if (e.deltaY === 0 && e.deltaX === 0) return "none";

  const shift = e.shiftKey;
  const { ctrlHeld: ctrlDown, altHeld: altDown } = wheelHeldAfter(e, s);
  const pinchZoom = (e.ctrlKey || e.metaKey) && !s.ctrlHeld;

  if (s.depthActive && ctrlDown && !shift && !altDown) return "reachBack";
  if (s.depthActive && altDown && !shift && !ctrlDown) return "reachAhead";
  if (pinchZoom) return "zoom";
  if (shift && s.depthActive) return "focusZ";
  return "zoom";
}
