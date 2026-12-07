import { renderMarkdown } from "./render-markdown";
import {
  entityKind,
  resolveChatEntity,
  stampChatEntities,
  type ChatEntityCatalog,
} from "./chat-entities";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

const catalog: ChatEntityCatalog = {
  projectId: "p1",
  tasks: [
    { id: "t_25621933", name: "rust-analyzer/Clippy/rustfmt on save", projectId: "p1" },
    { id: "t_d2867672", name: "store agent context on disk", projectId: "p2" },
  ],
  groups: [{ id: "g_aaaaaaaa", name: "Learning path", projectId: "p1" }],
  notes: [{ id: "n_bbbbbbbb", title: "Session notes", projectId: "p1" }],
  checklists: [{ id: "cl_cccccccc", name: "Ship checklist", projectId: "p1" }],
};

assert(entityKind("t_25621933") === "task", "t_ is a task");
assert(entityKind("g_aaaaaaaa") === "group", "g_ is a group");
assert(entityKind("n_bbbbbbbb") === "note", "n_ is a note");
assert(entityKind("cl_cccccccc") === "checklist", "cl_ is a checklist");
assert(entityKind("t_2562193") === null, "short id is not an id");
assert(entityKind("t_256219339") === null, "long id is not an id");
assert(entityKind("x_25621933") === null, "unknown prefix is not an id");

const task = resolveChatEntity("t_25621933", catalog);
assert(task?.title === "rust-analyzer/Clippy/rustfmt on save", "known task resolves");
assert(resolveChatEntity("t_00000000", catalog) === null, "unknown task stays unresolved");
assert(resolveChatEntity("t_d2867672", catalog) === null, "other-project task stays unresolved");
assert(resolveChatEntity("g_aaaaaaaa", catalog)?.title === "Learning path", "group resolves");
assert(resolveChatEntity("n_bbbbbbbb", catalog)?.title === "Session notes", "note resolves");
assert(resolveChatEntity("cl_cccccccc", catalog)?.title === "Ship checklist", "checklist resolves");

const msg = stampChatEntities(
  renderMarkdown("close `t_25621933` (already done). skip t_00000000 and t_d2867672."),
  catalog,
);
assert(msg.html.includes("rust-analyzer/Clippy/rustfmt on save"), "known code-span id renders the title");
assert(msg.html.includes('title="t_25621933"'), "raw id is the tooltip");
assert(!msg.html.includes("<code") || !msg.html.includes("t_25621933</code>"), "resolved code span is no longer a code span");
assert(msg.html.includes("t_00000000"), "unknown id stays raw");
assert(msg.html.includes("t_d2867672"), "off-project id stays raw");
assert(msg.entities.length === 1 && msg.entities[0].kind === "task", "only the in-project task is stamped");

const bare = stampChatEntities(renderMarkdown("start with t_25621933 then done."), catalog);
assert(bare.html.includes("rust-analyzer/Clippy/rustfmt on save"), "bare id renders the title");
assert(!bare.html.includes("t_25621933") || bare.html.includes('title="t_25621933"'), "bare raw id only remains as the tooltip");

const fenced = stampChatEntities(renderMarkdown("```\nt_25621933\n```"), catalog);
assert(fenced.html.includes("<pre") && fenced.html.includes("t_25621933"), "id inside a fence stays raw");
assert(fenced.entities.length === 0, "fenced id is not a chip");

const link = stampChatEntities(renderMarkdown("[x](https://x.dev/t_25621933)"), catalog);
assert(link.html.includes("https://x.dev/t_25621933"), "id in a href stays in the href");
assert(link.entities.length === 0, "href id is not a chip");

const unsafe = stampChatEntities(
  renderMarkdown("`t_25621933`"),
  { ...catalog, tasks: [{ id: "t_25621933", name: '<img src=x onerror=alert(1)>', projectId: "p1" }] },
);
assert(!unsafe.html.includes("<img"), "title html is escaped");
assert(unsafe.html.includes("&lt;img"), "escaped title is visible");

console.log("chat-entities tests passed");
