import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  isOutlineFile,
  isStoryFile,
  parseSaveText,
  stripDangerousKeys,
} from "@/lib/save-io";
import type { OutlineImportAnalysis, OutlineTaskConflict } from "@/lib/store";
import { useStore } from "@/lib/store";
import { applyOverwriteFromPath } from "@/lib/outside-change-apply";
import {
  bumpApplyGen,
  clearDismissedOutsideChange,
  dismissOutsideChange,
  hasWatchedFiles,
  markWatchedMemoryDirty,
  noteWatchedFileSaved,
  subscribeOutsideChange,
  type OutsideChangePrompt,
} from "@/lib/watched-file";
import { invoke } from "@tauri-apps/api/core";

function projectContentDirty(
  a: { id: string; name: string; description: string; color?: string | null }[],
  b: { id: string; name: string; description: string; color?: string | null }[],
): boolean {
  if (a.length !== b.length) return true;
  const map = new Map(b.map((p) => [p.id, p]));
  for (const p of a) {
    const q = map.get(p.id);
    if (!q) return true;
    if (
      p.name !== q.name ||
      p.description !== q.description ||
      (p.color ?? null) !== (q.color ?? null)
    ) {
      return true;
    }
  }
  return false;
}

/** Outline content fingerprint — ignores graphX/Y so physics never blocks reload. */
function outlineDocFingerprint(s: {
  groups: Array<{
    id: string;
    name: string;
    parentId?: string | null;
    color?: string | null;
    colorOffset?: unknown;
    dependsOnIds?: string[];
  }>;
  tasks: Array<{
    id: string;
    name: string;
    description: string;
    status: string;
    groupId: string;
    tagIds: string[];
    dueDate?: string | null;
    dependsOnIds?: string[];
    utilizeIds?: string[];
    mayUtilizeIds?: string[];
    kanbanColumn?: string;
  }>;
  tags: Array<{ id: string; name: string; color?: string | null }>;
  notes: Array<{
    id: string;
    title: string;
    content: string;
    taskIds?: string[];
    groupIds?: string[];
    tagIds?: string[];
  }>;
  deletedTasks?: Array<{ id: string; name: string; deletedAt?: string }>;
  customChecklists?: unknown;
  stories?: unknown;
  storyEvents?: unknown;
  storyIndexEntries?: unknown;
}): string {
  return JSON.stringify({
    groups: s.groups.map((g) => [
      g.id,
      g.name,
      g.parentId ?? null,
      g.color ?? null,
      g.colorOffset ?? null,
      ...(g.dependsOnIds ?? []),
    ]),
    tasks: s.tasks.map((t) => [
      t.id,
      t.name,
      t.description,
      t.status,
      t.kanbanColumn ?? "",
      t.groupId,
      ...(t.tagIds ?? []),
      t.dueDate ?? null,
      ...(t.dependsOnIds ?? []),
      ...(t.utilizeIds ?? []),
      ...(t.mayUtilizeIds ?? []),
    ]),
    tags: s.tags.map((t) => [t.id, t.name, t.color ?? null]),
    notes: (s.notes ?? []).map((n) => [
      n.id,
      n.title,
      n.content,
      ...(n.taskIds ?? []),
      ...(n.groupIds ?? []),
      ...(n.tagIds ?? []),
    ]),
    deleted: (s.deletedTasks ?? []).map((t) => [
      t.id,
      t.name,
      t.deletedAt ?? "",
    ]),
    customChecklists: s.customChecklists ?? [],
    stories: s.stories ?? [],
    storyEvents: s.storyEvents ?? [],
    storyIndexEntries: s.storyIndexEntries ?? [],
  });
}

