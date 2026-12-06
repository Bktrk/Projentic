import { invoke } from "@tauri-apps/api/core";
import type { StateStorage } from "zustand/middleware";

let appDataWritesAllowed = false;

export function allowAppDataWrites(on: boolean) {
  appDataWritesAllowed = on;
}

export function appDataWritesAreAllowed() {
  return appDataWritesAllowed;
}

export function desktopRuntime() {
  return typeof window !== "undefined";
}

/** Persist hook. The Rust core splits this into markdown files plus sidecars. */
export const tauriAppStorage: StateStorage = {
  getItem: async () => {
    try {
      const data = await invoke<string | null>("load_workspace");
      return data ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (_name, value) => {
    if (!appDataWritesAllowed) return;
    await invoke("save_workspace", { payload: value });
  },
  removeItem: async () => {},
};
