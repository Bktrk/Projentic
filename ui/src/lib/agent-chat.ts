import type { AgentConnectionInfo, ChatEntry } from "./agent-connection";

export type BotStatus = "idle" | "waiting" | "replied" | "error";

/** "error" if the last send failed, else by who spoke last; empty chat is idle. */
export function deriveBotStatus(entries: readonly ChatEntry[], sendError?: string | null): BotStatus {
  if (sendError) return "error";
  const last = entries[entries.length - 1];
  if (!last) return "idle";
  return last.role === "user" ? "waiting" : "replied";
}

export function latestBotEntry(entries: readonly ChatEntry[]): ChatEntry | null {
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].role === "bot") return entries[i];
  return null;
}

/** The stored pick if that bot still exists, else the first bot, else null. */
export function resolveSelectedId(
  stored: string | null,
  connections: readonly Pick<AgentConnectionInfo, "id">[],
): string | null {
  if (stored && connections.some((c) => c.id === stored)) return stored;
  return connections[0]?.id ?? null;
}

export type KeyLike = {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  isComposing?: boolean;
};

/** Composer keys: Enter or Ctrl/Cmd+Enter sends; Shift+Enter is left alone so it makes a newline. */
export function composerKeyAction(e: KeyLike): "send" | null {
  if (e.key !== "Enter" || e.isComposing) return null;
  if (e.shiftKey && !e.ctrlKey && !e.metaKey) return null;
  return "send";
}

export type TabContext = KeyLike & {
  altKey?: boolean;
  /** The full-page bots view is showing; it has no docked panel to toggle. */
  fullViewActive: boolean;
  /** Focus is in an input, textarea, select, contenteditable or code editor. */
  typingTarget: boolean;
  /** Any dialog is already open. */
  dialogOpen: boolean;
};

/** Plain Tab toggles the docked bots panel, but never while typing, over a dialog, or on the full page. */
export function shouldToggleBotsOnTab(c: TabContext): boolean {
  if (c.key !== "Tab") return false;
  if (c.shiftKey || c.ctrlKey || c.metaKey || c.altKey || c.isComposing) return false;
  return !c.fullViewActive && !c.typingTarget && !c.dialogOpen;
}

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.isContentEditable) return true;
  return !!el.closest?.(".cm-editor, [contenteditable='true']");
}

/** "just now", "5m ago", "3h ago", "2d ago", else the date. */
export function relativeTime(iso: string, nowMs: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((nowMs - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d}d ago`;
  return new Date(t).toLocaleDateString();
}

/** Follow new messages only if the reader is already near the bottom, or just sent one. */
export function shouldStickToBottom(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
  lastIsUser: boolean,
  slackPx = 80,
): boolean {
  return lastIsUser || scrollHeight - (scrollTop + clientHeight) <= slackPx;
}
