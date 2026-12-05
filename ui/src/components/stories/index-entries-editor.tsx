import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { INDEX_KINDS, type IndexKind } from "@/lib/types";
import { indexForStory, kindLabel } from "@/lib/story-data";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { SortableRow, DragHint } from "@/components/ui/sortable-row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { reorderWithMode, type DropTarget } from "@/lib/drag-drop";
import { cn } from "@/lib/utils";

export function IndexEntriesEditor({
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
  const all = useStore((s) => s.storyIndexEntries);
  const entries = indexForStory(all, storyId);
  const createIndexEntry = useStore((s) => s.createIndexEntry);
  const updateIndexEntry = useStore((s) => s.updateIndexEntry);
  const deleteIndexEntry = useStore((s) => s.deleteIndexEntry);
  const reorderIndexEntries = useStore((s) => s.reorderIndexEntries);
  const [draft, setDraft] = useState("");
  const [kind, setKind] = useState<IndexKind>("place");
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
    const existing = entries.find(
      (e) => e.name.toLowerCase() === name.toLowerCase() && e.kind === kind,
    );
    if (existing) {
      setDraft("");
      requestAnimationFrame(() => bumpCapitalize(draftRef.current));
      onCreated?.(existing.id);
      return;
    }
    const id = createIndexEntry(storyId, name, kind);
    setDraft("");
    requestAnimationFrame(() => bumpCapitalize(draftRef.current));
    onCreated?.(id);
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap gap-2">
        <Input
          ref={draftRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Entry name"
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
        <Select value={kind} onValueChange={(v) => setKind(v as IndexKind)}>
          <SelectTrigger className="h-8 w-[9.5rem] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {INDEX_KINDS.map((k) => (
              <SelectItem key={k.id} value={k.id}>
                {k.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
        {entries.length === 0 && (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            Type a name, pick a type, press Enter.
          </p>
        )}
        <ul className="space-y-0.5">
          {entries.map((entry) => (
            <SortableRow
              key={entry.id}
              id={entry.id}
              dragId={dragId}
              dropTarget={dropTarget}
              onDragId={setDragId}
              onDropTarget={setDropTarget}
              onReorder={(drag, target, mode) => {
                const ids = entries.map((e) => e.id);
                const m = mode === "after" ? "after" : "before";
                const next = reorderWithMode(ids, drag, target, m);
                if (next) reorderIndexEntries(storyId, next);
              }}
            >
              <Input
                size="sm"
                value={entry.name}
                onChange={(e) =>
                  updateIndexEntry(entry.id, { name: e.target.value })
                }
                className="min-w-0 flex-1"
                aria-label={`Rename ${entry.name}`}
              />
              <Select
                value={entry.kind}
                onValueChange={(v) =>
                  updateIndexEntry(entry.id, { kind: v as IndexKind })
                }
              >
                <SelectTrigger className="h-8 w-[8.5rem] shrink-0 text-xs">
                  <SelectValue placeholder={kindLabel(entry.kind)} />
                </SelectTrigger>
                <SelectContent>
                  {INDEX_KINDS.map((k) => (
                    <SelectItem key={k.id} value={k.id}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <IconButton
                type="button"
                title={`Delete ${entry.name}`}
                onClick={() => deleteIndexEntry(entry.id)}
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
