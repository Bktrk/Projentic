import {
  useEffect,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { cn } from "./utils";

export type DropMode = "before" | "after" | "into";

export type DropTarget = {
  id: string;
  mode: DropMode;
};

/** Shared visual tokens for every reorderable row */
export const DRAG_STYLES = {
  row: "flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors",
  rowHover: "hover:bg-secondary/50",
  source: "opacity-50",
  target: "bg-primary/10 ring-1 ring-primary/40",
  targetSoft: "bg-primary/10 ring-1 ring-primary/30",
  line: "mx-1 h-0.5 shrink-0 rounded-full bg-primary",
  handle:
    "cursor-grab touch-none text-muted-foreground active:cursor-grabbing shrink-0",
} as const;

export function dropModeFromEvent(
  e: { clientY: number },
  el: HTMLElement,
  allowInto = false,
): DropMode {
  const rect = el.getBoundingClientRect();
  const ratio = (e.clientY - rect.top) / Math.max(rect.height, 1);
  if (allowInto) {
    if (ratio < 0.25) return "before";
    if (ratio > 0.75) return "after";
    return "into";
  }
  return ratio < 0.5 ? "before" : "after";
}

/** Insert dragId relative to targetId in ordered list */
export function reorderWithMode(
  ids: string[],
  dragId: string,
  targetId: string,
  mode: "before" | "after",
): string[] | null {
  if (!ids.includes(dragId) || !ids.includes(targetId) || dragId === targetId) {
    return null;
  }
  const next = ids.filter((id) => id !== dragId);
  let ti = next.indexOf(targetId);
  if (mode === "after") ti += 1;
  next.splice(ti, 0, dragId);
  return next;
}

export function dragSourceClass(isSource: boolean) {
  return isSource ? DRAG_STYLES.source : undefined;
}

export function dropTargetClass(isTarget: boolean, mode?: DropMode | null) {
  if (!isTarget) return undefined;
  if (mode === "into") return DRAG_STYLES.target;
  return DRAG_STYLES.targetSoft;
}

export function dropIndicatorClassName() {
  return DRAG_STYLES.line;
}

export function cnDropRow(
  isSource: boolean,
  isTarget: boolean,
  mode?: DropMode | null,
  ...rest: (string | undefined | false | null)[]
) {
  return cn(
    DRAG_STYLES.row,
    !isSource && !isTarget && DRAG_STYLES.rowHover,
    dragSourceClass(isSource),
    dropTargetClass(isTarget, mode),
    ...rest,
  );
}

export function gripHandleClassName(...rest: (string | undefined | false | null)[]) {
  return cn(DRAG_STYLES.handle, ...rest);
}

export type PointerHit = {
  zone: "row" | "col" | "day" | "rel" | "group" | "list";
  id: string;
  mode?: DropMode;
  el: HTMLElement;
};

export type PointerDropDetail = {
  ids: string[];
  hit: PointerHit | null;
  clientX: number;
  clientY: number;
};

const BP_DROP = "bp-pointer-drop";

let dragSession: {
  ids: string[];
  kind: string;
  x: number;
  y: number;
  /** Movement threshold already satisfied before the session started. */
  committed: boolean;
} | null = null;
const dragSubs = new Set<(ids: string[]) => void>();
const hoverSubs = new Set<(hit: PointerHit | null) => void>();
let hoverHit: PointerHit | null = null;

function sameHover(a: PointerHit | null, b: PointerHit | null) {
  return a?.zone === b?.zone && a?.id === b?.id && a?.mode === b?.mode;
}

let paintedDrop: HTMLElement | null = null;

function paintDrop(hit: PointerHit | null) {
  const el = hit?.el ?? null;
  if (paintedDrop && paintedDrop !== el) {
    delete paintedDrop.dataset.dropOver;
    delete paintedDrop.dataset.dropMode;
  }
  paintedDrop = el;
  if (!el) return;
  el.dataset.dropOver = "";
  if (hit?.mode) el.dataset.dropMode = hit.mode;
  else delete el.dataset.dropMode;
}

function setHover(hit: PointerHit | null) {
  if (sameHover(hoverHit, hit)) return;
  hoverHit = hit;
  paintDrop(hit);
  hoverSubs.forEach((fn) => fn(hit));
}

export function pointerDragIds(): string[] {
  return dragSession?.ids ?? [];
}

export function beginPointerDrag(
  ids: string[],
  kind = "task",
  x = 0,
  y = 0,
  committed = false,
) {
  if (!ids.length) return;
  dragSession = { ids, kind, x, y, committed };
  if (kind !== "kanban") dragSubs.forEach((fn) => fn(ids));
}

export function endPointerDrag() {
  dragSession = null;
  setHover(null);
  document.querySelectorAll("[data-drag-source]").forEach((el) => {
    el.removeAttribute("data-drag-source");
  });
  dragSubs.forEach((fn) => fn([]));
}

export function subscribePointerHover(fn: (hit: PointerHit | null) => void) {
  hoverSubs.add(fn);
  fn(hoverHit);
  return () => {
    hoverSubs.delete(fn);
  };
}

/** Current drop hover while a pointer-drag is active. Shared by every list. */
export function usePointerDropHover(): PointerHit | null {
  const [hit, setHit] = useState<PointerHit | null>(hoverHit);
  useEffect(() => subscribePointerHover(setHit), []);
  return hit;
}

export function subscribePointerDrag(fn: (ids: string[]) => void) {
  dragSubs.add(fn);
  return () => {
    dragSubs.delete(fn);
  };
}

export function hitPointerDrop(
  clientX: number,
  clientY: number,
  excludeId?: string,
): PointerHit | null {
  const stack = document.elementsFromPoint(clientX, clientY);
  for (const node of stack) {
    if (!(node instanceof Element)) continue;
    const row = node.closest("[data-drop-id]") as HTMLElement | null;
    if (row?.dataset.dropId) {
      const id = row.dataset.dropId;
      if (id && id !== excludeId) {
        const allowInto = row.dataset.dropInto === "1";
        return {
          zone: "row",
          id,
          mode: dropModeFromEvent({ clientY }, row, allowInto),
          el: row,
        };
      }
    }
    const col = node.closest("[data-drop-col]") as HTMLElement | null;
    if (col?.dataset.dropCol) {
      return { zone: "col", id: col.dataset.dropCol, el: col };
    }
    const day = node.closest("[data-drop-day]") as HTMLElement | null;
    if (day?.dataset.dropDay) {
      return { zone: "day", id: day.dataset.dropDay, el: day };
    }
    const rel = node.closest("[data-drop-rel]") as HTMLElement | null;
    if (rel?.dataset.dropRel) {
      return { zone: "rel", id: rel.dataset.dropRel, el: rel };
    }
    const group = node.closest("[data-drop-group]") as HTMLElement | null;
    if (group?.dataset.dropGroup) {
      return { zone: "group", id: group.dataset.dropGroup, el: group };
    }
    const list = node.closest("[data-drop-list]") as HTMLElement | null;
    if (list) {
      return { zone: "list", id: list.dataset.dropList || "list", el: list };
    }
  }
  return null;
}

function onDocPointerMove(e: PointerEvent) {
  if (!dragSession) {
    if (hoverHit) setHover(null);
    return;
  }
  if (dragSession.kind === "kanban") return;
  const exclude = dragSession.ids.length === 1 ? dragSession.ids[0] : undefined;
  setHover(hitPointerDrop(e.clientX, e.clientY, exclude));
}

function onDocPointerUp(e: PointerEvent) {
  if (!dragSession) return;
  const ids = dragSession.ids;
  const dx = e.clientX - dragSession.x;
  const dy = e.clientY - dragSession.y;
  const exclude = ids.length === 1 ? ids[0] : undefined;
  const moved =
    dragSession.committed || dx * dx + dy * dy > 64;
  endPointerDrag();
  if (!moved || !ids.length) return;
  const hit = hitPointerDrop(e.clientX, e.clientY, exclude);
  window.dispatchEvent(
    new CustomEvent<PointerDropDetail>(BP_DROP, {
      detail: { ids, hit, clientX: e.clientX, clientY: e.clientY },
    }),
  );
}

if (typeof window !== "undefined") {
  window.addEventListener("pointermove", onDocPointerMove, true);
  window.addEventListener("pointerup", onDocPointerUp, true);
  window.addEventListener("pointercancel", () => endPointerDrag(), true);
}

export function onPointerDrop(
  fn: (detail: PointerDropDetail) => void,
): () => void {
  const handler = (e: Event) => {
    const ce = e as CustomEvent<PointerDropDetail>;
    if (ce.detail) fn(ce.detail);
  };
  window.addEventListener(BP_DROP, handler);
  return () => window.removeEventListener(BP_DROP, handler);
}

export function startGripDrag(
  e: ReactPointerEvent,
  ids: string[],
  kind = "task",
  committed = false,
) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  beginPointerDrag(ids, kind, e.clientX, e.clientY, committed);
  try {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
}

