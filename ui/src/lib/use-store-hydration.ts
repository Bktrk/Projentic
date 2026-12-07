import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { isOutlineJsonPath } from "@/lib/save-io";
import { restoreWatchedPaths } from "@/lib/watched-file";
import { setHistoryEnabled } from "@/lib/history";

/**
 * Gate UI on zustand rehydrate only — never on file-watch setup.
 * Waiting for plugin-fs watch made the shell sit on "Loading…" for a long
 * time (and StrictMode cleanup used to cancel/restart that wait).
 */
export function useStoreHydration() {
  const [hydrated, setHydrated] = useState(() =>
    typeof window !== "undefined" ? useStore.persist.hasHydrated() : false,
  );

  useEffect(() => {
    let cancelled = false;

    const finish = () => {
      if (cancelled) return;
      // Paint immediately — do not await watches.
      // Writes stay off until the shell has seeded or confirmed a saved workspace.
      setHydrated(true);
      // Undo history starts after the saved workspace is in, never at load.
      setHistoryEnabled(true);

      const state = useStore.getState();
      // Restore watches for every bound outline MD (not only active).
      const bound = state.projects
        .map((p) => p.sourcePath?.trim() ?? "")
        .filter((p) => p.length > 0 && !isOutlineJsonPath(p));
      void restoreWatchedPaths(bound);
    };

    // Safety net if persist never settles (was effectively the only paint path
    // when watch hung; keep short).
    const safety = window.setTimeout(finish, 1500);

    const onDone = () => {
      window.clearTimeout(safety);
      finish();
    };

    if (useStore.persist.hasHydrated()) {
      onDone();
      return () => {
        cancelled = true;
        window.clearTimeout(safety);
      };
    }

    const unsub = useStore.persist.onFinishHydration(() => {
      onDone();
    });

    try {
      const result = useStore.persist.rehydrate();
      if (result && typeof (result as Promise<void>).then === "function") {
        void (result as Promise<void>).then(
          () => {
            /* onFinishHydration handles finish */
          },
          () => onDone(),
        );
      }
    } catch {
      onDone();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(safety);
      unsub();
      // Do NOT stopWatchingFile here — StrictMode remount would tear down the
      // watch every time and race the next restore.
    };
  }, []);

  return hydrated;
}
