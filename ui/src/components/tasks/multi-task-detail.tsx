import { useMemo, useState, type ReactNode } from "react";
import { Link2, AlertTriangle, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerTasks, useOnLayerProjects, useProjectGroups, useProjectTags } from "@/lib/selectors";
import type { Task, TaskStatus } from "@/lib/types";
import { TaskRelationshipsEditor } from "@/components/tasks/task-relationships-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { GroupSelect } from "@/components/groups/group-select";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import {
  DetailPanel,
  DetailPanelBody,
  DetailPanelHeader,
} from "@/components/ui/detail-panel";

function sameScalar<T>(vals: T[]): boolean {
  if (vals.length <= 1) return true;
  const first = vals[0];
  return vals.every((v) => v === first);
}

function sortedKey(ids: string[]): string {
  return [...ids].sort().join("|");
}

function ConflictLabel({
  children,
  conflict,
  taskNames,
}: {
  children: ReactNode;
  conflict: boolean;
  taskNames: string[];
}) {
  if (!conflict) {
    return <Label>{children}</Label>;
  }
  const list =
    taskNames.length <= 6
      ? taskNames.join(", ")
      : `${taskNames.slice(0, 5).join(", ")} +${taskNames.length - 5} more`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Label className="inline-flex cursor-help items-center gap-1 text-destructive">
          {children}
          <AlertTriangle className="h-3 w-3" />
        </Label>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        Values differ across the selected tasks. Changing this will overwrite
        data for: {list}.
      </TooltipContent>
    </Tooltip>
  );
}

