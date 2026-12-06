import { useEffect, useMemo, useRef, useState } from "react";
import { ListChecks, Plus, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerGroups, useLayerTasks } from "@/lib/selectors";
import { isChecklistPickEligible } from "@/lib/checklists";
import { groupColor, type Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ColumnHeader } from "@/components/ui/column-header";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  TaskSidePanel,
  readTaskDragIds,
} from "@/components/tasks/task-side-panel";
import { onPointerDrop } from "@/lib/drag-drop";

export function CreateChecklistDialog({
  projectId,
  open,
  onOpenChange,
  onCreated,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (listId: string) => void;
}) {
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const createTask = useStore((s) => s.createTask);
  const createCustomChecklist = useStore((s) => s.createCustomChecklist);
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const [checklistName, setChecklistName] = useState("");
  const [stepIds, setStepIds] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const checklistNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setChecklistName("");
      setStepIds([]);
      setDraft("");
      return;
    }
    const id = requestAnimationFrame(() => checklistNameRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const steps = stepIds
    .map((id) => byId.get(id))
    .filter((t): t is Task => !!t);

  const inChain = useMemo(() => new Set(stepIds), [stepIds]);

  const pickEligible = useMemo(
    () => (task: Task) => isChecklistPickEligible(task, tasks),
    [tasks],
  );

  const defaultGroupId = () => {
    const last = steps[steps.length - 1];
    if (last?.groupId) return last.groupId;
    return groups[0]?.id ?? "";
  };

  const append = (taskId: string) => {
    if (!taskId || inChain.has(taskId)) return;
    const task = byId.get(taskId);
    if (!task || !pickEligible(task)) return;
    setStepIds((ids) => (ids.includes(taskId) ? ids : [...ids, taskId]));
  };
  const appendRef = useRef(append);
  appendRef.current = append;

  useEffect(() => {
    return onPointerDrop(({ ids, hit }) => {
      if (hit?.zone !== "list") return;
      for (const id of ids) appendRef.current(id);
    });
  }, []);

  const removeAt = (index: number) => {
    setStepIds((ids) => ids.filter((_, i) => i !== index));
  };

  const submitName = () => {
    const name = draft.trim();
    if (!name) return;
    const groupId = defaultGroupId();
    if (!groupId) return;
    const g = groups.find((x) => x.id === groupId);
    const pid = g?.projectId ?? projectId;
    const id = createTask(
      pid,
      {
        name,
        groupId,
        dependsOnIds: [],
      },
      { select: false },
    );
    if (!id) return;
    setStepIds((ids) => [...ids, id]);
    setDraft("");
    requestAnimationFrame(() => {
      const el = nameRef.current;
      if (!el) return;
      el.setAttribute("autocapitalize", "off");
      el.blur();
      requestAnimationFrame(() => {
        el.setAttribute("autocapitalize", "sentences");
        el.focus();
      });
    });
  };

  const canSave =
    checklistName.trim().length > 0 && stepIds.length > 0;

  const save = () => {
    if (!canSave) return;
    const id = createCustomChecklist(projectId, checklistName, stepIds);
    if (!id) return;
    onCreated?.(`custom:${id}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex max-h-[min(90vh,52rem)] w-[calc(100%-1.5rem)] max-w-5xl flex-col gap-3 p-4 sm:p-5",
        )}
      >
        <DialogHeader className="pr-6">
          <DialogTitle>Create checklist</DialogTitle>
          <DialogDescription>
            Name your checklist and add steps in order. Only unlocked chain-root
            tasks can be picked from the list on the right.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="checklist-name" className="text-xs">
            Checklist name
          </Label>
          <Input
            id="checklist-name"
            ref={checklistNameRef}
            size="sm"
            value={checklistName}
            onChange={(e) => setChecklistName(e.target.value)}
            placeholder="e.g. Morning routine"
            autoComplete="off"
            enterKeyHint="next"
          />
        </div>

        <div className="grid min-h-0 flex-1 gap-3 overflow-hidden md:grid-cols-[1fr_minmax(16rem,20rem)]">
          <section className="flex min-h-0 min-w-0 flex-col rounded-xl border border-border bg-background/40 p-2.5 sm:p-3">
            <ColumnHeader
              icon={ListChecks}
              title="Steps"
              hint="First steps unlock later ones · last step is the goal"
            />
            <Input
              ref={nameRef}
              size="sm"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="New task name — Enter to add"
              autoCapitalize="sentences"
              autoCorrect="on"
              autoComplete="off"
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitName();
                }
              }}
            />
            <p className="mb-2 mt-1 text-[10px] text-muted-foreground">
              Enter adds a new task · Esc closes
            </p>

            <div
              data-drop-list="checklist"
              className="min-h-0 flex-1 overflow-y-auto pr-0.5"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDrop={(e) => {
                e.preventDefault();
                for (const id of readTaskDragIds(e)) append(id);
              }}
            >
              {steps.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground">
                  {groups.length === 0
                    ? "Add a task group in Edit outline first."
                    : "Type a name or pick an unlocked task on the right."}
                </p>
              ) : (
                <ol className="space-y-1">
                  {steps.map((t, i) => (
                    <li
                      key={t.id}
                      className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5"
                    >
                      <span className="w-5 shrink-0 text-right font-mono text-[11px] tabular text-muted-foreground">
                        {i + 1}.
                      </span>
                      <ColorDot color={groupColor(t.groupId, groups)} />
                      <MiddleTruncate className="min-w-0 flex-1 text-sm">
                        {t.name}
                      </MiddleTruncate>
                      {i === steps.length - 1 && steps.length > 1 && (
                        <span className="text-[10px] text-muted-foreground">
                          goal
                        </span>
                      )}
                      <IconButton
                        size="icon-xs"
                        aria-label={`Remove ${t.name}`}
                        onClick={() => removeAt(i)}
                      >
                        <X />
                      </IconButton>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="mt-2 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!canSave}
                onClick={save}
              >
                <Plus className="h-3.5 w-3.5" />
                Save checklist
              </Button>
            </div>
          </section>

          <TaskSidePanel
            tasks={tasks}
            hint="Unlocked chain roots only · Enter adds next step"
            embedded
            autoFocusSearch={false}
            hideEmptyGroups
            excludeIds={inChain}
            pickFilter={pickEligible}
            onPickTask={append}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
