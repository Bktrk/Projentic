import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { eventsForStory } from "@/lib/story-data";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { SortableRow, DragHint } from "@/components/ui/sortable-row";
import { reorderWithMode, type DropTarget } from "@/lib/drag-drop";
import { cn } from "@/lib/utils";

export function EventsEditor({
  storyId,
  compact,
  className,
  onCreated,
}: {
  storyId: string;
  compact?: boolean;
  className?: string;
  onCreated?: (id: string) => void;
}) {
  const all = useStore((s) => s.storyEvents);
  const events = eventsForStory(all, storyId).sort((a, b) => a.order - b.order);
  const createStoryEvent = useStore((s) => s.createStoryEvent);
  const updateStoryEvent = useStore((s) => s.updateStoryEvent);
  const deleteStoryEvent = useStore((s) => s.deleteStoryEvent);
  const reorderStoryEvents = useStore((s) => s.reorderStoryEvents);
  const [draft, setDraft] = useState("");
  const draftRef = useRef<HTMLInputElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const bumpCapitalize = (el: HTMLInputElement | null) => {
    if (!el) return;
    el.setAttribute("autocapitalize", "off");
    el.blur();
    requestAnimationFrame(() => {
      el.setAttribute("autocapitalize", "sentences");
      el.focus();
    });
  };

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    const id = createStoryEvent(storyId, name);
    setDraft("");
    requestAnimationFrame(() => bumpCapitalize(draftRef.current));
    onCreated?.(id);
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex gap-2">
        <Input
          ref={draftRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Event name"
          autoCapitalize="sentences"
          autoCorrect="on"
          autoComplete="off"
          enterKeyHint="done"
          size="sm"
          className="min-w-0 flex-1"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 shrink-0"
          onClick={add}
          disabled={!draft.trim()}
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>

      <Panel className={cn(compact ? "p-1.5" : "p-2")}>
        {events.length === 0 && (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            Name + Enter to add events to the timeline.
          </p>
        )}
        <ul className="space-y-0.5">
          {events.map((ev) => (
            <SortableRow
              key={ev.id}
              id={ev.id}
              dragId={dragId}
              dropTarget={dropTarget}
              onDragId={setDragId}
              onDropTarget={setDropTarget}
              onReorder={(drag, target, mode) => {
                const ids = events.map((e) => e.id);
                const m = mode === "after" ? "after" : "before";
                const next = reorderWithMode(ids, drag, target, m);
                if (next) reorderStoryEvents(storyId, next);
              }}
            >
              <Input
                size="sm"
                value={ev.name}
                onChange={(e) => updateStoryEvent(ev.id, { name: e.target.value })}
                className="min-w-0 flex-1"
                aria-label={`Rename event ${ev.name}`}
              />
              <IconButton
                type="button"
                title={`Delete ${ev.name}`}
                onClick={() => deleteStoryEvent(ev.id)}
              >
                <Trash2 className="text-muted-foreground" />
              </IconButton>
            </SortableRow>
          ))}
        </ul>
        <DragHint active={dragId != null} />
      </Panel>
    </div>
  );
}
