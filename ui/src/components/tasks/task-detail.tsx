import { computePriority, maxPriority, priorityBand, priorityLabel } from "@/lib/priority";
import { incompleteDependencies, isBlockedByDeps } from "@/lib/deps";
import { useMemo, useRef, useState } from "react";
import {
  Trash2,
  ImagePlus,
  Sparkles,
  Plus,
  Link2,
  Network,
  ArrowDownLeft,
  ArrowUpRight,
  ListChecks,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  useLayerTasks,
  useProjectGroups,
  useProjectTags,
  useSelectedTask,
  useOnLayerProjects,
} from "@/lib/selectors";
import { suggestRelatedTasks, suggestTags } from "@/lib/ai-helpers";
import { openTextLocal, saveTextLocal } from "@/lib/local-files";
import { safeMarkdownStem } from "@/lib/markdown-io";
import { importTextFailMessage } from "@/lib/save-io";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditableName } from "@/components/ui/editable-name";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MarkdownSurface } from "@/components/markdown-surface";
import {
  groupColor,
  type TaskStatus,
} from "@/lib/types";
import { formatDate, readFileAsDataUrl, cn, safeImageSrc } from "@/lib/utils";
import { GroupSelect } from "@/components/groups/group-select";
import { TagsEditorDialog } from "@/components/tags/tags-editor";
import { MultiTaskDetail } from "@/components/tasks/multi-task-detail";
import {
  impliedDependencyIds,
  TaskRelationshipsEditor,
} from "@/components/tasks/task-relationships-editor";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { Section } from "@/components/ui/panel";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DetailPanel,
  DetailPanelBody,
  DetailPanelHeader,
} from "@/components/ui/detail-panel";


