/**
 * Stand-in for the desktop runtime so the shell can open in a plain browser.
 * The real runtime is already on `window` before any script runs; this file
 * does nothing in that case. Import it before the store so workspace load
 * does not throw.
 */

type ChatRole = "user" | "bot";

type BrowserChatEntry = {
  id: string;
  role: ChatRole;
  at: string;
  text: string;
};

const BROWSER_BOT = {
  id: "bot_ruks",
  name: "Ruks",
  webhookHost: "hooks.grok.bot",
  chatPath: "/routine",
};

const BROWSER_CHAT: BrowserChatEntry[] = [
  {
    id: "c_quad",
    role: "user",
    at: "2026-12-08T15:10:00.000Z",
    text: "The stamp reads on the triangle, but coverage is hard to judge. Can we switch the proof surface to a quad before any more chrome?",
  },
  {
    id: "c_order",
    role: "bot",
    at: "2026-12-08T15:12:00.000Z",
    text: "Keep the CPU buffer and the upload path. Swap in a textured quad next, then enter and leave edit before the egui strip. Brush settings wait until the preview shows the same pixels.",
  },
  {
    id: "c_forks",
    role: "user",
    at: "2026-12-08T15:14:00.000Z",
    text: "What about the open forks on Engine direction?",
  },
  {
    id: "c_lean",
    role: "bot",
    at: "2026-12-08T15:15:00.000Z",
    text: "Leave them parked. The lean path is still position and UV, a CPU stamp, then upload on the in-flight fence. Pick a fork only when that slice is boring to test.",
  },
];

let browserShell = false;

function installBrowserShell() {
  if (typeof window === "undefined") return;
  if ("__TAURI_INTERNALS__" in window) return;
  browserShell = true;
  let nextCallback = 1;
  const callbacks = new Map<number, { cb: (...args: unknown[]) => void; once: boolean }>();
  Object.defineProperty(window, "__TAURI_INTERNALS__", {
    configurable: true,
    value: {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        if (
          cmd === "plugin:event|listen" ||
          cmd === "plugin:event|unlisten" ||
          cmd === "plugin:event|emit" ||
          cmd === "plugin:event|emit_to"
        ) {
          return 0;
        }
        if (cmd === "workspace_snapshot") return { examples: [], suggestedPath: null };
        if (cmd === "load_workspace" || cmd === "save_workspace" || cmd === "workspace_directory") {
          return null;
        }
        if (cmd === "agent_connections_list") return [BROWSER_BOT];
        if (cmd === "agent_chat_read") return BROWSER_CHAT;
        if (cmd === "agent_send_message") {
          return {
            id: `c_${Date.now()}`,
            role: "user" as const,
            at: new Date().toISOString(),
            text: String(args?.text ?? ""),
          };
        }
        if (cmd === "agent_connect") {
          const name = String(args?.name ?? "").trim() || BROWSER_BOT.name;
          return { ...BROWSER_BOT, name };
        }
        if (
          cmd === "agent_disconnect" ||
          cmd === "agent_send_job" ||
          cmd === "agent_compress_chat" ||
          cmd === "reports_watch" ||
          cmd === "reports_mark_sent" ||
          cmd === "open_external_url" ||
          cmd === "write_text_file"
        ) {
          return null;
        }
        if (cmd === "reports_read") return { path: "", project: "", reports: [] };
        if (cmd === "reports_add") return null;
        if (cmd === "pick_open_files" || cmd === "pick_save_path" || cmd === "read_text_file") {
          return null;
        }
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

installBrowserShell();

/** True only when this module installed the stand-in. The desktop app leaves it false. */
export function isBrowserShell(): boolean {
  return browserShell;
}
