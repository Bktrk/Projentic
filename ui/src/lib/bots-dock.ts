import { create } from "zustand";

const OPEN_KEY = "projentic.botsPanel.open";
const PLACEMENT_KEY = "projentic.botsPanel.placement";
const BOTTOM_HEIGHT_KEY = "projentic.botsPanel.bottomHeight";

export type BotsPlacement = "popup" | "bottom" | "right";

export const BOTS_PLACEMENT_OPTIONS = [
  { value: "popup", label: "Popup" },
  { value: "bottom", label: "Bottom panel" },
  { value: "right", label: "Right side" },
] as const;

/** Stored value -> open. Anything but "1" (including nothing stored) is closed. */
export function parseStoredOpen(raw: string | null): boolean {
  return raw === "1";
}

/** Stored value -> placement. Anything unknown is the default, popup. */
export function parseStoredPlacement(raw: string | null): BotsPlacement {
  return raw === "bottom" || raw === "right" ? raw : "popup";
}

export const BOTTOM_MIN_PX = 160;
export const BOTTOM_MAX_FRACTION = 0.7;
export const BOTTOM_DEFAULT_FRACTION = 0.35;

export function defaultBottomHeight(windowHeight: number): number {
  return clampBottomHeight(windowHeight * BOTTOM_DEFAULT_FRACTION, windowHeight);
}

export function clampBottomHeight(height: number, windowHeight: number): number {
  const max = Math.max(BOTTOM_MIN_PX, windowHeight * BOTTOM_MAX_FRACTION);
  return Math.round(Math.max(BOTTOM_MIN_PX, Math.min(max, height)));
}

/** Stored px -> height for this window; unreadable values give the default. */
export function parseStoredBottomHeight(raw: string | null, windowHeight: number): number {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n > 0
    ? clampBottomHeight(n, windowHeight)
    : defaultBottomHeight(windowHeight);
}

export function loadBottomHeight(): number {
  try {
    return parseStoredBottomHeight(localStorage.getItem(BOTTOM_HEIGHT_KEY), window.innerHeight);
  } catch {
    return defaultBottomHeight(window.innerHeight);
  }
}

export function saveBottomHeight(px: number) {
  write(BOTTOM_HEIGHT_KEY, String(Math.round(px)));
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

export type BotsDockState = {
  placement: BotsPlacement;
  /** Right and bottom docks: open state, kept across restarts. */
  open: boolean;
  /** Popup: open state, never restored on launch. */
  popupOpen: boolean;
};

/** Is the panel showing, in whichever placement is chosen? */
export function isBotsOpen(s: BotsDockState): boolean {
  return s.placement === "popup" ? s.popupOpen : s.open;
}

/** Tab / top-bar button: flips the chosen placement's open state. */
export function toggledBots(s: BotsDockState): BotsDockState {
  return s.placement === "popup" ? { ...s, popupOpen: !s.popupOpen } : { ...s, open: !s.open };
}

/** Changing placement closes the popup so it never opens by surprise. */
export function withPlacement(s: BotsDockState, placement: BotsPlacement): BotsDockState {
  return { ...s, placement, popupOpen: false };
}

type BotsDockStore = BotsDockState & {
  toggle: () => void;
  closePopup: () => void;
  setPlacement: (placement: BotsPlacement) => void;
};

export const useBotsDock = create<BotsDockStore>((set, get) => ({
  placement: parseStoredPlacement(read(PLACEMENT_KEY)),
  open: parseStoredOpen(read(OPEN_KEY)),
  popupOpen: false,
  toggle: () => {
    const next = toggledBots(get());
    if (next.open !== get().open) write(OPEN_KEY, next.open ? "1" : "0");
    set({ open: next.open, popupOpen: next.popupOpen });
  },
  closePopup: () => set({ popupOpen: false }),
  setPlacement: (placement) => {
    write(PLACEMENT_KEY, placement);
    set(withPlacement(get(), placement));
  },
}));
