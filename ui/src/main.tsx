import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { App } from "./App";
import "./styles.css";

// Browser-only stand-in so the shell can open outside the desktop app.
// The real runtime replaces this before any script runs.
if (typeof window !== "undefined" && !("__TAURI_INTERNALS__" in window)) {
  let nextCallback = 1;
  const callbacks = new Map<number, { cb: (...args: unknown[]) => void; once: boolean }>();
  Object.defineProperty(window, "__TAURI_INTERNALS__", {
    configurable: true,
    value: {
      invoke: async (cmd: string) => {
        if (cmd === "plugin:event|listen" || cmd === "plugin:event|unlisten" || cmd === "plugin:event|emit") {
          return 0;
        }
        if (cmd === "workspace_snapshot") return { examples: [], suggestedPath: null };
        if (cmd === "load_workspace" || cmd === "save_workspace") return null;
        throw new Error(`unavailable: ${cmd}`);
      },
      convertFileSrc: (path: string) => path,
      transformCallback: (cb: (...args: unknown[]) => void, once = false) => {
        const id = nextCallback++;
        callbacks.set(id, { cb, once });
        return id;
      },
      unregisterCallback: (id: number) => {
        callbacks.delete(id);
      },
      metadata: {
        currentWindow: { label: "main" },
        currentWebview: { label: "main" },
      },
    },
  });
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("missing root");
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
