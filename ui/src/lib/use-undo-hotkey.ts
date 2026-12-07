import { useEffect } from "react";
import { toast } from "sonner";
import { redo, undo } from "@/lib/history";

/** Text fields keep their own native undo. */
export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  return !!(target as Element).closest(
    'input, textarea, select, [contenteditable=""], [contenteditable="true"], .cm-editor',
  );
}

export function undoChord(e: KeyboardEvent): "undo" | "redo" | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (e.code === "KeyZ") return e.shiftKey ? "redo" : "undo";
  if (e.code === "KeyY" && !e.shiftKey) return "redo";
  return null;
}

/** Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo, for project data outside text fields. */
export function useUndoHotkey() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const chord = undoChord(e);
      if (!chord || isTextEditingTarget(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const label = chord === "undo" ? undo() : redo();
      if (label) toast.message(`${chord === "undo" ? "Undid" : "Redid"}: ${label}`);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
