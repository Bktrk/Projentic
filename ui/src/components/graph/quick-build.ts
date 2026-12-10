import { isTypingTarget } from "@/lib/agent-chat";
import { applyDependsOnKeepUtilize } from "@/lib/deps";
import { useStore } from "@/lib/store";

export const QUICK_POP_MS = 160;

export type QuickBuildRel =
  | "dependsOn"
  | "utilize"
  | "mayUtilize"
  | "neededBy";

export const QUICK_BUILD_RELS: {
  kind: QuickBuildRel;
  label: string;
  num: string;
}[] = [
  { kind: "dependsOn", label: "Depends on", num: "1" },
  { kind: "utilize", label: "Utilizes", num: "2" },
  { kind: "mayUtilize", label: "May utilize", num: "3" },
  { kind: "neededBy", label: "Needed by", num: "4" },
];

/** Last process the user added a step to. Lives for the session. */
let lastUsedGroupId: string | null = null;

export function getLastUsedGroupId(): string | null {
  return lastUsedGroupId;
}

export function setLastUsedGroupId(id: string) {
  lastUsedGroupId = id;
}

export function clampPopupPos(
  x: number,
  y: number,
  width: number,
  height: number,
  pad = 8,
): { left: number; top: number } {
  const vw = typeof window === "undefined" ? width : window.innerWidth;
  const vh = typeof window === "undefined" ? height : window.innerHeight;
  const maxX = Math.max(pad, vw - width - pad);
  const maxY = Math.max(pad, vh - height - pad);
  return {
    left: Math.min(Math.max(pad, x), maxX),
    top: Math.min(Math.max(pad, y), maxY),
  };
}

/**
 * Place a popup beside the cursor at (x, y). It opens down and to the right
 * of the cursor, but flips above / left of the cursor when it would not fit
 * below / right. The result is always clamped so every edge keeps `pad`
 * inside the viewport.
 */
export function placePopupAtCursor(
  x: number,
  y: number,
  width: number,
  height: number,
  pad = 16,
  gap = 8,
): { left: number; top: number } {
  const vw = typeof window === "undefined" ? width : window.innerWidth;
  const vh = typeof window === "undefined" ? height : window.innerHeight;
  let left = x + gap;
  if (left + width > vw - pad && x - gap - width >= pad) left = x - gap - width;
  let top = y + gap;
  if (top + height > vh - pad && y - gap - height >= pad) top = y - gap - height;
  return clampPopupPos(left, top, width, height, pad);
}

export function isSpaceKey(e: KeyboardEvent): boolean {
  return e.code === "Space" || e.key === " " || e.key === "Spacebar";
}

/** True when Space should not open quick build. */
export function isQuickBuildBlocked(target: EventTarget | null): boolean {
  if (isTypingTarget(target)) return true;
  if (document.querySelector("[data-quick-build]")) return true;
  if (document.querySelector("[data-bots-popup]")) return true;
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return true;
  if (document.querySelector("[data-radix-popper-content-wrapper]")) return true;
  if (document.querySelector('[role="menu"]')) return true;
  return false;
}

export function eventInQuickBuild(e: Event): boolean {
  const t = e.target;
  if (!(t instanceof Element)) return false;
  return !!t.closest(
    "[data-quick-build], [data-radix-popper-content-wrapper]",
  );
}

export function pickDefaultGroupId(
  groupIds: string[],
  preferred?: string | null,
): string {
  if (preferred && groupIds.includes(preferred)) return preferred;
  const last = lastUsedGroupId;
  if (last && groupIds.includes(last)) return last;
  return groupIds[0] ?? "";
}

/**
 * Same link writes as `toggleRelationship` in task-relationships-editor
 * (`updateTask` on dependsOn / utilize / mayUtilize / neededBy).
 */
export function applyQuickBuildLink(
  kind: QuickBuildRel,
  selectedId: string,
  newId: string,
) {
  const { tasks, updateTask } = useStore.getState();
  const selected = tasks.find((t) => t.id === selectedId);
  const created = tasks.find((t) => t.id === newId);
  if (!selected || !created) return;

  if (kind === "neededBy") {
    const { dependsOnIds, utilizeIds } = applyDependsOnKeepUtilize(
      selected.dependsOnIds ?? [],
      [newId],
      selected.id,
      tasks,
      selected.utilizeIds ?? [],
    );
    const mayUtilizeIds = (selected.mayUtilizeIds ?? []).filter(
      (id) => !dependsOnIds.includes(id) && !utilizeIds.includes(id),
    );
    updateTask(selected.id, { dependsOnIds, utilizeIds, mayUtilizeIds });
    return;
  }

  if (kind === "dependsOn") {
    const { dependsOnIds, utilizeIds } = applyDependsOnKeepUtilize(
      created.dependsOnIds ?? [],
      [selectedId],
      created.id,
      tasks,
      created.utilizeIds ?? [],
    );
    const mayUtilizeIds = (created.mayUtilizeIds ?? []).filter(
      (id) => !dependsOnIds.includes(id) && !utilizeIds.includes(id),
    );
    updateTask(created.id, { dependsOnIds, utilizeIds, mayUtilizeIds });
    return;
  }

  if (kind === "utilize") {
    if ((created.dependsOnIds ?? []).includes(selectedId)) return;
    const utilizeIds = [
      ...new Set([...(created.utilizeIds ?? []), selectedId]),
    ];
    const mayUtilizeIds = (created.mayUtilizeIds ?? []).filter(
      (id) => id !== selectedId,
    );
    updateTask(created.id, { utilizeIds, mayUtilizeIds });
    return;
  }

  const solid = new Set([
    ...(created.dependsOnIds ?? []),
    ...(created.utilizeIds ?? []),
  ]);
  if (solid.has(selectedId)) return;
  const mayUtilizeIds = [
    ...new Set([...(created.mayUtilizeIds ?? []), selectedId]),
  ];
  const utilizeIds = (created.utilizeIds ?? []).filter(
    (id) => id !== selectedId,
  );
  updateTask(created.id, { mayUtilizeIds, utilizeIds });
}
