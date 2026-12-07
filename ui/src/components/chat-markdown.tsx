import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { markdownBodyClassName, openMarkdownHref } from "@/components/markdown";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  CHAT_ENTITY_CHIP_CLASS,
  stampChatEntities,
  type ChatEntity,
  type ChatEntityCatalog,
} from "@/lib/chat-entities";
import { renderMarkdown } from "@/lib/render-markdown";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

function useActiveCatalog(): ChatEntityCatalog {
  const projectId = useStore((s) => s.activeProjectId) ?? "";
  const tasks = useStore((s) => s.tasks);
  const groups = useStore((s) => s.groups);
  const notes = useStore((s) => s.notes);
  const checklists = useStore((s) => s.customChecklists);
  return useMemo(
    () => ({
      projectId,
      tasks,
      groups,
      notes,
      checklists: checklists ?? [],
    }),
    [projectId, tasks, groups, notes, checklists],
  );
}

export function openChatEntity(entity: ChatEntity) {
  const store = useStore.getState();
  if (entity.kind === "task") {
    store.selectTask(entity.id);
    return;
  }
  if (entity.kind === "group") {
    store.openGroupGraph(entity.id);
    return;
  }
  if (entity.kind === "note") {
    store.selectNote(entity.id);
    store.setView("notes");
  }
}

function EntityChip({ entity, onOpen }: { entity: ChatEntity; onOpen?: (entity: ChatEntity) => void }) {
  const clickable = entity.kind !== "checklist" && !!onOpen;
  const label = (
    <MiddleTruncate className="min-w-0" title={entity.id}>
      {entity.title}
    </MiddleTruncate>
  );
  const className = cn(CHAT_ENTITY_CHIP_CLASS, "max-w-full");
  if (!clickable) return <span className={className}>{label}</span>;
  return (
    <button
      type="button"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen(entity);
      }}
    >
      {label}
    </button>
  );
}

/**
 * Chat-only markdown: the shared renderer, then resolved project ids become title chips.
 * Notes and the task description keep using Markdown and are unchanged.
 */
export function ChatMarkdown({
  content,
  className,
  catalog,
}: {
  content: string;
  className?: string;
  /** Tests pass a catalog; the app uses the active project. */
  catalog?: ChatEntityCatalog;
}) {
  const live = useActiveCatalog();
  const used = catalog ?? live;
  const stamped = useMemo(
    () => stampChatEntities(renderMarkdown(content), used),
    [content, used],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const [hosts, setHosts] = useState<{ el: Element; entity: ChatEntity }[]>([]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) {
      setHosts([]);
      return;
    }
    const next = [...root.querySelectorAll("[data-chat-entity]")].flatMap((el) => {
      const entity = stamped.entities[Number(el.getAttribute("data-chat-entity"))];
      return entity ? [{ el, entity }] : [];
    });
    for (const { el } of next) el.textContent = "";
    setHosts(next);
  }, [stamped]);

  const onOpen = catalog ? undefined : openChatEntity;

  return (
    <>
      <div
        ref={rootRef}
        className={cn(markdownBodyClassName, className)}
        dangerouslySetInnerHTML={{ __html: stamped.html }}
        onClick={(e) => {
          const host = (e.target as HTMLElement | null)?.closest?.("[data-chat-entity]");
          if (host && rootRef.current?.contains(host)) {
            const entity = stamped.entities[Number(host.getAttribute("data-chat-entity"))];
            if (entity && onOpen && entity.kind !== "checklist") {
              e.preventDefault();
              e.stopPropagation();
              onOpen(entity);
            }
            return;
          }
          const a = (e.target as HTMLElement | null)?.closest?.("a.md-link");
          if (!(a instanceof HTMLAnchorElement)) return;
          const href = a.getAttribute("href");
          if (!href) return;
          e.preventDefault();
          e.stopPropagation();
          void openMarkdownHref(href);
        }}
      />
      {hosts.map(({ el, entity }, i) =>
        createPortal(<EntityChip key={`${entity.id}-${i}`} entity={entity} onOpen={onOpen} />, el),
      )}
    </>
  );
}
