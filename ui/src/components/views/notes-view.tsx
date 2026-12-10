import { useEffect, useMemo, useState } from "react";
import { ImageIcon, NotebookPen, Plus, Sparkles, Trash2, ChevronDown, Download, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { SectionCount, SectionHeader } from "@/components/ui/section-header";
import { Segmented } from "@/components/ui/segmented";
import {
  ProjectChoiceLabel,
  projectChoiceClass,
  projectChoiceStyle,
} from "@/components/ui/project-choice";
import { displayColor } from "@/lib/color";
import { useVivid } from "@/lib/vivid";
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
import { groupColor, projectColor, type Note, type Task } from "@/lib/types";
import { formatDate, cn, safeImageSrc } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type NotesFilter = "all" | "notes" | "images";

const FILTERS: readonly { value: NotesFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "notes", label: "Notes" },
  { value: "images", label: "Images" },
];

const FILTER_ROW = "notes-filter-row";

type RailRow = {
  key: string;
  kind: "note" | "image";
  id: string;
  projectId: string;
  title: string;
  when: string;
  note?: Note;
  task?: Task;
  visible: boolean;
};

function ImagePane({
  task,
  projectName,
  color,
  onOpenTask,
  onRemove,
}: {
  task: Task;
  projectName: string;
  color: string;
  onOpenTask: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const src = safeImageSrc(task.completionImage);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.code !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);
  if (!src) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <MiddleTruncate className="text-sm font-semibold">{task.name}</MiddleTruncate>
          <ProjectChoiceLabel name={projectName} color={color} className="text-[11px]" />
        </div>
        <Button size="sm" variant="secondary" onClick={onOpenTask}>
          Open task
        </Button>
        <Button size="sm" variant="ghost" onClick={onRemove}>
          Remove image
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-3 sm:p-4">
        <button
          type="button"
          aria-label={`Open image for ${task.name}`}
          onClick={() => setOpen(true)}
          className="group block w-full max-w-xl overflow-hidden rounded-xl border border-border bg-card text-left transition-colors duration-300 hover:border-[var(--app-border-strong)]"
        >
          <div className="aspect-[4/3] overflow-hidden bg-secondary">
            <img
              src={src}
              alt={task.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </div>
        </button>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Completed {formatDate(task.completedAt)}
        </p>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-notes-lightbox="" className="max-w-3xl gap-3 p-3 sm:p-4">
          <DialogHeader className="pr-8">
            <DialogTitle>{task.name}</DialogTitle>
            <DialogDescription>
              Completed {formatDate(task.completedAt)}
            </DialogDescription>
          </DialogHeader>
          <img
            src={src}
            alt={task.name}
            className="max-h-[70vh] w-full rounded-lg object-contain"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={onOpenTask}>
              Open task
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                onRemove();
              }}
            >
              Remove image
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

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
  const projects = useStore((s) => s.projects);
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const theme = useStore((s) => s.settings.theme);
  useVivid();
  const selectTask = useStore((s) => s.selectTask);
  const setView = useStore((s) => s.setView);
  const attachCompletionImage = useStore((s) => s.attachCompletionImage);

  const [summary, setSummary] = useState<string | null>(null);
  const [filter, setFilter] = useState<NotesFilter>("all");
  const [focus, setFocus] = useState<"note" | "image">("note");
  const [imageId, setImageId] = useState<string | null>(null);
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
      setFocus("note");
      setFilter((f) => (f === "images" ? "all" : f));
      setSummary(null);
      toast.success("Note imported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import");
    } finally {
      setMdBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  const images = useMemo(
    () =>
      tasks.filter(
        (t) => safeImageSrc(t.completionImage) && t.status === "completed",
      ),
    [tasks],
  );
  const rows = useMemo<RailRow[]>(() => {
    const kindOn = (kind: RailRow["kind"]) =>
      filter === "all" ||
      (filter === "notes" && kind === "note") ||
      (filter === "images" && kind === "image");
    const items = [
      ...notes.map((n) => ({
        key: `note-${n.id}`,
        kind: "note" as const,
        id: n.id,
        projectId: n.projectId,
        title: n.title,
        when: n.updatedAt,
        note: n,
        text: `${n.title}\n${n.content}`.toLowerCase(),
      })),
      ...images.map((t) => ({
        key: `image-${t.id}`,
        kind: "image" as const,
        id: t.id,
        projectId: t.projectId,
        title: t.name,
        when: t.completedAt ?? t.createdAt,
        task: t,
        text: t.name.toLowerCase(),
      })),
    ];
    return items
      .sort((a, b) =>
        a.when < b.when ? 1 : a.when > b.when ? -1 : a.title.localeCompare(b.title),
      )
      .map(({ text, ...row }) => ({
        ...row,
        visible: kindOn(row.kind) && (!q || text.includes(q)),
      }));
  }, [notes, images, q, filter]);
  const visibleNotes = rows.flatMap((r) =>
    r.kind === "note" && r.visible && r.note ? [r.note] : [],
  );
  const visibleImages = rows.flatMap((r) =>
    r.kind === "image" && r.visible && r.task ? [r.task] : [],
  );
  const note =
    visibleNotes.find((n) => n.id === selectedId) ?? visibleNotes[0] ?? null;
  const activeImage =
    visibleImages.find((t) => t.id === imageId) ?? visibleImages[0] ?? null;
  const imageOpen =
    filter === "images" || (filter === "all" && focus === "image");
  const tone = theme === "light" ? "light" : "dark";
  const projectOf = (projectId: string) => {
    const project = projects.find((p) => p.id === projectId);
    return {
      name: project?.name ?? "System",
      color: projectColor(project, layerFolders),
    };
  };
  const noteCount = rows.filter((r) => r.visible && r.kind === "note").length;
  const imageCount = rows.filter((r) => r.visible && r.kind === "image").length;
  const countLabel =
    filter === "notes"
      ? `${noteCount} note${noteCount === 1 ? "" : "s"}`
      : filter === "images"
        ? `${imageCount} image${imageCount === 1 ? "" : "s"}`
        : `${noteCount} note${noteCount === 1 ? "" : "s"} · ${imageCount} image${imageCount === 1 ? "" : "s"}`;

  useEffect(() => {
    if (note && note.id !== selectedId) {
      selectNote(note.id);
    }
  }, [note, selectedId, selectNote]);

  if (!projectId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Select a system
      </div>
    );
  }

  return (
    <div className="flex flex-1 overflow-hidden">
      <div className="flex w-full max-w-[16rem] flex-col border-r border-border sm:w-64">
        <div className="flex flex-col gap-2 border-b border-border px-2.5 py-2">
          <Segmented
            ariaLabel="Show notes, images, or both"
            value={filter}
            options={FILTERS}
            onChange={(v) => {
              setFilter(v);
              if (v === "images") setFocus("image");
              if (v === "notes") setFocus("note");
            }}
          />
          <div className="flex items-center justify-between gap-1">
          <span className="text-xs font-medium text-muted-foreground">
            {countLabel}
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
              onClick={() => {
                setFocus("note");
                setFilter((f) => (f === "images" ? "all" : f));
                createNote(projectId);
              }}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5">
          <div
            className={cn("grid", FILTER_ROW)}
            style={{
              gridTemplateRows: noteCount + imageCount === 0 ? "1fr" : "0fr",
              opacity: noteCount + imageCount === 0 ? 1 : 0,
            }}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
                {filter === "images" ? (
                  <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
                ) : (
                  <NotebookPen className="h-6 w-6 text-muted-foreground/50" />
                )}
                <p className="text-xs text-muted-foreground">
                  {filter === "images"
                    ? "No completion images yet"
                    : filter === "notes"
                      ? "No notes yet"
                      : "Nothing here yet"}
                </p>
                {filter === "images" ? (
                  <p className="max-w-[14rem] text-[11px] text-muted-foreground">
                    Complete a step, then attach an image from its details.
                  </p>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      setFocus("note");
                      createNote(projectId);
                    }}
                  >
                    New note
                  </Button>
                )}
              </div>
            </div>
          </div>
          {rows.map((row) => {
            const meta = projectOf(row.projectId);
            const selected =
              row.kind === "image"
                ? imageOpen && activeImage?.id === row.id
                : !imageOpen && note?.id === row.id;
            const src = row.task ? safeImageSrc(row.task.completionImage) : null;
            return (
              <div
                key={row.key}
                className={cn("grid", FILTER_ROW)}
                style={{
                  gridTemplateRows: row.visible ? "1fr" : "0fr",
                  opacity: row.visible ? 1 : 0,
                }}
                inert={row.visible ? undefined : true}
              >
                <div className="min-h-0 overflow-hidden">
                  <button
                    type="button"
                    data-active={selected ? "true" : undefined}
                    tabIndex={row.visible ? 0 : -1}
                    onClick={() => {
                      if (row.kind === "note") {
                        setFocus("note");
                        selectNote(row.id);
                        setSummary(null);
                        return;
                      }
                      setFocus("image");
                      setImageId(row.id);
                    }}
                    className={cn(
                      "mb-0.5 w-full rounded-lg px-2.5 py-2 text-left",
                      projectChoiceClass,
                    )}
                    style={projectChoiceStyle(displayColor(meta.color, tone))}
                  >
                    {row.kind === "image" && src ? (
                      <span className="flex items-start gap-2">
                        <img
                          src={src}
                          alt=""
                          className="h-12 w-16 shrink-0 rounded-md object-cover"
                        />
                        <span className="min-w-0 flex-1">
                          <MiddleTruncate className="text-sm font-medium">
                            {row.title}
                          </MiddleTruncate>
                          <ProjectChoiceLabel
                            name={meta.name}
                            color={meta.color}
                            className="mt-0.5 text-[10px]"
                          />
                          <span className="block truncate text-[11px] text-muted-foreground">
                            Completed {formatDate(row.when)}
                          </span>
                        </span>
                      </span>
                    ) : (
                      <>
                        <MiddleTruncate className="note-title text-sm font-medium">
                          {row.title}
                        </MiddleTruncate>
                        <ProjectChoiceLabel
                          name={meta.name}
                          color={meta.color}
                          className="mt-0.5 text-[10px]"
                        />
                        <p className="truncate text-[11px] text-muted-foreground">
                          {formatDate(row.when)}
                        </p>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative min-w-0 flex-1">
        <div
          className={cn(
            "absolute inset-0 flex min-w-0 flex-col transition-opacity duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]",
            imageOpen ? "pointer-events-none opacity-0" : "opacity-100",
          )}
        >
      {note ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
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
                    title="Unlink process"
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
                    title="Unlink step"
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
                          Processes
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
                                    <SectionCount
                                      count={
                                        tasks.filter((t) => t.groupId === g.id)
                                          .length
                                      }
                                    />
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
                        Steps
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
                                  name: "No process",
                                  list: ungrouped,
                                },
                              ]
                            : []),
                        ].filter((s) => s.list.length > 0);

                        if (sections.length === 0) {
                          return (
                            <p className="px-2 py-2 text-xs text-muted-foreground">
                              No steps in this system
                            </p>
                          );
                        }

                        return sections.map((sec) => (
                          <div key={sec.id} className="mb-2 last:mb-0">
                            <SectionHeader
                              name={sec.name}
                              count={sec.list.length}
                              color={groupColor(sec.id, groups)}
                              className="sticky top-0 z-[1] bg-popover px-1.5 py-1"
                              nameClassName="text-[10px]"
                            />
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
        <div
          className={cn(
            "absolute inset-0 flex min-w-0 flex-col transition-opacity duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]",
            imageOpen ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {activeImage ? (
            <ImagePane
              task={activeImage}
              projectName={projectOf(activeImage.projectId).name}
              color={projectOf(activeImage.projectId).color}
              onOpenTask={() => {
                selectTask(activeImage.id);
                setView("list");
              }}
              onRemove={() => attachCompletionImage(activeImage.id, null)}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
              <div>
                <p className="font-medium">No completion images yet</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  When you complete a step, open its details and attach an image.
                  Those photos land here.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
