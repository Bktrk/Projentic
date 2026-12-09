import { startTransition, useEffect, useState } from "react";

/**
 * Session-only Vivid dark toggle. Default off. Not persisted.
 * Paint is `html[data-vivid="on"]` while Ink is active.
 */
let vivid = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function paintRoot(on: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.vivid = on ? "on" : "off";
}

export function getVivid(): boolean {
  return vivid;
}

export function setVivid(on: boolean): void {
  if (vivid === on) return;
  vivid = on;
  // App paints data-vivid inside a view transition so the swap is one GPU crossfade.
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/stories")) paintRoot(on);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Subscribers re-render as a low-priority transition: React slices the work
 * across frames, so flipping Vivid while the graph is moving never blocks one.
 * Color readers use getVivid() directly, so a render always sees the new value.
 */
export function useVivid(): boolean {
  const [value, setValue] = useState(getVivid);
  useEffect(() => {
    const sync = () => startTransition(() => setValue(getVivid()));
    sync();
    const off = subscribe(sync);
    return () => {
      off();
    };
  }, []);
  return value;
}
