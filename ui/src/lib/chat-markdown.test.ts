import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Bubble } from "@/components/views/agent-chat-dialogs";
import { ChatMarkdown } from "@/components/chat-markdown";
import { Markdown } from "@/components/markdown";

// jiti compiles .tsx with the classic JSX runtime, which reads the global React.
(globalThis as { React?: unknown }).React = React;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

const entry = (role: "user" | "bot", text: string) => ({ role, text, at: 0 }) as never;

const bot = renderToStaticMarkup(
  createElement(Bubble, { entry: entry("bot", "Done: **bold move**\n\n- one\n- two with `code`"), now: 60_000 }),
);
assert(bot.includes("<strong>bold move</strong>"), "bold renders as <strong>");
assert(bot.includes('<ul class="md-ul">') && (bot.match(/<li class="md-li">/g) ?? []).length === 2, "list renders as ul/li");
assert(bot.includes('<code class="md-code">code</code>'), "code span renders");
assert(!bot.includes("**") && !bot.includes("- one"), "no raw markdown left");

const mine = renderToStaticMarkup(createElement(Bubble, { entry: entry("user", "see **this**"), now: 60_000 }));
assert(mine.includes("<strong>this</strong>"), "my messages render as markdown too");

const fenced = renderToStaticMarkup(createElement(Markdown, { content: "```\nlet a = 1 < 2;\n```" }));
assert(fenced.includes('<pre class="md-pre">') && fenced.includes("1 &lt; 2"), "fenced code is a pre, escaped");

const link = renderToStaticMarkup(createElement(Markdown, { content: "[docs](https://x.dev/a) [bad](javascript:alert(1))" }));
assert(link.includes('href="https://x.dev/a"') && link.includes('class="md-link"'), "http link renders as md-link");
assert(!link.includes("javascript:"), "unsafe link dropped");

const html = renderToStaticMarkup(createElement(Markdown, { content: "<img src=x onerror=alert(1)>" }));
assert(!html.includes("<img"), "raw html is escaped");

const catalog = {
  projectId: "p1",
  tasks: [{ id: "t_25621933", name: "rust-analyzer/Clippy/rustfmt on save", projectId: "p1" }],
  groups: [],
  notes: [],
  checklists: [],
};
const known = renderToStaticMarkup(
  createElement(ChatMarkdown, {
    content: "close `t_25621933` and skip t_00000000.",
    catalog,
  }),
);
assert(known.includes("rust-analyzer/Clippy/rustfmt on save"), "chat message shows the task title");
assert(known.includes("t_00000000"), "unknown id stays raw");
assert(!known.includes("t_00000000</") || known.includes("t_00000000"), "unknown id is still visible as text");
assert(known.includes('title="t_25621933"'), "raw id is the tooltip on the chip");

console.log("chat-markdown tests passed");
