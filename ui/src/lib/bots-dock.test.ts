import {
  BOTTOM_MIN_PX,
  clampBottomHeight,
  defaultBottomHeight,
  isBotsOpen,
  clampPopupPos,
  defaultPopupPos,
  parseStoredBottomHeight,
  parseStoredPlacement,
  parseStoredPopupPos,
  POPUP_PAD,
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


// Popup position: stays on screen, defaults to centered, stored values are clamped.
const size = { w: 200, h: 100 };
const view = { w: 1000, h: 800 };
assert(clampPopupPos({ x: -40, y: -10 }, size, view).x === POPUP_PAD, "clamped up from the left");
assert(clampPopupPos({ x: -40, y: -10 }, size, view).y === POPUP_PAD, "clamped up from the top");
assert(clampPopupPos({ x: 900, y: 750 }, size, view).x === 1000 - 200 - POPUP_PAD, "clamped in from the right");
assert(clampPopupPos({ x: 900, y: 750 }, size, view).y === 800 - 100 - POPUP_PAD, "clamped in from the bottom");
assert(clampPopupPos({ x: 100, y: 80 }, size, view).x === 100 && clampPopupPos({ x: 100, y: 80 }, size, view).y === 80, "on-screen pos is kept");
const mid = defaultPopupPos(size, view);
assert(mid.x === Math.round((1000 - 200) / 2) && mid.y === Math.round((800 - 100) / 2), "default is centered");
const huge = clampPopupPos({ x: 0, y: 0 }, { w: 2000, h: 2000 }, view);
assert(huge.x === POPUP_PAD && huge.y === POPUP_PAD, "oversized window pins to the pad");
assert(parseStoredPopupPos(null, size, view).x === mid.x, "nothing stored uses the default");
assert(parseStoredPopupPos("nope", size, view).y === mid.y, "junk uses the default");
assert(parseStoredPopupPos('{"x":120,"y":60}', size, view).x === 120, "stored pos is kept");
assert(parseStoredPopupPos('{"x":9000,"y":60}', size, view).x === 1000 - 200 - POPUP_PAD, "stored pos is clamped to this window");
assert(parseStoredPopupPos('{"x":"1","y":2}', size, view).x === mid.x, "non-numeric stored pos uses the default");

assert(clampPopupPos({ x: 100, y: 0 }, size, view, POPUP_PAD, 48).y === 48, "padTop keeps the window below the top overlay");
assert(clampPopupPos({ x: 100, y: 80 }, size, view, POPUP_PAD, 48).y === 80, "pos already below padTop is kept");

console.log("bots-dock tests passed");
