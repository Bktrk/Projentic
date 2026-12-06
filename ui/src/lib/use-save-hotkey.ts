import { useEffect, useRef } from "react";
import { saveAllLoadedProjects } from "@/lib/save-as";
import { suppressWatchReloads } from "@/lib/watched-file";
import { toast } from "sonner";

function isSaveChord(e: KeyboardEvent): boolean {
  if (!(e.ctrlKey || e.metaKey)) return false;
  if (e.shiftKey || e.altKey) return false;
  return e.code === "KeyS" || e.key === "s" || e.key === "S";
}

/** Ctrl/Cmd+S → overwrite bound outlines only; toast, no dialogs / remounts. */
export function useSaveHotkey() {
  const busy = useRef(false);

  useEffect(() => {
    const blockBrowserSave = (e: KeyboardEvent) => {
      if (!isSaveChord(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSaveChord(e)) return;
      blockBrowserSave(e);
      if (busy.current) return;
      busy.current = true;
      suppressWatchReloads();
      void saveAllLoadedProjects()
        .then(({ saved, unbound }) => {
          if (saved === 0 && unbound === 0) {
            toast.message("Nothing to save");
            return;
          }
          if (saved === 0) {
            toast.message(
              unbound === 1
                ? "No bound file — use Export to choose a location"
                : `No bound files — ${unbound} projects need Export first`,
            );
            return;
          }
          if (unbound > 0) {
            toast.success(
              `Saved ${saved} · ${unbound} unbound skipped (Export to bind)`,
            );
            return;
          }
          toast.success(
            saved === 1
              ? "Saved markdown outline"
              : `Saved ${saved} markdown outlines`,
          );
        })
        .catch((err) => {
          if (err instanceof Error && err.message.includes("cancelled")) return;
          toast.error(err instanceof Error ? err.message : "Could not save");
        })
        .finally(() => {
          busy.current = false;
        });
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", blockBrowserSave, true);
    document.addEventListener("keydown", blockBrowserSave, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", blockBrowserSave, true);
      document.removeEventListener("keydown", blockBrowserSave, true);
    };
  }, []);
}
