import { useMemo } from "react";
import { Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { INDEX_KINDS, type IndexKind } from "@/lib/types";
import {
  eventsMentioning,
  formatEventDate,
  indexesMentioning,
  mentionedIndexIds,
} from "@/lib/story-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { EditableName } from "@/components/ui/editable-name";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LinkedText } from "@/components/stories/linked-text";

export function IndexDetail({
  entryId,
  onOpenRelated,
}: {
  entryId: string;
  onOpenRelated?: (id: string) => void;
}) {
  const catalog = useStore((s) => s.storyIndexEntries);
  const allEvents = useStore((s) => s.storyEvents);
  const updateIndexEntry = useStore((s) => s.updateIndexEntry);
  const deleteIndexEntry = useStore((s) => s.deleteIndexEntry);
  const selectIndexEntry = useStore((s) => s.selectIndexEntry);
  const openStoryEvent = useStore((s) => s.openStoryEvent);

  const entry = useMemo(
    () => (catalog ?? []).find((e) => e.id === entryId),
    [catalog, entryId],
  );

  if (!entry) {
    return (
      <p className="py-4 text-sm text-muted-foreground">This entry is gone.</p>
    );
  }

  const others = (catalog ?? []).filter(
    (e) => e.storyId === entry.storyId && e.id !== entry.id,
  );
  const relatedIds = mentionedIndexIds(entry.description, others, entry.id);
  const related = others.filter((e) => relatedIds.includes(e.id));
  const mentionedBy = indexesMentioning(others, entry);
  const appearsIn = eventsMentioning(
    (allEvents ?? []).filter((e) => e.storyId === entry.storyId),
    entry,
  );
  const open = onOpenRelated ?? selectIndexEntry;

  return (
    <div className="space-y-4">
      <Field label="Name">
        <EditableName
          key={entry.id}
          value={entry.name}
          onChange={(e) => updateIndexEntry(entry.id, { name: e.target.value })}
        />
      </Field>
      <Field label="Type">
        <Select
          value={entry.kind}
          onValueChange={(v) =>
            updateIndexEntry(entry.id, { kind: v as IndexKind })
          }
        >
          <SelectTrigger>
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
      </Field>
      <Field label="Description" hint="Type another index name to link it.">
        <Textarea
          rows={6}
          value={entry.description}
          onChange={(e) =>
            updateIndexEntry(entry.id, { description: e.target.value })
          }
          placeholder="What is this, and why does it matter?"
        />
      </Field>
      {entry.description.trim() ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          <LinkedText
            text={entry.description}
            entries={others}
            omitId={entry.id}
            onOpen={open}
          />
        </p>
      ) : null}
      {related.length > 0 && (
        <Field label="Mentioned">
          <div className="flex flex-wrap gap-1">
            {related.map((e) => (
              <button
                key={e.id}
                type="button"
                className="rounded-md bg-secondary px-1.5 py-0.5 text-[11px] hover:bg-secondary/80"
                onClick={() => open(e.id)}
              >
                {e.name}
              </button>
            ))}
          </div>
        </Field>
      )}
      {mentionedBy.length > 0 && (
        <Field label="Mentioned by">
          <div className="flex flex-wrap gap-1">
            {mentionedBy.map((e) => (
              <button
                key={e.id}
                type="button"
                className="rounded-md bg-secondary px-1.5 py-0.5 text-[11px] hover:bg-secondary/80"
                onClick={() => open(e.id)}
              >
                {e.name}
              </button>
            ))}
          </div>
        </Field>
      )}
      {appearsIn.length > 0 && (
        <Field label="Appears in">
          <ul className="space-y-1">
            {appearsIn.map((ev) => {
              const when = formatEventDate(ev);
              return (
              <li key={ev.id} className="text-sm">
                <button
                  type="button"
                  className="text-left font-medium underline-offset-2 hover:underline"
                  onClick={() => openStoryEvent(ev.id)}
                >
                  {ev.name}
                </button>
                {when ? (
                  <span className="ml-2 text-[11px] text-muted-foreground">
                    {when}
                  </span>
                ) : null}
              </li>
              );
            })}
          </ul>
        </Field>
      )}
      <div className="flex justify-end pt-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive"
          onClick={() => {
            deleteIndexEntry(entry.id);
            selectIndexEntry(null);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete
        </Button>
      </div>
    </div>
  );
}
