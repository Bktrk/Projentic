import {
  isBotsOpen,
  clampPopupPos,
  defaultPopupPos,
  parseStoredPopupPos,
  POPUP_PAD,
  toggledBots,
  type BotsDockState,
} from "./bots-dock";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

// Tab / top-bar button flips the popup. It is closed on launch even if it was open last time.
const closed: BotsDockState = { popupOpen: false };
assert(!isBotsOpen(closed), "closed on launch");
const opened = toggledBots(closed);
assert(opened.popupOpen && isBotsOpen(opened), "toggle opens the popup");
assert(!isBotsOpen(toggledBots(opened)), "Tab again closes the popup");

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
