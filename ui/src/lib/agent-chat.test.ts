/**
 * Agent chat pure-logic tests (status, Tab guard, composer keys). Run with `npm test` from ui/.
 */
import {
  composerKeyAction,
  deriveBotStatus,
  latestBotEntry,
  relativeTime,
  resolveSelectedId,
  isTypingTarget,
  shouldToggleBotsOnTab,
  shouldStickToBottom,
  type TabContext,
} from "./agent-chat";
import type { ChatEntry } from "./agent-connection";
import { parseStoredOpen } from "./bots-dock";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} vs ${String(b)}`);
}

const e = (role: "user" | "bot", n: number): ChatEntry => ({
  id: `m_${n}`,
  role,
  at: "2026-12-07T01:40:00Z",
  text: `t${n}`,
});

// status
eq(deriveBotStatus([]), "idle", "empty chat is idle");
eq(deriveBotStatus([e("user", 1)]), "waiting", "last is user");
eq(deriveBotStatus([e("user", 1), e("bot", 2)]), "replied", "last is bot");
eq(deriveBotStatus([e("user", 1), e("bot", 2), e("user", 3)]), "waiting", "user spoke again");
eq(deriveBotStatus([e("bot", 1)], "boom"), "error", "send error wins");
eq(deriveBotStatus([], "boom"), "error", "send error wins on empty chat");
eq(deriveBotStatus([e("bot", 1)], ""), "replied", "empty error string is no error");

// latest bot entry
eq(latestBotEntry([e("user", 1)]), null, "no bot entry");
eq(latestBotEntry([e("bot", 1), e("user", 2), e("bot", 3), e("user", 4)])?.id, "m_3", "latest bot entry");

// selection
const conns = [{ id: "c_a" }, { id: "c_b" }];
eq(resolveSelectedId("c_b", conns), "c_b", "keeps valid pick");
eq(resolveSelectedId("c_gone", conns), "c_a", "stale pick falls back to first");
eq(resolveSelectedId(null, conns), "c_a", "no pick falls back to first");
eq(resolveSelectedId("c_a", []), null, "no bots");

// composer keys
eq(composerKeyAction({ key: "Enter" }), "send", "enter sends");
eq(composerKeyAction({ key: "Enter", ctrlKey: true }), "send", "ctrl+enter sends");
eq(composerKeyAction({ key: "Enter", metaKey: true }), "send", "cmd+enter sends");
eq(composerKeyAction({ key: "Enter", shiftKey: true }), null, "shift+enter is a newline");
eq(composerKeyAction({ key: "Enter", isComposing: true }), null, "IME composing is left alone");
eq(composerKeyAction({ key: "a" }), null, "other keys ignored");

// Tab guard
const base: TabContext = {
  key: "Tab",
  fullViewActive: false,
  typingTarget: false,
  dialogOpen: false,
};
assert(shouldToggleBotsOnTab(base), "plain Tab toggles in any main view");
assert(!shouldToggleBotsOnTab({ ...base, fullViewActive: true }), "full bots page has no dock");
assert(!shouldToggleBotsOnTab({ ...base, typingTarget: true }), "not while typing");
assert(!shouldToggleBotsOnTab({ ...base, dialogOpen: true }), "not over a dialog");
assert(!shouldToggleBotsOnTab({ ...base, isComposing: true }), "not while composing");
assert(!shouldToggleBotsOnTab({ ...base, shiftKey: true }), "shift+Tab untouched");
assert(!shouldToggleBotsOnTab({ ...base, ctrlKey: true }), "ctrl+Tab untouched");
assert(!shouldToggleBotsOnTab({ ...base, metaKey: true }), "meta+Tab untouched");
assert(!shouldToggleBotsOnTab({ ...base, altKey: true }), "alt+Tab untouched");
assert(!shouldToggleBotsOnTab({ ...base, key: "Enter" }), "only Tab");

// typing target: input, textarea, select, contenteditable and the code editor all count
const el = (tagName: string, extra: Record<string, unknown> = {}) =>
  ({ tagName, isContentEditable: false, closest: () => null, ...extra }) as unknown as EventTarget;
assert(isTypingTarget(el("INPUT")), "input is typing");
assert(isTypingTarget(el("TEXTAREA")), "textarea is typing");
assert(isTypingTarget(el("SELECT")), "select is typing");
assert(isTypingTarget(el("DIV", { isContentEditable: true })), "contenteditable is typing");
assert(isTypingTarget(el("DIV", { closest: () => ({}) })), "code editor is typing");
assert(!isTypingTarget(el("BUTTON")), "button is not typing");
assert(!isTypingTarget(null), "no target is not typing");

// dock open state: only "1" is open
assert(parseStoredOpen("1"), "stored 1 is open");
assert(!parseStoredOpen("0"), "stored 0 is closed");
assert(!parseStoredOpen(null), "nothing stored is closed");
assert(!parseStoredOpen("true"), "junk is closed");

// relative time
const now = Date.parse("2026-12-07T02:00:00Z");
eq(relativeTime("2026-12-07T01:59:50Z", now), "just now", "seconds");
eq(relativeTime("2026-12-07T01:55:00Z", now), "5m ago", "minutes");
eq(relativeTime("2026-12-07T00:00:00Z", now), "2h ago", "hours");
eq(relativeTime("2026-12-05T02:00:00Z", now), "2d ago", "days");
eq(relativeTime("2026-12-07T02:05:00Z", now), "just now", "future clamps");
eq(relativeTime("garbage", now), "", "bad date");

// stick to bottom
assert(shouldStickToBottom(920, 100, 1000, false), "near bottom follows");
assert(!shouldStickToBottom(100, 100, 1000, false), "scrolled up stays");
assert(shouldStickToBottom(100, 100, 1000, true), "own message always follows");

console.log("agent-chat tests passed");
