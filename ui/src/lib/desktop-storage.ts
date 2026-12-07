import { invoke } from "@tauri-apps/api/core";
import type { StateStorage } from "zustand/middleware";

const SAVE_DEBOUNCE_MS = 300;

let appDataWritesAllowed = false;
let pendingPayload: string | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saveChain: Promise<void> = Promise.resolve();

export function allowAppDataWrites(on: boolean) {
  appDataWritesAllowed = on;
  if (!on) dropPendingSave();
}

export function appDataWritesAreAllowed() {
  return appDataWritesAllowed;
}

export function desktopRuntime() {
  return typeof window !== "undefined";
}

function dropPendingSave() {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  pendingPayload = null;
}

function scheduleSave() {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void flushPendingSave();
  }, SAVE_DEBOUNCE_MS);
}

function flushPendingSave(): Promise<void> {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const payload = pendingPayload;
  pendingPayload = null;
  if (payload === null || !appDataWritesAllowed) return saveChain;
  saveChain = saveChain
    .catch(() => {})
    .then(() => {
      if (!appDataWritesAllowed) return;
      return invoke("save_workspace", { payload });
    })
    .then(() => {});
  return saveChain;
}

/** Persist hook. The Rust core splits this into markdown files plus sidecars. */
export const tauriAppStorage: StateStorage = {
  getItem: async () => {
    dropPendingSave();
    try {
      const data = await invoke<string | null>("load_workspace");
      return data ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (_name, value) => {
    if (!appDataWritesAllowed) return;
    pendingPayload = value;
    scheduleSave();
  },
  removeItem: async () => {},
};

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    void flushPendingSave();
  });
  window.addEventListener("pagehide", () => {
    void flushPendingSave();
  });
  void import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) =>
      getCurrentWindow().onCloseRequested(async () => {
        // Never let a failed or stuck save keep the window open.
        await Promise.race([
          flushPendingSave().catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      }),
    )
    .catch(() => {});
}
