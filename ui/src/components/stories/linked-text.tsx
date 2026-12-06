import type { KeyboardEvent, ReactNode } from "react";
import { findMentionHits } from "@/lib/story-data";
import { cn } from "@/lib/utils";

export function LinkedText({
  text,
  entries,
  omitId,
  onOpen,
  className,
}: {
  text: string;
  entries: Array<{ id: string; name: string }>;
  omitId?: string;
  onOpen: (id: string) => void;
  className?: string;
}) {
  const hits = findMentionHits(text, entries, omitId);
  if (hits.length === 0) {
    return <span className={className}>{text}</span>;
  }
  const parts: ReactNode[] = [];
  let cursor = 0;
  hits.forEach((h, i) => {
    if (h.start > cursor) {
      parts.push(<span key={`t${i}`}>{text.slice(cursor, h.start)}</span>);
    }
    parts.push(
      <span
        key={`l${i}-${h.id}`}
        role="link"
        tabIndex={0}
        className="cursor-pointer rounded-sm text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(h.id);
        }}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onOpen(h.id);
          }
        }}
      >
        {h.name}
      </span>,
    );
    cursor = h.end;
  });
  if (cursor < text.length) {
    parts.push(<span key="tail">{text.slice(cursor)}</span>);
  }
  return <span className={className}>{parts}</span>;
}

export function MentionChips({
  ids,
  entries,
  onOpen,
  className,
}: {
  ids: string[];
  entries: Array<{ id: string; name: string }>;
  onOpen?: (id: string) => void;
  className?: string;
}) {
  const chips = ids
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is { id: string; name: string } => !!e);
  if (chips.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {chips.map((e) =>
        onOpen ? (
          <button
            key={e.id}
            type="button"
            className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
            onClick={(ev) => {
              ev.stopPropagation();
              onOpen(e.id);
            }}
          >
            {e.name}
          </button>
        ) : (
          <span
            key={e.id}
            className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground"
          >
            {e.name}
          </span>
        ),
      )}
    </div>
  );
}
