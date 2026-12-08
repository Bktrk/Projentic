import { useEffect, useMemo, useState } from "react";
import { NotebookPen, Plus, Sparkles, Trash2, ChevronDown, Download, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  useLayerGroups,
  useLayerNotes,
  useLayerTags,
  useLayerTasks,
} from "@/lib/selectors";
import { summarizeNote } from "@/lib/ai-helpers";
import { openTextLocal, saveTextLocal } from "@/lib/local-files";
import {
  markdownToNote,
  noteToMarkdown,
  resolveNoteLinksInProject,
  safeMarkdownStem,
  titleFromMarkdownFilename,
} from "@/lib/markdown-io";
import { importTextFailMessage } from "@/lib/save-io";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarkdownSurface } from "@/components/markdown-surface";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { groupColor } from "@/lib/types";
import { formatDate, cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export function NotesView({ search = "" }: { search?: string }) {
  const projectId = useStore((s) => s.activeProjectId);
  const notes = useLayerNotes();
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const tags = useLayerTags();
  const selectedId = useStore((s) => s.selectedNoteId);
  const selectNote = useStore((s) => s.selectNote);
  const createNote = useStore((s) => s.createNote);
  const createTag = useStore((s) => s.createTag);
  const updateNote = useStore((s) => s.updateNote);
  const deleteNote = useStore((s) => s.deleteNote);

  const [summary, setSummary] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mdBusy, setMdBusy] = useState(false);

  const exportNoteMd = async () => {
    if (!note) return;
    setMdBusy(true);
    try {
      await saveTextLocal(
        `${safeMarkdownStem(note.title)}.md`,
        noteToMarkdown(
          note.title,
          note.content,
          {
            taskIds: note.taskIds,
            groupIds: note.groupIds,
            tagIds: note.tagIds,
          },
          {
            groups: groups.map((g) => ({ id: g.id, name: g.name })),
            tasks: tasks.map((t) => ({ id: t.id, name: t.name })),
            tags: tags.map((t) => ({ id: t.id, name: t.name })),
          },
        ),
      );
      toast.success("Note exported");
    } catch (err) {
      if (err instanceof Error && String(err).includes("cancelled")) return;
      toast.error(err instanceof Error ? err.message : "Could not export");
    } finally {
      setMdBusy(false);
    }
  };

  const importNoteMd = async () => {
    if (!projectId) return;
    setMdBusy(true);
    try {
      const result = await openTextLocal();
      if (!result.ok) {
        const msg = importTextFailMessage(result.reason);
        if (msg) toast.error(msg);
        return;
      }
      const fallback = titleFromMarkdownFilename(result.filename ?? "imported-note");
      const parsed = markdownToNote(result.data, fallback);
      const links = resolveNoteLinksInProject(
        {
          taskIds: parsed.taskIds,
          groupIds: parsed.groupIds,
          tagIds: parsed.tagIds,
        },
        {
          groups: groups.map((g) => ({ id: g.id, name: g.name })),
          tasks: tasks.map((t) => ({ id: t.id, name: t.name })),
          tags: tags.map((t) => ({ id: t.id, name: t.name })),
        },
        (name) => createTag(projectId, name),
      );
      const id = createNote(projectId, parsed.title);
      updateNote(id, {
        title: parsed.title,
        content: parsed.content,
        taskIds: links.taskIds,
        groupIds: links.groupIds,
        tagIds: links.tagIds,
      });
      selectNote(id);
      setSummary(null);
      toast.success("Note imported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import");
    } finally {
      setMdBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q),
    );
  }, [notes, q]);

  const note =
    filtered.find((n) => n.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (note && note.id !== selectedId) {
      selectNote(note.id);
    }
  }, [note, selectedId, selectNote]);

  if (!projectId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Select a project
      </div>
    );
  }

  return (
    <div className="flex flex-1 overflow-hidden">
      <div className="flex w-full max-w-[16rem] flex-col border-r border-border sm:w-64">
        <div className="flex items-center justify-between gap-1 border-b border-border px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">
            {filtered.length} notes
          </span>
          <div className="flex items-center gap-0.5">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Import markdown"
              disabled={mdBusy}
              onClick={() => void importNoteMd()}
            >
              <Upload className="h-4 w-4" />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => createNote(projectId)}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5">
          {filtered.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
              <NotebookPen className="h-6 w-6 text-muted-foreground/50" />
              <p className="text-xs text-muted-foreground">No notes yet</p>
              <Button size="sm" onClick={() => createNote(projectId)}>
                New note
              </Button>
            </div>
          )}
          {filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                selectNote(n.id);
                setSummary(null);
              }}
              className={cn(
                "mb-0.5 w-full rounded-lg px-2.5 py-2 text-left transition-colors",
                note?.id === n.id
                  ? "bg-secondary"
                  : "hover:bg-secondary/50",
              )}
            >
              <MiddleTruncate className="note-title text-sm font-medium">{n.title}</MiddleTruncate>
              <p className="truncate text-[11px] text-muted-foreground">
                {formatDate(n.updatedAt)}
              </p>
            </button>
          ))}
        </div>
      </div>

      {note ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
            <Input
              value={note.title}
              onChange={(e) => updateNote(note.id, { title: e.target.value })}
              className="note-title h-8 min-w-0 flex-1 border-transparent bg-transparent font-semibold focus-visible:border-border focus-visible:bg-card"
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={mdBusy}
              onClick={() => void exportNoteMd()}
            >
              <Download className="h-3.5 w-3.5" />
              Export .md
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setSummary(summarizeNote(note.content))}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Summarize
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Delete note"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-4 w-4 text-muted-foreground" />
            </Button>
          </div>

          {summary && (
            <div className="border-b border-border bg-card px-4 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Summary: </span>
              {summary}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3 sm:p-4">
            <MarkdownSurface
              documentKey={note.id}
              value={note.content}
              onChange={(content) => updateNote(note.id, { content })}
              placeholder="Click to write in Markdown…"
              minHeight="min-h-[min(60vh,480px)]"
            />
          </div>

          <div className="border-t border-border px-3 py-2">
            <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Linked
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {!(note.taskIds?.length || note.groupIds?.length || note.tagIds?.length) && (
                <span className="text-xs text-muted-foreground">
                  None linked
                </span>
              )}
              {(note.groupIds ?? []).map((id) => {
                const g = groups.find((x) => x.id === id);
                return (
                  <button
                    key={`g-${id}`}
                    type="button"
                    title="Unlink group"
                    onClick={() => {
                      updateNote(note.id, {
                        groupIds: (note.groupIds ?? []).filter((x) => x !== id),
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/60 px-2 py-0.5 text-[11px] text-foreground transition-colors hover:bg-secondary"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background: g
                          ? groupColor(g.id, groups)
                          : "var(--muted-foreground)",
                      }}
                    />
                    {g?.name ?? id}
                    <span className="text-muted-foreground">×</span>
                  </button>
                );
              })}
              {(note.tagIds ?? []).map((id) => {
                const tag = tags.find((x) => x.id === id);
                return (
                  <button
                    key={`tag-${id}`}
                    type="button"
                    title="Unlink tag"
                    onClick={() => {
                      updateNote(note.id, {
                        tagIds: (note.tagIds ?? []).filter((x) => x !== id),
                      });
                    }}
                    className="rounded-full border px-2 py-0.5 text-[11px] transition-opacity hover:opacity-80"
                    style={{
                      borderColor: tag ? `${tag.color}55` : undefined,
                      backgroundColor: tag ? `${tag.color}22` : undefined,
                      color: tag?.color,
                    }}
                  >
                    {tag?.name ?? id}
                    <span className="ml-1 opacity-70">×</span>
                  </button>
                );
              })}
              {(note.taskIds ?? []).map((id) => {
                const t = tasks.find((x) => x.id === id);
                return (
                  <button
                    key={`t-${id}`}
                    type="button"
                    title="Unlink task"
                    onClick={() => {
                      updateNote(note.id, {
                        taskIds: note.taskIds.filter((x) => x !== id),
                      });
                    }}
                    className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] text-foreground transition-colors hover:bg-primary/20"
                  >
                    {t?.name ?? id}
                    <span className="ml-1 text-muted-foreground">×</span>
                  </button>
                );
              })}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 gap-1 text-[11px]"
                    disabled={
                      tasks.length === 0 &&
                      groups.length === 0 &&
                      tags.length === 0
                    }
                  >
                    Link…
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 p-0">
                  <div className="max-h-64 overflow-y-auto">
                    {groups.length > 0 && (
                      <div className="border-b border-border p-1.5">
                        <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Groups
                        </div>
                        <ul className="space-y-0.5">
                          {[...groups]
                            .sort((a, b) => a.order - b.order)
                            .map((g) => {
                              const on = (note.groupIds ?? []).includes(g.id);
                              return (
                                <li key={g.id}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const groupIds = on
                                        ? (note.groupIds ?? []).filter(
                                            (x) => x !== g.id,
                                          )
                                        : [...(note.groupIds ?? []), g.id];
                                      updateNote(note.id, { groupIds });
                                    }}
                                    className={cn(
                                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                                      on
                                        ? "bg-primary/15 text-foreground"
                                        : "hover:bg-secondary text-foreground",
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px]",
                                        on
                                          ? "border-primary bg-primary text-primary-foreground"
                                          : "border-border",
                                      )}
                                    >
                                      {on ? "✓" : ""}
                                    </span>
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{
                                        background: groupColor(g.id, groups),
                                      }}
                                    />
                                    <MiddleTruncate className="min-w-0">
                                      {g.name}
                                    </MiddleTruncate>
                                  </button>
                                </li>
                              );
                            })}
                        </ul>
                      </div>
                    )}
                    {tags.length > 0 && (
                      <div className="border-b border-border p-1.5">
                        <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Tags
                        </div>
                        <ul className="space-y-0.5">
                          {tags.map((tag) => {
                            const on = (note.tagIds ?? []).includes(tag.id);
                            return (
                              <li key={tag.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tagIds = on
                                      ? (note.tagIds ?? []).filter(
                                          (x) => x !== tag.id,
                                        )
                                      : [...(note.tagIds ?? []), tag.id];
                                    // Tasks already covered by a linked tag drop off the note.
                                    const covered = new Set(tagIds);
                                    const taskIds = (note.taskIds ?? []).filter(
                                      (tid) => {
                                        const task = tasks.find(
                                          (x) => x.id === tid,
                                        );
                                        if (!task) return true;
                                        return !task.tagIds.some((x) =>
                                          covered.has(x),
                                        );
                                      },
                                    );
                                    updateNote(note.id, { tagIds, taskIds });
                                  }}
                                  className={cn(
                                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                                    on
                                      ? "bg-primary/15 text-foreground"
                                      : "hover:bg-secondary text-foreground",
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px]",
                                      on
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-border",
                                    )}
                                  >
                                    {on ? "✓" : ""}
                                  </span>
                                  <span
                                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                                    style={{ background: tag.color }}
                                  />
                                  <MiddleTruncate className="min-w-0">
                                    {tag.name}
                                  </MiddleTruncate>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    <div className="p-1.5">
                      <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Tasks
                      </div>
                      {(() => {
                        const groupOrder = [...groups].sort(
                          (a, b) => a.order - b.order,
                        );
                        const linkedTagIds = new Set(note.tagIds ?? []);
                        const coveredByLinkedTag = (t: (typeof tasks)[number]) =>
                          linkedTagIds.size > 0 &&
                          t.tagIds.some((id) => linkedTagIds.has(id));
                        const byGroup = new Map<string, typeof tasks>();
                        for (const g of groupOrder) byGroup.set(g.id, []);
                        const ungrouped: typeof tasks = [];
                        for (const t of [...tasks]
                          .filter((t) => !coveredByLinkedTag(t))
                          .sort((a, b) => a.name.localeCompare(b.name))) {
                          if (byGroup.has(t.groupId))
                            byGroup.get(t.groupId)!.push(t);
                          else ungrouped.push(t);
                        }
                        const sections = [
                          ...groupOrder.map((g) => ({
                            id: g.id,
                            name: g.name,
                            list: byGroup.get(g.id) ?? [],
                          })),
                          ...(ungrouped.length
                            ? [
                                {
                                  id: "__none",
                                  name: "No task group",
                                  list: ungrouped,
                                },
                              ]
                            : []),
                        ].filter((s) => s.list.length > 0);

                        if (sections.length === 0) {
                          return (
                            <p className="px-2 py-2 text-xs text-muted-foreground">
                              No tasks in this project
                            </p>
                          );
                        }

                        return sections.map((sec) => (
                          <div key={sec.id} className="mb-2 last:mb-0">
                            <div className="sticky top-0 z-[1] flex items-center gap-1.5 bg-popover px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{
                                  background: groupColor(sec.id, groups),
                                }}
                              />
                              {sec.name}
                            </div>
                            <ul className="space-y-0.5">
                              {sec.list.map((t) => {
                                const on = note.taskIds.includes(t.id);
                                return (
                                  <li key={t.id}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const taskIds = on
                                          ? note.taskIds.filter(
                                              (x) => x !== t.id,
                                            )
                                          : [...note.taskIds, t.id];
                                        updateNote(note.id, { taskIds });
                                      }}
                                      className={cn(
                                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                                        on
                                          ? "bg-primary/15 text-foreground"
                                          : "hover:bg-secondary text-foreground",
                                      )}
                                    >
                                      <span
                                        className={cn(
                                          "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px]",
                                          on
                                            ? "border-primary bg-primary text-primary-foreground"
                                            : "border-border",
                                        )}
                                      >
                                        {on ? "✓" : ""}
                                      </span>
                                      <MiddleTruncate className="min-w-0">
                                        {t.name}
                                      </MiddleTruncate>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete note?</DialogTitle>
                <DialogDescription>
                  “{note.title}” will be permanently removed. This cannot be
                  undone.
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    deleteNote(note.id);
                    setConfirmDelete(false);
                  }}
                >
                  Delete note
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Select or create a note
        </div>
      )}
    </div>
  );
}