export function MultiTaskDetail({ tasks }: { tasks: Task[] }) {
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const updateTasks = useStore((s) => s.updateTasks);
  const deleteTasks = useStore((s) => s.deleteTasks);
  const setTasksStatus = useStore((s) => s.setTasksStatus);
  const createTag = useStore((s) => s.createTag);
  const allTasks = useStore((s) => s.tasks);
  const layerTasks = useLayerTasks();
  const layerProjects = useOnLayerProjects();
  const projectId = tasks[0]?.projectId ?? null;
  const tags = useProjectTags(projectId);
  const groups = useProjectGroups(projectId);
  const [tagInput, setTagInput] = useState("");

  const ids = useMemo(() => tasks.map((t) => t.id), [tasks]);
  const names = useMemo(() => tasks.map((t) => t.name), [tasks]);

  const statusConflict = !sameScalar(tasks.map((t) => t.status));
    const dueConflict = !sameScalar(tasks.map((t) => t.dueDate ?? ""));
  const groupConflict = !sameScalar(tasks.map((t) => t.groupId));
  const depsConflict = !sameScalar(
    tasks.map((t) =>
      [
        sortedKey(t.dependsOnIds),
        sortedKey(t.utilizeIds ?? []),
        sortedKey(t.mayUtilizeIds ?? []),
        sortedKey(
          allTasks
            .filter((o) => o.dependsOnIds.includes(t.id))
            .map((o) => o.id),
        ),
      ].join("|"),
    ),
  );

  const sharedStatus = statusConflict ? undefined : tasks[0].status;
    const sharedDue = dueConflict ? "" : (tasks[0].dueDate ?? "");
  const sharedGroup = groupConflict ? undefined : tasks[0].groupId;

  const sharedTagIds = useMemo(() => {
    if (!tasks.length) return [] as string[];
    return tasks[0].tagIds.filter((id) =>
      tasks.every((t) => t.tagIds.includes(id)),
    );
  }, [tasks]);

  const sharedTags = tags.filter((t) => sharedTagIds.includes(t.id));

  const projectTasks = useMemo(() => {
    const selected = new Set(ids);
    return layerTasks
      .filter((t) => !selected.has(t.id))
      .sort((a, b) => a.order - b.order);
  }, [layerTasks, ids]);


  const applyStatus = (status: TaskStatus) => {
    setTasksStatus(ids, status);
  };

  const addTagToAll = (tagId: string) => {
    for (const t of tasks) {
      if (!t.tagIds.includes(tagId)) {
        useStore.getState().updateTask(t.id, {
          tagIds: [...t.tagIds, tagId],
        });
      }
    }
  };

  const removeSharedTag = (tagId: string) => {
    for (const t of tasks) {
      if (t.tagIds.includes(tagId)) {
        useStore.getState().updateTask(t.id, {
          tagIds: t.tagIds.filter((id) => id !== tagId),
        });
      }
    }
  };

  return (
    <DetailPanel>
      <DetailPanelHeader
        title={`${tasks.length} tasks selected`}
        onClose={() => clearTaskSelection()}
      />

      <DetailPanelBody className="space-y-4">
        <p className="text-[11px] text-muted-foreground">
          Ctrl/⌘-click in the outline to add or remove tasks. Red labels mean
          values differ — changing them overwrites all selected.
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1.5">
            <ConflictLabel conflict={statusConflict} taskNames={names}>
              Status
            </ConflictLabel>
            <Select
              value={sharedStatus}
              onValueChange={(v) => applyStatus(v as TaskStatus)}
            >
              <SelectTrigger
                className={cn(statusConflict && "border-red-400/50")}
              >
                <SelectValue
                  placeholder={statusConflict ? "Mixed…" : "Status"}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field
            label={
              <ConflictLabel conflict={dueConflict} taskNames={names}>
                Due date
              </ConflictLabel>
            }
          >
            <DateField
              value={sharedDue}
              onChange={(v) => updateTasks(ids, { dueDate: v || null })}
              className={cn(dueConflict && "border-destructive/50")}
            />
          </Field>
          <Field
            label={
              <ConflictLabel conflict={groupConflict} taskNames={names}>
                Task group
              </ConflictLabel>
            }
          >
            {projectId && (
              <GroupSelect
                projectId={projectId}
                value={sharedGroup ?? groups[0]?.id ?? ""}
                onChange={(groupId) => updateTasks(ids, { groupId })}
                className={cn(groupConflict && "border-destructive/50")}
              />
            )}
          </Field>
        </div>

        <div className="space-y-1.5">
          <Label>Shared tags</Label>
          <p className="text-[10px] text-muted-foreground">
            Only tags on every selected task. Adding a tag applies to all.
          </p>
          <div className="flex flex-wrap gap-1">
            {sharedTags.length === 0 && (
              <span className="text-[11px] text-muted-foreground">
                No shared tags
              </span>
            )}
            {sharedTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => removeSharedTag(tag.id)}
                title="Remove from all selected"
                className="rounded-full border px-2 py-0.5 text-[11px]"
                style={{
                  borderColor: `${tag.color}55`,
                  backgroundColor: `${tag.color}22`,
                  color: tag.color,
                }}
              >
                {tag.name} ×
              </button>
            ))}
          </div>
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!tagInput.trim() || !projectId) return;
              const existing = tags.find(
                (t) => t.name === tagInput.trim().toLowerCase(),
              );
              const id =
                existing?.id ?? createTag(projectId, tagInput.trim());
              addTagToAll(id);
              setTagInput("");
            }}
          >
            <Input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Add tag to all…"
              className="h-8"
            />
            <Button type="submit" size="icon-sm" variant="secondary">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </form>
        </div>

        <div className="space-y-1.5">
          {depsConflict && (
            <p className="text-[10px] text-red-400/90">
              Relationship sets differ. Toggling a relationship updates every
              selected task.
            </p>
          )}
          <TaskRelationshipsEditor
            centers={tasks}
            projectTasks={projectTasks}
            projects={layerProjects}
            label={
              <ConflictLabel conflict={depsConflict} taskNames={names}>
                <span className="inline-flex items-center gap-1">
                  <Link2 className="h-3 w-3" />
                  Relationships
                </span>
              </ConflictLabel>
            }
          />
        </div>

        <div className="border-t border-border p-3">
          <Button
            variant="destructive"
            size="sm"
            className="w-full"
            onClick={() => {
              deleteTasks(ids);
              clearTaskSelection();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete {ids.length} selected
          </Button>
          <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
            Moves to deleted pool (recover in Settings)
          </p>
        </div>
      </DetailPanelBody>
    </DetailPanel>
  );
}

