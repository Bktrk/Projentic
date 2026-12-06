import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Plus, Trash2, Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { openOutlineLocal } from "@/lib/local-files";
import { importFailMessage } from "@/lib/save-io";
import { markWatchedMemoryClean } from "@/lib/watched-file";

async function pickAndImportSave() {
  const importSave = useStore.getState().importSave;
  const result = await openOutlineLocal();
  if (!result.ok) {
    const msg = importFailMessage(result.reason);
    if (msg) window.alert(msg);
    return;
  }
  try {
    importSave(result.data, { prefer: "story" });
    markWatchedMemoryClean();
  } catch (err) {
    window.alert(
      err instanceof Error ? err.message : "Could not import that file.",
    );
  }
}

export function CreateStoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createStory = useStore((s) => s.createStory);
  const [name, setName] = useState("");

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setName("");
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New story</DialogTitle>
          <DialogDescription>
            Each story is its own workspace. Create one, or pick an existing
            story to load it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            createStory(name.trim());
            onOpenChange(false);
            setName("");
          }}
        >
          <Input
            autoFocus
            placeholder="Story name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Create
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EmptyStoriesState() {
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <EmptyState
      icon={
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground">
          <BookOpen className="h-6 w-6" />
        </span>
      }
      title="No stories"
      description="Create a story, or import a save — the story name comes from the file."
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New story
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await pickAndImportSave();
            } finally {
              setBusy(false);
            }
          }}
        >
          <Upload className="h-4 w-4" />
          Import save
        </Button>
      </div>
      <CreateStoryDialog open={createOpen} onOpenChange={setCreateOpen} />
    </EmptyState>
  );
}

export function StorySwitcher() {
  const stories = useStore((s) => s.stories ?? []);
  const activeId = useStore((s) => s.activeStoryId);
  const setActive = useStore((s) => s.setActiveStory);
  const renameStory = useStore((s) => s.renameStory);
  const deleteStory = useStore((s) => s.deleteStory);

  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const active = stories.find((st) => st.id === activeId);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent | PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative z-20" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left transition-colors hover:bg-secondary/60",
          open && "ring-2 ring-ring/40",
        )}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-foreground">
          <BookOpen className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1">
          <MiddleTruncate className="text-sm font-medium leading-tight">
            {active?.name ?? "No story"}
          </MiddleTruncate>
          <span className="block truncate text-[11px] text-muted-foreground">
            {stories.length} stor{stories.length === 1 ? "y" : "ies"}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open ? "rotate-0" : "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute bottom-[calc(100%+6px)] left-0 right-0 z-50 overflow-hidden rounded-xl border border-border bg-popover shadow-xl">
          <div className="max-h-64 overflow-y-auto p-1">
            {stories.length === 0 && (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                No stories yet
              </p>
            )}
            {stories.map((st) => (
              <div
                key={st.id}
                className={cn(
                  "flex items-center gap-1 rounded-lg px-1",
                  st.id === activeId && "bg-secondary",
                )}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-secondary/80"
                  onClick={() => {
                    setActive(st.id);
                    setOpen(false);
                  }}
                  onDoubleClick={(e) => {
                    e.preventDefault();
                    setRenameId(st.id);
                    setRenameVal(st.name);
                    setOpen(false);
                  }}
                >
                  <span className="w-4 shrink-0">
                    {st.id === activeId && (
                      <Check className="h-3.5 w-3.5 text-primary" />
                    )}
                  </span>
                  <MiddleTruncate className="min-w-0 flex-1">{st.name}</MiddleTruncate>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={`Delete ${st.name}`}
                  title="Delete story"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                    setDeleteTarget({ id: st.id, name: st.name });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <div className="border-t border-border p-1">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={() => {
                setOpen(false);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              New story
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
              onClick={() => {
                setOpen(false);
                void pickAndImportSave();
              }}
            >
              <Upload className="h-3.5 w-3.5" />
              Import save
            </button>
          </div>
        </div>
      )}

      <CreateStoryDialog open={createOpen} onOpenChange={setCreateOpen} />

      <Dialog open={!!renameId} onOpenChange={(o) => !o && setRenameId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename story</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (renameId && renameVal.trim()) {
                renameStory(renameId, renameVal.trim());
                setRenameId(null);
              }
            }}
          >
            <Input
              autoFocus
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenameId(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete story?</DialogTitle>
            <DialogDescription>
              “{deleteTarget?.name}” will be permanently removed. This cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!deleteTarget) return;
                deleteStory(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              Delete story
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