function fileLabel(path: string) {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

export function OutsideChangeDialog() {
  const importSave = useStore((s) => s.importSave);
  const activeProjectId = useStore((s) => s.activeProjectId);
  const activeStoryId = useStore((s) => s.activeStoryId);
  const analyzeOutlineImport = useStore((s) => s.analyzeOutlineImport);
  const applyOutlineImportBase = useStore((s) => s.applyOutlineImportBase);
  const applyOutlineImportOverwrite = useStore(
    (s) => s.applyOutlineImportOverwrite,
  );

  const [pending, setPending] = useState<OutsideChangePrompt | null>(null);
  const [importAnalysis, setImportAnalysis] =
    useState<OutlineImportAnalysis | null>(null);
  const [conflictQueue, setConflictQueue] = useState<OutlineTaskConflict[]>([]);
  const applyingCleanRef = useRef(false);

  useEffect(() => {
    return useStore.subscribe((next, prev) => {
      if (!hasWatchedFiles()) return;
      if (projectContentDirty(next.projects, prev.projects)) {
        markWatchedMemoryDirty();
        return;
      }
      if (outlineDocFingerprint(next) !== outlineDocFingerprint(prev)) {
        markWatchedMemoryDirty();
      }
    });
  }, []);

  useEffect(() => {
    return subscribeOutsideChange((prompt) => {
      if (!prompt) return;

      if (prompt.kind === "clean-reload") {
        // Auto hard-replace when editor is clean (t_bpwatch intent) — no dialog.
        if (applyingCleanRef.current) return;
        applyingCleanRef.current = true;
        void applyOverwriteFromPath(prompt.path, { expectedGen: prompt.gen })
          .then(() => {
            bumpApplyGen();
            setPending(null);
          })
          .catch((err) => {
            toast.error(
              err instanceof Error ? err.message : "Could not reload file",
            );
            // Fall back to collide UI so the user can retry.
            setPending({ ...prompt, kind: "collide" });
          })
          .finally(() => {
            applyingCleanRef.current = false;
          });
        return;
      }

      // Dirty collide — dialog only; never auto-apply.
      setPending(prompt);
    });
  }, []);

  const closePrompt = (diskHash?: string) => {
    if (diskHash) dismissOutsideChange(diskHash, pending?.path);
    bumpApplyGen();
    setPending(null);
  };

  const overwriteFromDisk = async () => {
    if (!pending) return;
    const path = pending.path;
    const gen = pending.gen;
    try {
      await applyOverwriteFromPath(path, { expectedGen: gen });
      bumpApplyGen();
      setPending(null);
      toast.success("Replaced from file on disk");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reload file");
    }
  };

  /** Import merge — re-read disk at confirm; never treat as “file won.” */
  const mergeFromDisk = async () => {
    if (!pending) return;
    const path = pending.path;
    try {
      const text = await invoke<string>("read_text_path", { path });
      const parsed = parseSaveText(text);
      if (!parsed.ok) {
        throw new Error("Could not parse file on disk");
      }
      const clean = stripDangerousKeys(parsed.data);
      if (isOutlineFile(clean) && activeProjectId) {
        const analysis = analyzeOutlineImport(
          activeProjectId,
          clean as Parameters<typeof analyzeOutlineImport>[1],
        );
        applyOutlineImportBase(analysis);
        if (analysis.conflicts.length === 0) {
          void noteWatchedFileSaved(path);
          clearDismissedOutsideChange();
          bumpApplyGen();
          setPending(null);
          toast.success("Imported new items from file");
          return;
        }
        setImportAnalysis(analysis);
        setConflictQueue(analysis.conflicts);
        return;
      }
      importSave(clean, {
        prefer: isStoryFile(clean) ? "story" : "project",
        intoStoryId: activeStoryId,
      });
      void noteWatchedFileSaved(path);
      clearDismissedOutsideChange();
      bumpApplyGen();
      setPending(null);
      toast.success("Imported from file");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import file");
    }
  };

  const currentConflict = conflictQueue[0] ?? null;

  const finishMerge = async () => {
    if (!pending) return;
    await noteWatchedFileSaved(pending.path);
    clearDismissedOutsideChange();
    bumpApplyGen();
    setImportAnalysis(null);
    setConflictQueue([]);
    setPending(null);
    toast.success("Imported from file");
  };

  const advanceConflicts = (rest: OutlineTaskConflict[]) => {
    setConflictQueue(rest);
    if (rest.length === 0) {
      void finishMerge();
    }
  };

  const onConflictSkip = () => {
    advanceConflicts(conflictQueue.slice(1));
  };

  const onConflictOverwrite = () => {
    if (!importAnalysis || !currentConflict) return;
    applyOutlineImportOverwrite(importAnalysis, currentConflict);
    advanceConflicts(conflictQueue.slice(1));
  };

  const onConflictOverwriteAll = () => {
    if (!importAnalysis) return;
    for (const c of conflictQueue) {
      applyOutlineImportOverwrite(importAnalysis, c);
    }
    advanceConflicts([]);
  };

  const showCollide = !!pending && pending.kind === "collide" && !currentConflict;

  return (
    <>
      <Dialog
        open={showCollide}
        onOpenChange={(open) => {
          if (!open) closePrompt(pending?.diskHash);
        }}
      >
        <DialogContent className="max-w-md">
          {pending && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-accent" />
                  File changed on disk
                </DialogTitle>
                <DialogDescription>
                  <span className="font-medium text-foreground">
                    {fileLabel(pending.path)}
                  </span>{" "}
                  changed outside the app while you have unsaved edits. Disk
                  wins only if you Overwrite (hard replace).
                </DialogDescription>
              </DialogHeader>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li>
                  <strong className="text-foreground">Overwrite</strong> —
                  re-read the file and hard-replace this system&apos;s outline
                  in memory.
                </li>
                <li>
                  <strong className="text-foreground">Import</strong> — keep
                  your editor tree; pull in new items from a fresh disk read
                  (conflict skip/overwrite). Not the default for external
                  change.
                </li>
                <li>
                  <strong className="text-foreground">Keep editor</strong> —
                  dismiss until the file changes again.
                </li>
              </ul>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => closePrompt(pending.diskHash)}
                >
                  Keep editor
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void mergeFromDisk()}
                >
                  Import
                </Button>
                <Button size="sm" onClick={() => void overwriteFromDisk()}>
                  Overwrite
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!currentConflict && !!importAnalysis}
        onOpenChange={(open) => {
          if (!open) {
            setConflictQueue([]);
            setImportAnalysis(null);
            if (pending) closePrompt(pending.diskHash);
          }
        }}
      >
        <DialogContent
          className="max-w-md"
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          {currentConflict && importAnalysis && (
            <>
              <DialogHeader>
                <DialogTitle>Overwrite step?</DialogTitle>
                <DialogDescription>
                  Import found a step with the same name in the same process. Keep
                  the existing one or replace it with the file version?
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <p className="text-base font-semibold tracking-tight">
                  {currentConflict.existingName}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Conflict{" "}
                  {importAnalysis.conflicts.length - conflictQueue.length + 1}{" "}
                  of {importAnalysis.conflicts.length}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex w-full flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={onConflictSkip}>
                    Keep existing
                  </Button>
                  <Button size="sm" onClick={onConflictOverwrite}>
                    Overwrite
                  </Button>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={onConflictOverwriteAll}
                >
                  Overwrite all remaining ({conflictQueue.length})
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
