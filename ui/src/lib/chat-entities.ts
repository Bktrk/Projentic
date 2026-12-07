import { escapeHtml } from "./render-markdown";

/** Ids the model mints: prefix + the first 8 hex chars of a uuid. */
export const ENTITY_ID_SRC = "(?:t_|g_|n_|cl_)[0-9a-f]{8}";
export const ENTITY_ID_EXACT = new RegExp(`^${ENTITY_ID_SRC}$`, "i");

export type ChatEntityKind = "task" | "group" | "note" | "checklist";

export type ChatEntity = {
  id: string;
  kind: ChatEntityKind;
  title: string;
};

export type ChatEntityCatalog = {
  projectId: string;
  tasks: { id: string; name: string; projectId: string }[];
  groups: { id: string; name: string; projectId: string }[];
  notes: { id: string; title: string; projectId: string }[];
  checklists: { id: string; name: string; projectId: string }[];
};

export function entityKind(id: string): ChatEntityKind | null {
  if (!ENTITY_ID_EXACT.test(id)) return null;
  if (id.toLowerCase().startsWith("cl_")) return "checklist";
  const prefix = id[0]?.toLowerCase();
  if (prefix === "t") return "task";
  if (prefix === "g") return "group";
  if (prefix === "n") return "note";
  return null;
}

/** Resolve an id to its title in the active project. Unknown or off-project ids return null. */
export function resolveChatEntity(id: string, catalog: ChatEntityCatalog): ChatEntity | null {
  const kind = entityKind(id);
  if (!kind || !catalog.projectId) return null;
  const same = (itemId: string) => itemId.toLowerCase() === id.toLowerCase();
  const inProject = <T extends { id: string; projectId: string }>(rows: T[]) =>
    rows.find((row) => same(row.id) && row.projectId === catalog.projectId);
  if (kind === "task") {
    const row = inProject(catalog.tasks);
    return row ? { id: row.id, kind, title: row.name } : null;
  }
  if (kind === "group") {
    const row = inProject(catalog.groups);
    return row ? { id: row.id, kind, title: row.name } : null;
  }
  if (kind === "note") {
    const row = inProject(catalog.notes);
    return row ? { id: row.id, kind, title: row.title || "Untitled note" } : null;
  }
  const row = inProject(catalog.checklists);
  return row ? { id: row.id, kind, title: row.name } : null;
}

/** Same classes as the mention chips in stories. */
export const CHAT_ENTITY_CHIP_CLASS =
  "chat-entity-chip inline-flex max-w-[12rem] min-w-0 align-middle rounded-md bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-secondary/80 hover:text-foreground overflow-hidden text-ellipsis whitespace-nowrap";

export function chatEntityChipHtml(index: number, entity: ChatEntity): string {
  const title = escapeHtml(entity.title);
  const id = escapeHtml(entity.id);
  return `<span data-chat-entity="${index}" title="${id}" class="${CHAT_ENTITY_CHIP_CLASS}">${title}</span>`;
}

export type StampedChatHtml = { html: string; entities: ChatEntity[] };

/**
 * Replace resolved task/group/note/checklist ids in already-rendered markdown
 * HTML with chips. Code spans and bare text match; ids inside <pre> or tags
 * (hrefs) stay as they are. Unknown ids are left alone.
 */
export function stampChatEntities(html: string, catalog: ChatEntityCatalog): StampedChatHtml {
  const entities: ChatEntity[] = [];
  const findId = new RegExp(`\\b(${ENTITY_ID_SRC})\\b`, "gi");
  const codeOpen = '<code class="md-code">';
  let out = "";
  let i = 0;
  const n = html.length;

  const takeUntil = (endTag: string) => {
    const end = html.toLowerCase().indexOf(endTag, i);
    const j = end === -1 ? n : end + endTag.length;
    out += html.slice(i, j);
    i = j;
  };

  const stampId = (raw: string): boolean => {
    const entity = resolveChatEntity(raw, catalog);
    if (!entity) return false;
    const index = entities.length;
    entities.push(entity);
    out += chatEntityChipHtml(index, entity);
    return true;
  };

  while (i < n) {
    const rest = html.slice(i);
    const lower = rest.slice(0, 5).toLowerCase();
    if (lower.startsWith("<pre")) {
      takeUntil("</pre>");
      continue;
    }
    if (lower.startsWith("<a ") || lower === "<a>" || lower.startsWith("<a\t") || lower.startsWith("<a\n")) {
      takeUntil("</a>");
      continue;
    }
    if (rest.toLowerCase().startsWith(codeOpen)) {
      const close = rest.indexOf("</code>");
      if (close !== -1) {
        const inner = rest.slice(codeOpen.length, close);
        if (stampId(inner)) {
          i += close + "</code>".length;
          continue;
        }
      }
    }
    if (html[i] === "<") {
      const end = html.indexOf(">", i);
      const j = end === -1 ? n : end + 1;
      out += html.slice(i, j);
      i = j;
      continue;
    }
    const nextTag = html.indexOf("<", i);
    const end = nextTag === -1 ? n : nextTag;
    const text = html.slice(i, end);
    findId.lastIndex = 0;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = findId.exec(text))) {
      if (m.index > last) out += text.slice(last, m.index);
      if (!stampId(m[1])) out += m[0];
      last = m.index + m[0].length;
    }
    if (last < text.length) out += text.slice(last);
    i = end;
  }

  return { html: out, entities };
}