function SingleTaskDetail() {  const task = useSelectedTask();
  const allTasks = useStore((s) => s.tasks);
  const layerTasks = useLayerTasks();
  const layerProjects = useOnLayerProjects();
  const tags = useProjectTags(task?.projectId);
  const groups = useProjectGroups(task?.projectId);
  const projectTasks = useMemo(() => {
    if (!task) return [];
    return layerTasks.filter((t) => t.id !== task.id);
  }, [layerTasks, task]);

  const impliedDepIds = useMemo(
    () => (task ? impliedDependencyIds(task, allTasks) : new Set<string>()),
    [allTasks, task],
  );

  const selectTask = useStore((s) => s.selectTask);
  const updateTask = useStore((s) => s.updateTask);
  const deleteTask = useStore((s) => s.deleteTask);
  const setTaskStatus = useStore((s) => s.setTaskStatus);
  const createTask = useStore((s) => s.createTask);
  const createTag = useStore((s) => s.createTag);
  const attachCompletionImage = useStore((s) => s.attachCompletionImage);
  const openGroupGraph = useStore((s) => s.openGroupGraph);
  const openEgoGraph = useStore((s) => s.openEgoGraph);
  const openTaskChecklist = useStore((s) => s.openTaskChecklist);

  const [mdBusy, setMdBusy] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editTagsOpen, setEditTagsOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const dependsOnGroups = useMemo(() => {
    if (!task) return [];
    const byGroup = new Map<string, { groupId: string; tasks: typeof projectTasks }>();
    for (const depId of task.dependsOnIds) {
      const t = allTasks.find((x) => x.id === depId);
      if (!t) continue;
      const g = t.groupId;
      if (!byGroup.has(g)) byGroup.set(g, { groupId: g, tasks: [] });
      byGroup.get(g)!.tasks.push(t);
    }
    return [...byGroup.values()];
  }, [task, allTasks]);

  const neededByGroups = useMemo(() => {
    if (!task) return [];
    const dependents = allTasks.filter((t) => t.dependsOnIds.includes(task.id));
    const byGroup = new Map<string, { groupId: string; tasks: typeof dependents }>();
    for (const t of dependents) {
      const g = t.groupId;
      if (!byGroup.has(g)) byGroup.set(g, { groupId: g, tasks: [] });
      byGroup.get(g)!.tasks.push(t);
    }
    return [...byGroup.values()];
  }, [task, allTasks]);

  const hasDependencyLinks = useMemo(() => {
    if (!task) return false;
    const projectTasksForDeps = allTasks.filter(
      (t) => t.projectId === task.projectId,
    );
    return (
      (task.dependsOnIds?.length ?? 0) > 0 ||
      (task.utilizeIds?.length ?? 0) > 0 ||
      (task.mayUtilizeIds?.length ?? 0) > 0 ||
      projectTasksForDeps.some(
        (t) =>
          t.dependsOnIds?.includes(task.id) ||
          (t.utilizeIds ?? []).includes(task.id) ||
          (t.mayUtilizeIds ?? []).includes(task.id),
      )
    );
  }, [task, allTasks]);

  if (!task) return null;

  const onStatus = (status: TaskStatus) => {
    setTaskStatus(task.id, status);
    if (status === "completed") {
      setAiMsg("Completed. Optionally attach an image for the gallery.");
    }
  };

  const applySuggestedTags = () => {
    const text = `${task.name} ${task.description}`;
    const { existingIds, newNames } = suggestTags(text, tags);
    const ids = new Set([...task.tagIds, ...existingIds]);
    for (const name of newNames) {
      const id = createTag(task.projectId, name);
      ids.add(id);
    }
    updateTask(task.id, { tagIds: [...ids] });
    setAiMsg(
      newNames.length
        ? `Added tags: ${newNames.join(", ")}`
        : existingIds.length
          ? "Matched existing tags."
          : "No tag suggestions for this task.",
    );
  };

  const applyRelatedTasks = () => {
    const titles = suggestRelatedTasks(task.name, task.description);
    let prevId = task.id;
    let created = 0;
    for (const title of titles) {
      const id = createTask(task.projectId, {
        name: title,
        groupId: task.groupId,
        dependsOnIds: [prevId],
      });
      if (!id) break;
      prevId = id;
      created += 1;
    }
    setAiMsg(
      created
        ? `Created ${created} related tasks (chained relationships).`
        : "Could not create related tasks.",
    );
  };

  const groupName = (id: string) =>
    groups.find((g) => g.id === id)?.name ?? "Task group";

  const exportDescriptionMd = async () => {
    setMdBusy(true);
    try {
      await saveTextLocal(
        `${safeMarkdownStem(task.name)}.md`,
        task.description ?? "",
      );
      toast.success("Description exported");
    } catch (err) {
      if (err instanceof Error && String(err).includes("cancelled")) return;
      toast.error(err instanceof Error ? err.message : "Could not export");
    } finally {
      setMdBusy(false);
    }
  };

  const importDescriptionMd = async () => {
    setMdBusy(true);
    try {
      const result = await openTextLocal();
      if (!result.ok) {
        const msg = importTextFailMessage(result.reason);
        if (msg) toast.error(msg);
        return;
      }
      updateTask(task.id, { description: result.data });
      toast.success("Description imported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import");
    } finally {
      setMdBusy(false);
    }
  };

  return (
    <DetailPanel>
      <DetailPanelHeader
        title="Task details"
        onClose={() => selectTask(null)}
      />

      <DetailPanelBody className="space-y-4">
        <div>
          <EditableName
            key={task.id}
            value={task.name}
            onChange={(e) => updateTask(task.id, { name: e.target.value })}
            className="h-10 border-transparent bg-transparent px-1 text-base font-semibold focus-visible:border-border focus-visible:bg-card"
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            View
          </p>
          <div className="flex gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 min-w-0 flex-1 px-2 text-[11px]"
                  onClick={() => openGroupGraph(task.groupId)}
                >
                  <Network className="h-3 w-3 shrink-0" />
                  <span className="truncate">Task group</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>View task groups graph</TooltipContent>
            </Tooltip>
            {hasDependencyLinks && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 min-w-0 flex-1 px-2 text-[11px]"
                    onClick={() => openEgoGraph(task.id)}
                  >
                    <Network className="h-3 w-3 shrink-0" />
                    <span className="truncate">Relationships</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>View relationship graph</TooltipContent>
              </Tooltip>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 w-full px-2 text-[11px]"
            onClick={() => openTaskChecklist(task.id)}
          >
            <ListChecks className="h-3 w-3" />
            Checklist
          </Button>
        </div>

        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={task.status}
            onValueChange={(v) => onStatus(v as TaskStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem
                value="completed"
                disabled={isBlockedByDeps(
                  task,
                  allTasks.filter((t) => t.projectId === task.projectId),
                )}
              >
                Completed
              </SelectItem>
            </SelectContent>
          </Select>
          {task.status !== "completed" &&
            isBlockedByDeps(
              task,
              allTasks.filter((t) => t.projectId === task.projectId),
            ) && (
              <p className="text-[10px] text-muted-foreground">
                Waiting on:{" "}
                {incompleteDependencies(
                  task,
                  allTasks.filter((t) => t.projectId === task.projectId),
                )
                  .map((d) => d.name)
                  .join(", ")}
              </p>
            )}
        </div>

        {(() => {
          const pool = allTasks.filter((t) => t.projectId === task.projectId);
          const score = computePriority(task, pool);
          const max = maxPriority(pool);
          const band = priorityBand(score, max);
          return (
            <Section>
              <div className="flex items-baseline justify-between gap-2">
                <Label>Auto priority</Label>
                <span
                  className={
                    "text-sm font-semibold tabular prio-score-" + band
                  }
                >
                  {score}
                  <span className="ml-1 text-[11px] font-medium text-muted-foreground">
                    / {max} · {priorityLabel(score, max)}
                  </span>
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className={"h-full rounded-full transition-all prio-bar-" + band}
                  style={{
                    width: `${Math.max(4, Math.round((score / Math.max(max, 1)) * 100))}%`,
                  }}
                />
              </div>
              <p className="text-[10px] leading-snug text-muted-foreground">
                Node weight: this task plus everything that rides on it. The
                start of a chain is always the highest. No 100 cap.
              </p>
            </Section>
          );
        })()}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label="Due date">
            <DateField
              value={task.dueDate ?? ""}
              onChange={(v) =>
                updateTask(task.id, { dueDate: v || null })
              }
            />
          </Field>
          <Field label="Task group">
            <GroupSelect
              projectId={task.projectId}
              value={task.groupId}
              onChange={(groupId) => updateTask(task.id, { groupId })}
            />
          </Field>
        </div>

        <div className="w-full min-w-0 max-w-full space-y-1.5 overflow-hidden">
          <div className="flex min-w-0 max-w-full items-center justify-between gap-2">
            <Label>Description</Label>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={mdBusy}
                className="text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
                onClick={() => void importDescriptionMd()}
              >
                Import .md
              </button>
              <button
                type="button"
                disabled={mdBusy}
                className="text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
                onClick={() => void exportDescriptionMd()}
              >
                Export .md
              </button>
            </div>
          </div>
          <MarkdownSurface
            documentKey={task.id}
            value={task.description}
            onChange={(description) => updateTask(task.id, { description })}
            placeholder="Click to add a description…"
            bordered
            minHeight="min-h-[5.5rem] sm:min-h-[120px]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label>Tags</Label>
            <button
              type="button"
              className="text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() => setEditTagsOpen(true)}
            >
              Edit tags
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {tags.map((tag) => {
              const on = task.tagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => {
                    const tagIds = on
                      ? task.tagIds.filter((id) => id !== tag.id)
                      : [...task.tagIds, tag.id];
                    updateTask(task.id, { tagIds });
                  }}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px] transition-opacity",
                    on ? "opacity-100" : "opacity-45 hover:opacity-80",
                  )}
                  style={{
                    borderColor: `${tag.color}55`,
                    backgroundColor: on ? `${tag.color}22` : "transparent",
                    color: tag.color,
                  }}
                >
                  {tag.name}
                </button>
              );
            })}
          </div>
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!tagInput.trim()) return;
              const existing = tags.find(
                (t) => t.name === tagInput.trim().toLowerCase(),
              );
              const id =
                existing?.id ?? createTag(task.projectId, tagInput.trim());
              if (!task.tagIds.includes(id)) {
                updateTask(task.id, { tagIds: [...task.tagIds, id] });
              }
              setTagInput("");
            }}
          >
            <Input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Add tag…"
              className="h-8"
            />
            <Button type="submit" size="icon-sm" variant="secondary">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </form>
        </div>

        <TaskRelationshipsEditor
          centers={[task]}
          projectTasks={projectTasks}
          projects={layerProjects}
          impliedDepIds={impliedDepIds}
          label={
            <span className="inline-flex items-center gap-1">
              <Link2 className="h-3 w-3" />
              Relationships
            </span>
          }
        />

        <div className="w-full min-w-0 max-w-full space-y-3">
          <div className="min-w-0 max-w-full space-y-1.5">
            <Label>Created</Label>
            <DateField
              value={task.createdAt?.slice(0, 10) ?? ""}
              onChange={(v) => {
                if (!v) return;
                updateTask(task.id, { createdAt: `${v}T12:00:00.000Z` });
              }}
            />
            <p className="text-[10px] text-muted-foreground">
              Auto-set on create · editable
            </p>
          </div>
          <div className="min-w-0 max-w-full space-y-1.5">
            <Label>Completed</Label>
            <DateField
              readOnly
              value={
                task.completedAt ? formatDate(task.completedAt) : null
              }
              emptyLabel="—"
            />
          </div>
        </div>

        {task.status === "completed" && (
          <div className="space-y-1.5">
            <Label>Completion image</Label>
            {safeImageSrc(task.completionImage) ? (
              <div className="space-y-2">
                <img
                  src={safeImageSrc(task.completionImage)!}
                  alt="Completion"
                  className="max-h-40 w-full rounded-lg border border-border object-cover"
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => attachCompletionImage(task.id, null)}
                >
                  Remove image
                </Button>
              </div>
            ) : (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 1_500_000) return;
                    if (!file.type.startsWith("image/") || /svg/i.test(file.type)) return;
                    const url = await readFileAsDataUrl(file);
                    const safe = safeImageSrc(url);
                    if (safe) attachCompletionImage(task.id, safe);
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Attach image
                </Button>
              </>
            )}
          </div>
        )}

        <div className="rounded-xl border border-border bg-card p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            AI helpers
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={applySuggestedTags}>
              Suggest tags
            </Button>
            <Button size="sm" variant="secondary" onClick={applyRelatedTasks}>
              Break into tasks
            </Button>
          </div>
          {aiMsg && (
            <p className="mt-2 text-[11px] text-muted-foreground">{aiMsg}</p>
          )}
        </div>

        {/* Related groups — cross-group navigation */}
        <div className="space-y-3 border-t border-border pt-3">
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1 text-muted-foreground">
              <ArrowDownLeft className="h-3 w-3" />
              Depends on (task groups)
            </Label>
            {dependsOnGroups.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                No relationships
              </p>
            ) : (
              <div className="space-y-1.5">
                {dependsOnGroups.map(({ groupId, tasks }) => (
                  <div
                    key={groupId}
                    className="rounded-lg border border-border bg-card/60 p-2"
                  >
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 text-left text-xs font-medium hover:text-primary"
                      onClick={() => openEgoGraph(task.id)}
                    >
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ background: groupColor(groupId, groups) }}
                      />
                      {groupName(groupId)}
                      <span className="ml-auto text-[10px] text-muted-foreground tabular">
                        {tasks.length}
                      </span>
                    </button>
                    <ul className="mt-1 space-y-0.5 pl-4">
                      {tasks.map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() => selectTask(t.id)}
                          >
                            {t.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1 text-muted-foreground">
              <ArrowUpRight className="h-3 w-3" />
              Precedes (task groups)
            </Label>
            {neededByGroups.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Nothing depends on this yet
              </p>
            ) : (
              <div className="space-y-1.5">
                {neededByGroups.map(({ groupId, tasks }) => (
                  <div
                    key={groupId}
                    className="rounded-lg border border-border bg-card/60 p-2"
                  >
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 text-left text-xs font-medium hover:text-primary"
                      onClick={() => openEgoGraph(task.id)}
                    >
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ background: groupColor(groupId, groups) }}
                      />
                      {groupName(groupId)}
                      <span className="ml-auto text-[10px] text-muted-foreground tabular">
                        {tasks.length}
                      </span>
                    </button>
                    <ul className="mt-1 space-y-0.5 pl-4">
                      {tasks.map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() => selectTask(t.id)}
                          >
                            {t.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DetailPanelBody>

      <div className="border-t border-border p-3">
        <Button
          variant="destructive"
          size="sm"
          className="w-full"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete task
        </Button>
      </div>

      {task && (
        <TagsEditorDialog
          projectId={task.projectId}
          open={editTagsOpen}
          onOpenChange={setEditTagsOpen}
          onTagCreated={(id) => {
            if (!task.tagIds.includes(id)) {
              updateTask(task.id, { tagIds: [...task.tagIds, id] });
            }
          }}
        />
      )}

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete task?</DialogTitle>
            <DialogDescription>
              “{task.name}” will be permanently removed. This cannot be undone.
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
                deleteTask(task.id);
                setConfirmDelete(false);
              }}
            >
              Delete task
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DetailPanel>
  );
}


export function TaskDetail() {
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const tasks = useStore((s) => s.tasks);
  const selected = tasks.filter((t) => selectedTaskIds.includes(t.id));
  if (selected.length > 1) {
    return <MultiTaskDetail tasks={selected} />;
  }
  return <SingleTaskDetail />;
}
