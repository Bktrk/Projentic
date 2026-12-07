import { create } from "zustand";

const POPUP_POS_KEY = "projentic.botsPanel.popupPos";

export const POPUP_PAD = 8;

export type PopupPos = { x: number; y: number };

/** Keep the popup fully on screen, with a small margin. If it is larger than the
 *  viewport, pin it to the pad. */
export function clampPopupPos(
  pos: PopupPos,
  size: { w: number; h: number },
  viewport: { w: number; h: number },
  pad = POPUP_PAD,
  padTop = pad,
): PopupPos {
  const maxX = Math.max(pad, viewport.w - size.w - pad);
  const maxY = Math.max(padTop, viewport.h - size.h - pad);
  return {
    x: Math.round(Math.max(pad, Math.min(maxX, pos.x))),
    y: Math.round(Math.max(padTop, Math.min(maxY, pos.y))),
  };
}

/** Centered, then clamped. Used when nothing is stored yet. */
export function defaultPopupPos(
  size: { w: number; h: number },
  viewport: { w: number; h: number },
  padTop = POPUP_PAD,
): PopupPos {
  return clampPopupPos(
    { x: (viewport.w - size.w) / 2, y: (viewport.h - size.h) / 2 },
    size,
    viewport,
    POPUP_PAD,
    padTop,
  );
}

/** Stored `{x,y}` -> a clamped position. Junk or missing values use the default. */
export function parseStoredPopupPos(
  raw: string | null,
  size: { w: number; h: number },
  viewport: { w: number; h: number },
  padTop = POPUP_PAD,
): PopupPos {
  if (!raw) return defaultPopupPos(size, viewport, padTop);
  try {
    const v = JSON.parse(raw) as { x?: unknown; y?: unknown };
    const x = typeof v?.x === "number" && Number.isFinite(v.x) ? v.x : NaN;
    const y = typeof v?.y === "number" && Number.isFinite(v.y) ? v.y : NaN;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return defaultPopupPos(size, viewport, padTop);
    return clampPopupPos({ x, y }, size, viewport, POPUP_PAD, padTop);
  } catch {
    return defaultPopupPos(size, viewport, padTop);
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export function loadPopupPos(
  size: { w: number; h: number },
  viewport: { w: number; h: number },
  padTop = POPUP_PAD,
): PopupPos {
  return parseStoredPopupPos(read(POPUP_POS_KEY), size, viewport, padTop);
}

export function savePopupPos(pos: PopupPos) {
  write(POPUP_POS_KEY, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) }));
}

export type BotsDockState = {
  /** Popup: open state, never restored on launch. */
  popupOpen: boolean;
};

export function isBotsOpen(s: BotsDockState): boolean {
  return s.popupOpen;
}

export function toggledBots(s: BotsDockState): BotsDockState {
  return { ...s, popupOpen: !s.popupOpen };
}

type BotsDockStore = BotsDockState & {
  toggle: () => void;
  closePopup: () => void;
};

export const useBotsDock = create<BotsDockStore>((set, get) => ({
  popupOpen: false,
  toggle: () => set({ popupOpen: !get().popupOpen }),
  closePopup: () => set({ popupOpen: false }),
}));
