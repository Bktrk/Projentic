import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useProjectTags } from "@/lib/selectors";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { HslColorControl } from "@/components/ui/hsl-color-control";
import { SortableRow, DragHint } from "@/components/ui/sortable-row";
import {
  reorderWithMode,
  type DropTarget,
} from "@/lib/drag-drop";
import { cn } from "@/lib/utils";

interface TagsEditorProps {
  projectId: string;
  compact?: boolean;
  className?: string;
  onCreated?: (tagId: string) => void;
  /** When set, only this tag is shown. */
  focusId?: string | null;
}

export function TagsEditor({
  projectId,
  compact,
  className,
  onCreated,
  focusId = null,
}: TagsEditorProps) {
  const tags = useProjectTags(projectId);
  const createTag = useStore((s) => s.createTag);
  const updateTag = useStore((s) => s.updateTag);
  const deleteTag = useStore((s) => s.deleteTag);
  const reorderTags = useStore((s) => s.reorderTags);
  const [draft, setDraft] = useState("");
  const draftRef = useRef<HTMLInputElement>(null);

  /** Soft-reset mobile keyboard capitalize without remounting (keeps focus loop). */
  const bumpCapitalize = (el: HTMLInputElement | null) => {
    if (!el) return;
    // Toggle autocapitalize + blur/focus — remounting broke Enter → type → Enter.
    el.setAttribute("autocapitalize", "off");
    el.blur();
    requestAnimationFrame(() => {
      el.setAttribute("autocapitalize", "sentences");
      el.focus();
    });
  };
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    const existing = tags.find((t) => t.name === name.toLowerCase());
    if (existing) {
      setDraft("");
      requestAnimationFrame(() => bumpCapitalize(draftRef.current));
      onCreated?.(existing.id);
      return;
    }
    const id = createTag(projectId, name);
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
          placeholder="New tag name"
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
        {tags.length === 0 && (
          <p className="px-2 py-3 text-xs text-muted-foreground">
            No tags yet. Add one above, then assign from any task.
          </p>
        )}
        <ul className="space-y-0.5">
          {tags
            .filter((tag) => !focusId || tag.id === focusId)
            .map((tag) => (
            <SortableRow
              key={tag.id}
              id={tag.id}
              dragId={dragId}
              dropTarget={dropTarget}
              onDragId={setDragId}
              onDropTarget={setDropTarget}
              onReorder={(drag, target, mode) => {
                const ids = tags.map((t) => t.id);
                const m = mode === "after" ? "after" : "before";
                const next = reorderWithMode(ids, drag, target, m);
                if (next) reorderTags(projectId, next);
              }}
            >
              <HslColorControl
                value={tag.color}
                onChange={(hex) => updateTag(tag.id, { color: hex })}
                title={`Color for ${tag.name}`}
              />
              <Input
                size="sm"
                value={tag.name}
                onChange={(e) => updateTag(tag.id, { name: e.target.value })}
                className="min-w-0 flex-1"
                aria-label={`Rename tag ${tag.name}`}
              />
              <IconButton
                type="button"
                title={`Delete ${tag.name}`}
                onClick={() => deleteTag(tag.id)}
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
export { TagsEditorDialog } from "@/components/edit-panels-dialog";
