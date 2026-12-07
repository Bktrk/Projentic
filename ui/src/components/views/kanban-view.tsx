import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useStore } from "@/lib/store";
import {
  useLayerGroups,
  useLayerTasks,
  useLayerTags,
} from "@/lib/selectors";
import { KANBAN_COLUMNS, groupColor, type KanbanColumnId, type Task } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { formatRelative, cn } from "@/lib/utils";
import { isBlockedByDeps, isLockedTask } from "@/lib/deps";
import { flattenGroupTree } from "@/lib/group-tree";
import {
  beginPointerDrag,
  hitPointerDrop,
  onPointerDrop,
  subscribePointerDrag,
} from "@/lib/drag-drop";
import { CircleCheck, Eye, EyeOff, Lock } from "lucide-react";

function isLockedCard(task: Task, all: Task[]): boolean {
  return isLockedTask(task, all);
}

type GhostMeta = {
  offsetX: number;
  offsetY: number;
  width: number;
};

function moveGhost(el: HTMLDivElement | null, meta: GhostMeta | null, x: number, y: number) {
  if (!el || !meta) return;
  el.style.transform = `translate3d(${x - meta.offsetX}px, ${y - meta.offsetY}px, 0)`;
}

function KanbanDragGhost({
  task,
  extra,
  width,
  ghostRef,
}: {
  task: Task;
  extra: number;
  width: number;
  ghostRef: RefObject<HTMLDivElement | null>;
}) {
  const done = task.status === "completed";
  return createPortal(
    <div
      ref={ghostRef}
      className="pointer-events-none fixed left-0 top-0 z-[200] will-change-transform"
      style={{ width }}
    >
      <div className="rounded-lg border border-primary/35 bg-[var(--app-elevated)] p-2.5 shadow-md ring-1 ring-primary/25">
        <div className="flex items-start gap-2">
          {done && (
            <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
          )}
          <p
            className={cn(
              "text-sm font-medium leading-snug",
              done && "line-through decoration-muted-foreground/80",
            )}
          >
            {task.name}
          </p>
        </div>
        {extra > 0 && (
          <p className="mt-1.5 text-[10px] font-medium text-primary">
            +{extra} more
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function KanbanView({ search = "" }: { search?: string }) {
  const projectId = useStore((s) => s.activeProjectId);
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const tags = useLayerTags();
  const toggleTaskSelection = useStore((s) => s.toggleTaskSelection);
  const moveTaskKanban = useStore((s) => s.moveTaskKanban);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const selectedSet = useMemo(() => new Set(selectedTaskIds), [selectedTaskIds]);

  const [dragIds, setDragIds] = useState<string[]>([]);
  const [overCol, setOverCol] = useState<KanbanColumnId | null>(null);
  const [dragGhost, setDragGhost] = useState<{
    leadId: string;
    extra: number;
    width: number;
  } | null>(null);
  const ghostElRef = useRef<HTMLDivElement | null>(null);
  const ghostMetaRef = useRef<GhostMeta | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const overColPendingRef = useRef<KanbanColumnId | null | undefined>(undefined);
  const overColRafRef = useRef(0);
  const pressRef = useRef<{
    id: string;
    x: number;
    y: number;
    dragged: boolean;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    width: number;
  } | null>(null);
  const selectedTaskIdsRef = useRef(selectedTaskIds);
  selectedTaskIdsRef.current = selectedTaskIds;
  const selectedSetRef = useRef(selectedSet);
  selectedSetRef.current = selectedSet;
  /** Locked To Do cards are hidden by default */
  const [showLocked, setShowLocked] = useState(false);

  const q = search.trim().toLowerCase();
  const list = useMemo(() => {
    let rows = tasks;
    if (q) {
      rows = rows.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q),
      );
    }
    return rows;
  }, [tasks, q]);

  const lockedCount = useMemo(
    () => list.filter((t) => isLockedCard(t, tasks)).length,
    [list, tasks],
  );

  const orderedGroups = useMemo(
    () => (projectId ? flattenGroupTree(groups, projectId) : []),
    [groups, projectId],
  );

  /** Per column: group sections in outline order; unlocked first, locked last */
  const byColGrouped = useMemo(() => {
    const result: Record<
      KanbanColumnId,
      Array<{ groupId: string; name: string; color: string; tasks: Task[] }>
    > = {
      todo: [],
      in_progress: [],
      done: [],
    };

    for (const col of KANBAN_COLUMNS) {
      const colTasks = list.filter((t) => t.kanbanColumn === col.id);
      for (const g of orderedGroups) {
        let gt = colTasks.filter((t) => t.groupId === g.id);
        if (!showLocked) {
          gt = gt.filter((t) => !isLockedCard(t, tasks));
        } else {
          // unlocked first, locked at bottom
          gt = [...gt].sort((a, b) => {
            const la = isLockedCard(a, tasks) ? 1 : 0;
            const lb = isLockedCard(b, tasks) ? 1 : 0;
            if (la !== lb) return la - lb;
            return a.order - b.order;
          });
        }
        if (gt.length === 0) continue;
        if (!showLocked) {
          gt = [...gt].sort((a, b) => a.order - b.order);
        }
        result[col.id].push({
          groupId: g.id,
          name: g.name,
          color: groupColor(g.id, groups),
          tasks: gt,
        });
      }
      // orphan tasks (missing group)
      const known = new Set(orderedGroups.map((g) => g.id));
      let orphans = colTasks.filter((t) => !known.has(t.groupId));
      if (!showLocked) {
        orphans = orphans.filter((t) => !isLockedCard(t, tasks));
      } else {
        orphans = [...orphans].sort((a, b) => {
          const la = isLockedCard(a, tasks) ? 1 : 0;
          const lb = isLockedCard(b, tasks) ? 1 : 0;
          if (la !== lb) return la - lb;
          return a.order - b.order;
        });
      }
      if (orphans.length) {
        result[col.id].push({
          groupId: "__orphan__",
          name: "No task group",
          color: "var(--app-muted)",
          tasks: orphans,
        });
      }
    }
    return result;
  }, [list, orderedGroups, showLocked, tasks]);

  const moveMany = (ids: string[], colId: KanbanColumnId) => {
    for (const id of ids) {
      const task = tasks.find((t) => t.id === id);
      if (!task) continue;
      if (colId !== task.kanbanColumn && isLockedTask(task, tasks)) continue;
      moveTaskKanban(id, colId);
    }
  };

  const moveManyRef = useRef(moveMany);
  moveManyRef.current = moveMany;

  const parseDragIds = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === "string");
      }
    } catch {
      /* single id */
    }
    return raw ? [raw] : [];
  };

  const clearDragUi = () => {
    setDragIds([]);
    setOverCol(null);
    setDragGhost(null);
    ghostMetaRef.current = null;
    overColPendingRef.current = undefined;
    if (overColRafRef.current) {
      cancelAnimationFrame(overColRafRef.current);
      overColRafRef.current = 0;
    }
  };

  const scheduleOverCol = (col: KanbanColumnId | null) => {
    overColPendingRef.current = col;
    if (overColRafRef.current) return;
    overColRafRef.current = requestAnimationFrame(() => {
      overColRafRef.current = 0;
      if (overColPendingRef.current !== undefined) {
        setOverCol(overColPendingRef.current);
        overColPendingRef.current = undefined;
      }
    });
  };

  useLayoutEffect(() => {
    if (!dragGhost) return;
    moveGhost(
      ghostElRef.current,
      ghostMetaRef.current,
      pointerRef.current.x,
      pointerRef.current.y,
    );
  }, [dragGhost]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY };

      const press = pressRef.current;
      if (press && !press.dragged && e.pointerId === press.pointerId) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 8) {
          press.dragged = true;
          const sel = selectedSetRef.current;
          const ids = sel.has(press.id)
            ? [...selectedTaskIdsRef.current]
            : [press.id];
          ghostMetaRef.current = {
            offsetX: press.offsetX,
            offsetY: press.offsetY,
            width: press.width,
          };
          setDragIds(ids);
          setDragGhost({
            leadId: ids[0]!,
            extra: Math.max(0, ids.length - 1),
            width: press.width,
          });
          beginPointerDrag(ids, "kanban", press.x, press.y);
          moveGhost(ghostElRef.current, ghostMetaRef.current, e.clientX, e.clientY);
        }
      }

      if (press?.dragged && e.pointerId === press.pointerId) {
        moveGhost(ghostElRef.current, ghostMetaRef.current, e.clientX, e.clientY);
      }

      const hit = hitPointerDrop(e.clientX, e.clientY);
      scheduleOverCol(hit?.zone === "col" ? (hit.id as KanbanColumnId) : null);
    };

    const onUp = (e: PointerEvent) => {
      const press = pressRef.current;
      if (!press || e.pointerId !== press.pointerId) return;
      if (!press.dragged) {
        pressRef.current = null;
        return;
      }
      requestAnimationFrame(() => {
        if (pressRef.current?.pointerId === press.pointerId) {
          pressRef.current = null;
        }
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  useEffect(() => {
    return onPointerDrop(({ ids, hit }) => {
      if (hit?.zone !== "col") return;
      if (!ids.length) return;
      moveManyRef.current(ids, hit.id as KanbanColumnId);
      clearDragUi();
    });
  }, []);

  useEffect(() => {
    return subscribePointerDrag((ids) => {
      if (!ids.length) clearDragUi();
    });
  }, []);

  if (!projectId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Select a project
      </div>
    );
  }

  const ghostTask = dragGhost
    ? tasks.find((t) => t.id === dragGhost.leadId)
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {ghostTask && dragGhost && (
        <KanbanDragGhost
          task={ghostTask}
          extra={dragGhost.extra}
          width={dragGhost.width}
          ghostRef={ghostElRef}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
        <Button
          size="sm"
          variant={showLocked ? "secondary" : "outline"}
          className="h-7 gap-1.5 text-xs"
          onClick={() => setShowLocked((v) => !v)}
        >
          {showLocked ? (
            <Eye className="h-3.5 w-3.5" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" />
          )}
          {showLocked ? "Hide locked" : "Unhide locked"}
          {lockedCount > 0 && (
            <span className="tabular text-muted-foreground">
              ({lockedCount})
            </span>
          )}
        </Button>
        <p className="text-[11px] text-muted-foreground">
          Grouped like Outline. Locked cards (open dependencies) stay hidden
          until you unhide them — including In Progress.
        </p>
      </div>

      <div className="flex flex-1 gap-3 overflow-x-auto p-3 sm:p-4">
        {KANBAN_COLUMNS.map((col) => {
          const sections = byColGrouped[col.id];
          const visibleCount = sections.reduce((n, s) => n + s.tasks.length, 0);
          return (
            <div
              key={col.id}
              data-drop-col={col.id}
              className={cn(
                "flex min-w-[12rem] flex-1 flex-col rounded-xl border border-border bg-card/60",
                overCol === col.id && "ring-1 ring-primary/40",
              )}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOverCol(col.id);
              }}
              onDragLeave={() => setOverCol((c) => (c === col.id ? null : c))}
              onDrop={(e) => {
                e.preventDefault();
                const ids = parseDragIds(
                  e.dataTransfer.getData("text/plain"),
                );
                const pack = ids.length ? ids : dragIds;
                if (pack.length) moveMany(pack, col.id);
                clearDragUi();
              }}
            >
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {col.label}
                </h3>
                <span className="text-[10px] text-muted-foreground tabular">
                  {visibleCount}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-2">
                {sections.length === 0 && (
                  <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
                    Empty
                  </p>
                )}
                {sections.map((section) => (
                  <div key={`${col.id}-${section.groupId}`} className="space-y-1.5">
                    <div className="flex items-center gap-1.5 px-0.5">
                      <ColorDot color={section.color} />
                      <MiddleTruncate className="min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {section.name}
                      </MiddleTruncate>
                      <span className="text-[10px] tabular text-muted-foreground/70">
                        {section.tasks.length}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {section.tasks.map((task) => {
                        const taskTags = tags.filter((t) =>
                          task.tagIds.includes(t.id),
                        );
                        const done = task.status === "completed";
                        const locked = isLockedCard(task, tasks);
                        return (
                          <div
                            key={task.id}
                            data-task-id={task.id}
                            onPointerDown={(e) => {
                              if (locked || e.button !== 0) return;
                              const rect = (
                                e.currentTarget as HTMLElement
                              ).getBoundingClientRect();
                              pressRef.current = {
                                id: task.id,
                                x: e.clientX,
                                y: e.clientY,
                                dragged: false,
                                pointerId: e.pointerId,
                                offsetX: e.clientX - rect.left,
                                offsetY: e.clientY - rect.top,
                                width: rect.width,
                              };
                            }}
                            onClick={() => {
                              if (pressRef.current?.dragged) return;
                              toggleTaskSelection(task.id);
                            }}
                            className={cn(
                              "rounded-lg border border-border bg-[var(--app-elevated)] p-2.5 shadow-sm transition-colors hover:border-border-strong select-none",
                              locked
                                ? "cursor-not-allowed opacity-70"
                                : "cursor-grab active:cursor-grabbing",
                              selectedSet.has(task.id) &&
                                "border-primary/50 ring-1 ring-primary/30",
                              dragIds.includes(task.id) &&
                                "pointer-events-none touch-none opacity-40",
                            )}
                            title={
                              locked
                                ? "Locked: complete dependencies before moving this card"
                                : undefined
                            }
                          >
                            <div className="flex items-start gap-2">
                              {done && (
                                <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                              )}
                              {locked && (
                                <Lock className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                              )}
                              <p
                                className={cn(
                                  "text-sm font-medium leading-snug",
                                  done &&
                                    "line-through decoration-muted-foreground/80",
                                  locked &&
                                    "text-muted-foreground opacity-55",
                                )}
                              >
                                {task.name}
                              </p>
                            </div>
                            {taskTags.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {taskTags.map((tag) => (
                                  <Badge
                                    key={tag.id}
                                    variant="secondary"
                                    className="h-4 px-1.5 text-[10px]"
                                    style={{ color: tag.color }}
                                  >
                                    {tag.name}
                                  </Badge>
                                ))}
                              </div>
                            )}
                            {task.dueDate && (
                              <p className="mt-2 text-[10px] text-muted-foreground">
                                {formatRelative(task.dueDate)}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
