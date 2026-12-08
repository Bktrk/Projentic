import { useState } from "react";
import { Circle, CircleCheck } from "lucide-react";
import type { Task, Tag } from "@/lib/types";
import { computePriority, maxPriority, priorityBand } from "@/lib/priority";
import { incompleteDependencies, isBlockedByDeps } from "@/lib/deps";
import { useStore } from "@/lib/store";
import { Badge } from "@/components/ui/badge";
import { DragHandle } from "@/components/ui/drag-handle";
import { ListRow, ListRowTitle } from "@/components/ui/list-row";
import { IconButton } from "@/components/ui/button";
import { formatRelative, cn } from "@/lib/utils";
import {
  dropIndicatorClassName,
  dropModeFromEvent,
  startGripDrag,
  type DropMode,
} from "@/lib/drag-drop";

export function TaskRow({
  task,
  tags,
  draggable = false,
  isDragSource = false,
  dropMode = null,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  task: Task;
  tags: Tag[];
  draggable?: boolean;
  isDragSource?: boolean;
  dropMode?: DropMode | null;
  onDragStart?: (id: string) => void;
  onDragOver?: (e: React.DragEvent, id: string, mode: DropMode) => void;
  onDrop?: (id: string, mode: DropMode) => void;
  onDragEnd?: () => void;
}) {
  const selectTask = useStore((s) => s.selectTask);
  const toggleTaskSelection = useStore((s) => s.toggleTaskSelection);
  const selectedIds = useStore((s) => s.selectedTaskIds);
  const setTaskStatus = useStore((s) => s.setTaskStatus);
  const allTasks = useStore((s) => s.tasks);
  const [dragging, setDragging] = useState(false);

  const taskTags = tags.filter((t) => task.tagIds.includes(t.id));
  const selected = selectedIds.includes(task.id);
  const isDone = task.status === "completed";
  const isTarget = dropMode != null;
  const pool = allTasks.filter((t) => t.projectId === task.projectId);
  const prio = computePriority(task, pool);
  const prioMax = maxPriority(pool);
  const band = priorityBand(prio, prioMax);
  const blocked = !isDone && isBlockedByDeps(task, pool);
  const blockedBy = blocked ? incompleteDependencies(task, pool) : [];

  const cycleStatus = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isDone && blocked) return;
    setTaskStatus(task.id, isDone ? "active" : "completed");
  };

  return (
    <div>
      {isTarget && dropMode === "before" && (
        <div className={cn(dropIndicatorClassName(), "mx-1.5")} />
      )}
      <ListRow
        selected={selected}
        locked={blocked}
        completed={isDone}
        dragging={isDragSource || dragging}
        dropTarget={isTarget}
        dropMode={dropMode}
        data-drop-id={task.id}
        onDragOver={(e) => {
          e.preventDefault();
          const mode = dropModeFromEvent(e, e.currentTarget as HTMLElement);
          onDragOver?.(e, task.id, mode);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const mode = dropModeFromEvent(e, e.currentTarget as HTMLElement);
          onDrop?.(task.id, mode);
          setDragging(false);
        }}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleTaskSelection(task.id);
          } else {
            selectTask(task.id);
          }
        }}
        className="task-row group data-[drag-source]:opacity-50 data-[drop-over]:bg-primary/10 data-[drop-over]:ring-1 data-[drop-over]:ring-primary/30 data-[drop-mode=before]:border-t-2 data-[drop-mode=before]:border-primary data-[drop-mode=after]:border-b-2 data-[drop-mode=after]:border-primary"
      >
        {draggable && (
          <DragHandle
            draggable
            className="opacity-0 group-hover:opacity-60 max-md:opacity-60"
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget.closest("[data-drop-id]") as HTMLElement | null)?.setAttribute("data-drag-source", "");
              startGripDrag(e, [task.id], "task");
              setDragging(true);
              onDragStart?.(task.id);
            }}
            onDragStart={(e) => {
              e.stopPropagation();
              const dt = (e as unknown as React.DragEvent).dataTransfer;
              if (dt) {
                dt.effectAllowed = "move";
                dt.setData("text/plain", task.id);
              }
              setDragging(true);
              onDragStart?.(task.id);
            }}
            onDragEnd={(e) => {
              e.stopPropagation();
              setDragging(false);
              onDragEnd?.();
            }}
            onClick={(e) => e.stopPropagation()}
          />
        )}

        <IconButton
          type="button"
          onClick={cycleStatus}
          disabled={blocked}
          size="icon-xs"
          className={cn(blocked && "cursor-not-allowed opacity-40")}
          aria-label={
            blocked
              ? `Blocked: waiting on ${blockedBy.map((d) => d.name).join(", ")}`
              : `Status: ${task.status}`
          }
          title={
            blocked
              ? `Complete dependencies first: ${blockedBy.map((d) => d.name).join(", ")}`
              : isDone
                ? "Mark active"
                : "Mark complete"
          }
        >
          {isDone ? (
            <CircleCheck className="h-4 w-4 text-success" />
          ) : (
            <Circle className={cn("h-4 w-4", `prio-score-${band}`)} />
          )}
        </IconButton>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <ListRowTitle completed={isDone} locked={blocked}>
              {task.name}
            </ListRowTitle>
            {!isDone && (
              <span
                className={cn(
                  "hidden text-[10px] font-medium tabular tracking-wide sm:inline",
                  `prio-score-${band}`,
                )}
                title={`Auto priority ${prio} · ${prioMax} at the chain start`}
              >
                P{prio}
              </span>
            )}
          </div>
          {taskTags.length > 0 && (
            <div className="mt-0.5 flex flex-wrap gap-1">
              {taskTags.map((tag) => (
                <Badge
                  key={tag.id}
                  variant="secondary"
                  className="h-4 px-1.5 text-[10px]"
                  style={{
                    color: tag.color,
                    borderColor: `${tag.color}44`,
                    backgroundColor: `${tag.color}18`,
                  }}
                >
                  {tag.name}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {task.dueDate && (
          <span className="shrink-0 text-[11px] tabular text-muted-foreground">
            {formatRelative(task.dueDate)}
          </span>
        )}
      </ListRow>
      {isTarget && dropMode === "after" && (
        <div className={cn(dropIndicatorClassName(), "mx-1.5")} />
      )}
    </div>
  );
}
