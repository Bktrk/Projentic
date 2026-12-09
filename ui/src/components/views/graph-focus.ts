import { useSyncExternalStore } from "react";

/**
 * Which project box the graph camera is focused on.
 * Null is the all-projects overview. View-local — not the active project,
 * so switching focus does not reload layout, pins, or z-order.
 */
let focusedProjectId: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function getGraphFocus(): string | null {
  return focusedProjectId;
}

export function setGraphFocus(id: string | null) {
  if (focusedProjectId === id) return;
  focusedProjectId = id;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGraphFocus(): string | null {
  return useSyncExternalStore(subscribe, getGraphFocus, getGraphFocus);
}

/** 1 when this project stays on screen, 0 when a different project is focused. */
export function graphFocusTarget(
  projectId: string | null | undefined,
  focusId: string | null,
): number {
  if (!focusId || !projectId) return 1;
  return projectId === focusId ? 1 : 0;
}
