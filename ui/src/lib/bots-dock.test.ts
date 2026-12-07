import {
  BOTTOM_MIN_PX,
  clampBottomHeight,
  defaultBottomHeight,
  isBotsOpen,
  parseStoredBottomHeight,
  parseStoredPlacement,
  toggledBots,
  withPlacement,
  type BotsDockState,
} from "./bots-dock";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

assert(parseStoredPlacement(null) === "popup", "default placement is popup");
assert(parseStoredPlacement("junk") === "popup", "junk placement is popup");
assert(parseStoredPlacement("bottom") === "bottom", "bottom is kept");
assert(parseStoredPlacement("right") === "right", "right is kept");

// Tab / button: popup flips popupOpen only; docks flip the persisted open only.
const popup: BotsDockState = { placement: "popup", open: true, popupOpen: false };
assert(!isBotsOpen(popup), "popup closed even if the dock flag is open");
const popped = toggledBots(popup);
assert(popped.popupOpen && isBotsOpen(popped) && popped.open, "toggle opens the popup, dock flag untouched");
assert(!isBotsOpen(toggledBots(popped)), "Tab again closes the popup");
const bottom: BotsDockState = { placement: "bottom", open: false, popupOpen: true };
assert(!isBotsOpen(bottom), "bottom reads open, not popupOpen");
const bottomOpen = toggledBots(bottom);
assert(bottomOpen.open && isBotsOpen(bottomOpen) && bottomOpen.popupOpen, "toggle opens the bottom panel");
assert(isBotsOpen(toggledBots({ ...bottom, placement: "right" })), "right toggles open too");

// Switching placement never leaves a popup open.
assert(!withPlacement({ placement: "popup", open: false, popupOpen: true }, "right").popupOpen, "switch closes popup");
assert(withPlacement({ placement: "popup", open: true, popupOpen: false }, "bottom").placement === "bottom", "switch sets placement");

// Bottom height: about 35% by default, clamped to [160px, 70% of the window].
assert(defaultBottomHeight(1000) === 350, "35% of 1000");
assert(defaultBottomHeight(300) === BOTTOM_MIN_PX, "default never under the minimum");
assert(clampBottomHeight(50, 1000) === BOTTOM_MIN_PX, "clamped up");
assert(clampBottomHeight(900, 1000) === 700, "clamped down to 70%");
assert(parseStoredBottomHeight(null, 1000) === 350, "nothing stored uses the default");
assert(parseStoredBottomHeight("abc", 1000) === 350, "junk uses the default");
assert(parseStoredBottomHeight("500", 1000) === 500, "stored height is kept");
assert(parseStoredBottomHeight("5000", 800) === 560, "stored height is clamped to this window");

console.log("bots-dock tests passed");
