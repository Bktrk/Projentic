import { invoke } from "@tauri-apps/api/core";
import { parseSaveText } from "./save-io";

export type LocalSaveResult = "tauri";
export type LocalOpenResult<T> =
  | { ok: true; data: T; method: "tauri"; filename?: string }
  | { ok: false; reason: "cancelled" | "invalid" | "unsupported" | "too-large" };

async function pickOpen(multiple: boolean): Promise<string[]> {
  try {
    const picked = await invoke<string[] | null>("pick_open_files", { multiple });
    return picked ?? [];
  } catch {
    return [];
  }
}

/** No-op in the desktop app. The old shell calls this on startup; web hosts register a worker. */
export async function registerLocalServiceWorker(): Promise<boolean> {
  const tauri =
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);
  if (tauri) return false;
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  try {
    await navigator.serviceWorker.register("/sw-local.js", { scope: "/" });
    return true;
  } catch {
    return false;
  }
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

export async function writeTextAtPath(path: string, content: string): Promise<void> {
  await invoke("write_text_file", { path, content });
}

export async function saveTextLocal(
  suggestedName: string,
  content: string,
): Promise<{ method: LocalSaveResult; path?: string }> {
  let path: string | null = null;
  try {
    path = await invoke<string | null>("pick_save_path", { suggestedName });
  } catch {
    path = null;
  }
  if (!path) return { method: "tauri" };
  await writeTextAtPath(path, content);
  return { method: "tauri", path };
}

export async function openTextLocal(): Promise<LocalOpenResult<string>> {
  const paths = await pickOpen(false);
  const path = paths[0];
  if (!path) return { ok: false, reason: "cancelled" };
  try {
    const data = await readTextFile(path);
    return { ok: true, data, method: "tauri", filename: path };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export async function openOutlineLocal<T = unknown>(): Promise<LocalOpenResult<T>> {
  const paths = await pickOpen(false);
  const path = paths[0];
  if (!path) return { ok: false, reason: "cancelled" };
  return readOutline<T>(path);
}

export async function openOutlineLocalMany<T = unknown>(): Promise<
  | { ok: true; items: { data: T; filename?: string }[] }
  | { ok: false; reason: "cancelled" | "invalid" }
> {
  const paths = await pickOpen(true);
  if (paths.length === 0) return { ok: false, reason: "cancelled" };
  const items: { data: T; filename?: string }[] = [];
  for (const path of paths) {
    const opened = await readOutline<T>(path);
    if (!opened.ok) continue;
    items.push({ data: opened.data, filename: path });
  }
  if (items.length === 0) return { ok: false, reason: "invalid" };
  return { ok: true, items };
}

async function readOutline<T>(path: string): Promise<LocalOpenResult<T>> {
  try {
    const text = await readTextFile(path);
    const parsed = parseSaveText(text);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };
    return { ok: true, data: parsed.data as T, method: "tauri", filename: path };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
