import { create } from "zustand";

const OPEN_KEY = "projentic.botsPanel.open";

/** Stored value -> open. Anything but "1" (including nothing stored) is closed. */
export function parseStoredOpen(raw: string | null): boolean {
  return raw === "1";
}

function readOpen(): boolean {
  try {
    return parseStoredOpen(localStorage.getItem(OPEN_KEY));
  } catch {
    return false;
  }
}

function writeOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    /* storage unavailable */
  }
}

/** Docked bots panel open state. Survives view switches and restarts. */
export const useBotsDock = create<{ open: boolean; toggle: () => void }>((set, get) => ({
  open: readOpen(),
  toggle: () => {
    const open = !get().open;
    writeOpen(open);
    set({ open });
  },
}));
