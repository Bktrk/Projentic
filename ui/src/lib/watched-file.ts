/**
 * The Rust directory watcher is the disk signal. This module keeps the old
 * call sites: dirty vs clean, the collide prompt, and the save echo window.
 * It does not poll or open a second OS watch.
 */

export type OutsideChangePrompt = {
  path: string;
  data: unknown;
  diskHash: string;
  gen: number;
  kind: "clean-reload" | "collide";
};

type Listener = (prompt: OutsideChangePrompt | null) => void;

const SAVE_IGNORE_MS = 800;

let memoryDirty = false;
let applyingFromDisk = false;
let ignoreUntil = 0;
let applyGen = 0;
const listeners = new Set<Listener>();
const watched = new Set<string>();
let collidePending: { gen: number; path: string; diskHash: string } | null = null;
const dismissed = new Set<string>();

export function normalizeFsPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function emit(prompt: OutsideChangePrompt | null) {
  listeners.forEach((fn) => fn(prompt));
}

export function subscribeOutsideChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getWatchedFilePaths(): string[] {
  return [...watched];
}

export function getWatchedFilePath(): string | null {
  const first = watched.values().next();
  return first.done ? null : first.value;
}

export function hasWatchedFiles(): boolean {
  return watched.size > 0;
}

export function getApplyGen(): number {
  return applyGen;
}

export function bumpApplyGen(): number {
  applyGen += 1;
  collidePending = null;
  return applyGen;
}

export function getCollidePending(): typeof collidePending {
  return collidePending;
}

export function isWatchedMemoryDirty(): boolean {
  return memoryDirty;
}

export function markWatchedMemoryClean(): void {
  memoryDirty = false;
}

export function markWatchedMemoryDirty(): void {
  if (!watched.size) return;
  if (applyingFromDisk) return;
  memoryDirty = true;
}

export function beginApplyingFromDisk(): void {
  applyingFromDisk = true;
}

export function endApplyingFromDisk(): void {
  applyingFromDisk = false;
  memoryDirty = false;
}

export function suppressWatchReloads(ms = SAVE_IGNORE_MS): void {
  ignoreUntil = Math.max(ignoreUntil, Date.now() + ms);
}

export async function hashText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function acceptBaseline(_path: string, _diskHash: string): void {}

export function dismissOutsideChange(diskHash: string, path?: string) {
  dismissed.add(`${normalizeFsPath(path ?? "")}:${diskHash}`);
  collidePending = null;
}

export function clearDismissedOutsideChange() {
  dismissed.clear();
}

export async function noteWatchedFileSaved(path: string): Promise<void> {
  watched.add(normalizeFsPath(path));
  markWatchedMemoryClean();
  suppressWatchReloads();
}

export async function prepareWatchedFileSave(path: string, _content?: string): Promise<void> {
  watched.add(normalizeFsPath(path));
  suppressWatchReloads();
  markWatchedMemoryClean();
}

export async function watchOpenedFile(path: string): Promise<void> {
  if (path.trim()) watched.add(normalizeFsPath(path));
}

export async function unwatchOpenedFile(path: string): Promise<void> {
  watched.delete(normalizeFsPath(path));
}

export async function syncWatchedFilePaths(paths: string[]): Promise<void> {
  watched.clear();
  for (const path of paths) {
    if (path.trim()) watched.add(normalizeFsPath(path));
  }
}

export async function restoreWatchedPaths(paths: string[]): Promise<void> {
  await syncWatchedFilePaths(paths);
}

/** Rust settled event. Own saves inside the echo window are ignored. */
export function considerSettledPath(path: string): "ignore" | "reload" | "prompt" {
  if (!path || Date.now() < ignoreUntil || applyingFromDisk) return "ignore";
  const diskHash = `${normalizeFsPath(path)}:${Date.now()}`;
  if (dismissed.has(`${normalizeFsPath(path)}:${diskHash}`)) return "ignore";
  if (!memoryDirty) return "reload";
  const prompt: OutsideChangePrompt = {
    path,
    data: null,
    diskHash,
    gen: applyGen,
    kind: "collide",
  };
  collidePending = { gen: applyGen, path, diskHash };
  emit(prompt);
  return "prompt";
}
