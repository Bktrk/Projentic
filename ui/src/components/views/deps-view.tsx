import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelRightOpen, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerGroups, useLayerTasks } from "@/lib/selectors";
import { groupColor, type Task, type TaskGroup } from "@/lib/types";
import { applyDependsOnKeepUtilize, dependentsOf } from "@/lib/deps";
import { useOverflows } from "@/lib/use-overflows";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  TaskSidePanel,
  readTaskDragIds,
} from "@/components/tasks/task-side-panel";
import { hitPointerDrop, onPointerDrop } from "@/lib/drag-drop";
import { cn } from "@/lib/utils";

type DropHalf = "left" | "right" | "center" | "under" | "over" | null;

type GroupLite = Pick<TaskGroup, "id" | "color" | "parentId" | "colorOffset">;

function intersectIds(sets: string[][]): string[] {
  if (sets.length === 0) return [];
  let out = new Set(sets[0]);
  for (let i = 1; i < sets.length; i++) {
    const next = new Set(sets[i]);
    out = new Set([...out].filter((id) => next.has(id)));
  }
  return [...out];
}

function resolveTasks(ids: string[], byId: Map<string, Task>): Task[] {
  return ids.map((id) => byId.get(id)).filter((t): t is Task => !!t);
}

export function DepsView() {
  const projectId = useStore((s) => s.activeProjectId);
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const updateTask = useStore((s) => s.updateTask);
  const [panelOpen, setPanelOpen] = useState(true);
  const [centerIds, setCenterIds] = useState<string[]>([]);
  const [hoverHalf, setHoverHalf] = useState<DropHalf>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const centerSet = useMemo(() => new Set(centerIds), [centerIds]);

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const centerTasks = centerIds
    .map((id) => byId.get(id))
    .filter((t): t is Task => !!t);

  const leftTasks = useMemo(() => {
    const sets = centerTasks.map((t) =>
      (t.dependsOnIds ?? []).filter((id) => !centerSet.has(id)),
    );
    return resolveTasks(intersectIds(sets), byId);
  }, [centerTasks, centerSet, byId]);

  const rightTasks = useMemo(() => {
    const sets = centerTasks.map((c) =>
      dependentsOf(c.id, tasks)
        .map((t) => t.id)
        .filter((id) => !centerSet.has(id)),
    );
    return resolveTasks(intersectIds(sets), byId);
  }, [centerTasks, centerSet, byId, tasks]);

  const overTasks = useMemo(() => {
    const sets = centerTasks.map((t) => {
      const chain = new Set(t.dependsOnIds ?? []);
      return (t.utilizeIds ?? []).filter(
        (id) => !centerSet.has(id) && !chain.has(id),
      );
    });
    return resolveTasks(intersectIds(sets), byId);
  }, [centerTasks, centerSet, byId]);

  const underTasks = useMemo(() => {
    const sets = centerTasks.map((t) => {
      const solid = new Set([
        ...(t.dependsOnIds ?? []),
        ...(t.utilizeIds ?? []),
      ]);
      return (t.mayUtilizeIds ?? []).filter(
        (id) => !centerSet.has(id) && !solid.has(id),
      );
    });
    return resolveTasks(intersectIds(sets), byId);
  }, [centerTasks, centerSet, byId]);

  const groupById = useMemo(
    () => new Map(groups.map((g) => [g.id, g])),
    [groups],
  );

  const halfFromEvent = (e: React.DragEvent): DropHalf => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    return x < rect.width / 2 ? "left" : "right";
  };

  const halfFromPoint = (clientX: number, clientY: number): DropHalf => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    return clientX - rect.left < rect.width / 2 ? "left" : "right";
  };

  const applyDrop = (ids: string[], half: DropHalf) => {
    const selected = useStore.getState().selectedTaskIds;
    const incoming = ids.some((id) => selected.includes(id))
      ? [...new Set([...selected, ...ids])]
      : ids;
    const valid = incoming.filter((id) => byId.has(id));
    if (valid.length === 0) return;

    if (half === "center" || centerTasks.length === 0) {
      setCenterIds((prev) => [...new Set([...prev, ...valid])]);
      clearTaskSelection();
      return;
    }

    let working = tasks;
    let chainWarned = false;
    const warnChain = () => {
      if (chainWarned) return;
      chainWarned = true;
      toast.error("Already on the dependency chain");
    };

    if (half === "left") {
      for (const center of centerTasks) {
        const accepted = valid.filter((id) => !centerSet.has(id));
        if (accepted.length === 0) continue;
        const { dependsOnIds: kept, utilizeIds: util } = applyDependsOnKeepUtilize(
          center.dependsOnIds ?? [],
          accepted,
          center.id,
          working,
          center.utilizeIds ?? [],
        );
        const may = (center.mayUtilizeIds ?? []).filter(
          (id) => !kept.includes(id) && !util.includes(id),
        );
        updateTask(center.id, {
          dependsOnIds: kept,
          utilizeIds: util,
          mayUtilizeIds: may,
        });
        working = working.map((t) =>
          t.id === center.id
            ? { ...t, dependsOnIds: kept, utilizeIds: util, mayUtilizeIds: may }
            : t,
        );
      }
    } else if (half === "right") {
      for (const id of valid) {
        if (centerSet.has(id)) continue;
        const t = byId.get(id);
        if (!t) continue;
        const accepted = centerTasks.map((center) => center.id);
        if (accepted.length === 0) continue;
        const { dependsOnIds: kept, utilizeIds: util } = applyDependsOnKeepUtilize(
          t.dependsOnIds ?? [],
          accepted,
          id,
          working,
          t.utilizeIds ?? [],
        );
        const may = (t.mayUtilizeIds ?? []).filter(
          (x) => !kept.includes(x) && !util.includes(x),
        );
        updateTask(id, {
          dependsOnIds: kept,
          utilizeIds: util,
          mayUtilizeIds: may,
        });
        working = working.map((row) =>
          row.id === id
            ? { ...row, dependsOnIds: kept, utilizeIds: util, mayUtilizeIds: may }
            : row,
        );
      }
    } else if (half === "over") {
      for (const center of centerTasks) {
        const chain = new Set(center.dependsOnIds ?? []);
        let util = [...(center.utilizeIds ?? [])];
        let may = [...(center.mayUtilizeIds ?? [])];
        let changed = false;
        for (const id of valid) {
          if (centerSet.has(id) || util.includes(id)) continue;
          if (chain.has(id)) {
            warnChain();
            continue;
          }
          util = [...util, id];
          may = may.filter((x) => x !== id);
          changed = true;
        }
        if (changed) {
          updateTask(center.id, { utilizeIds: util, mayUtilizeIds: may });
        }
      }
    } else if (half === "under") {
      for (const center of centerTasks) {
        const chain = new Set(center.dependsOnIds ?? []);
        let util = [...(center.utilizeIds ?? [])];
        let may = [...(center.mayUtilizeIds ?? [])];
        let changed = false;
        for (const id of valid) {
          if (centerSet.has(id) || may.includes(id)) continue;
          if (chain.has(id)) {
            warnChain();
            continue;
          }
          may = [...may, id];
          util = util.filter((x) => x !== id);
          changed = true;
        }
        if (changed) {
          updateTask(center.id, { utilizeIds: util, mayUtilizeIds: may });
        }
      }
    }
    clearTaskSelection();
  };

  const applyDropRef = useRef(applyDrop);
  applyDropRef.current = applyDrop;

  useEffect(() => {
    let hot: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      const hit = hitPointerDrop(e.clientX, e.clientY);
      const next = hit?.zone === "rel" ? hit.el : null;
      if (hot === next) return;
      if (hot) delete hot.dataset.dropOver;
      hot = next;
      if (next) next.dataset.dropOver = "";
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (hot) delete hot.dataset.dropOver;
    };
  }, []);

  useEffect(() => {
    return onPointerDrop(({ ids, hit, clientX, clientY }) => {
      if (hit?.zone === "rel") {
        applyDropRef.current(ids, hit.id as DropHalf);
        return;
      }
      if (hit) return;
      const half = halfFromPoint(clientX, clientY);
      if (half) applyDropRef.current(ids, half);
    });
  }, []);

  const unlinkLeft = (depId: string) => {
    for (const center of centerTasks) {
      if (!center.dependsOnIds.includes(depId)) continue;
      updateTask(center.id, {
        dependsOnIds: center.dependsOnIds.filter((id) => id !== depId),
      });
    }
  };

  const unlinkRight = (depId: string) => {
    const t = byId.get(depId);
    if (!t) return;
    updateTask(depId, {
      dependsOnIds: t.dependsOnIds.filter((id) => !centerSet.has(id)),
    });
  };

  const unlinkOver = (otherId: string) => {
    for (const center of centerTasks) {
      if (!(center.utilizeIds ?? []).includes(otherId)) continue;
      updateTask(center.id, {
        utilizeIds: (center.utilizeIds ?? []).filter((id) => id !== otherId),
      });
    }
  };

  const unlinkUnder = (otherId: string) => {
    for (const center of centerTasks) {
      if (!(center.mayUtilizeIds ?? []).includes(otherId)) continue;
      updateTask(center.id, {
        mayUtilizeIds: (center.mayUtilizeIds ?? []).filter((id) => id !== otherId),
      });
    }
  };

  if (!projectId) {
    return (
      <EmptyState
        title="No project selected"
        description="Select a project from the sidebar."
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 px-3 py-2 sm:px-4">
          <p className="hidden text-[11px] text-muted-foreground sm:block">
            Left: depends on · right: precedes · above focus: utilize · below:
            may utilize
          </p>
          <div className="ml-auto flex items-center gap-1">
            {centerIds.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCenterIds([])}
              >
                Clear focus
              </Button>
            )}
            {!panelOpen && (
              <Button
                variant="secondary"
                size="sm"
                className="gap-1"
                onClick={() => setPanelOpen(true)}
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
                Tasks
              </Button>
            )}
          </div>
        </div>

        <div
          ref={boardRef}
          className="relative min-h-0 flex-1 overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setHoverHalf(halfFromEvent(e));
          }}
          onDragLeave={(e) => {
            if (!boardRef.current?.contains(e.relatedTarget as Node)) {
              setHoverHalf(null);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setHoverHalf(null);
            applyDrop(readTaskDragIds(e), halfFromEvent(e));
          }}
        >
          <div className="absolute inset-0 z-[1] grid grid-cols-2">
            <div data-drop-rel="left" className="min-h-0 data-[drop-over]:bg-primary/10" />
            <div data-drop-rel="right" className="min-h-0 data-[drop-over]:bg-primary/10" />
          </div>
          <div className="pointer-events-none absolute inset-0 grid grid-cols-2">
            <div
              className={cn(
                "flex flex-col items-start p-4 transition-colors sm:p-6",
                hoverHalf === "left" && "bg-primary/10",
              )}
            >
              <p
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70",
                  hoverHalf === "left" && "text-primary",
                )}
              >
                Depends on
              </p>
            </div>
            <div
              className={cn(
                "flex flex-col items-end p-4 transition-colors sm:p-6",
                hoverHalf === "right" && "bg-primary/10",
              )}
            >
              <p
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70",
                  hoverHalf === "right" && "text-primary",
                )}
              >
                Precedes
              </p>
            </div>
          </div>

          <div className="pointer-events-none absolute inset-0 grid grid-cols-2 gap-24 px-3 py-12 sm:px-6">
            <ChipLane
              tasks={leftTasks}
              groups={groups}
              align="start"
              onRemove={unlinkLeft}
            />
            <ChipLane
              tasks={rightTasks}
              groups={groups}
              align="end"
              onRemove={unlinkRight}
            />
          </div>

          <div
            data-drop-rel="center"
            className="absolute left-1/2 top-1/2 z-10 flex w-[min(100%-2rem,18rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-stretch gap-2"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setHoverHalf("center");
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setHoverHalf(null);
              applyDrop(readTaskDragIds(e), "center");
            }}
          >
            {centerTasks.length === 0 ? (
              <div
                className={cn(
                  "rounded-xl border border-dashed border-border bg-card/70 px-4 py-8 text-center text-sm text-muted-foreground",
                  hoverHalf === "center" && "border-primary bg-primary/10",
                )}
              >
                Drag tasks here to focus
              </div>
            ) : (
              <>
                <DropPocket
                  title="Utilize"
                  hint="Solid link — keeps stripped chain edges"
                  hover={hoverHalf === "over"}
                  zone="over"
                  tasks={overTasks}
                  groups={groups}
                  groupById={groupById}
                  onRemove={unlinkOver}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setHoverHalf("over");
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setHoverHalf(null);
                    applyDrop(readTaskDragIds(e), "over");
                  }}
                />
                <FocusStack
                  tasks={centerTasks}
                  groups={groups}
                  groupById={groupById}
                  hover={hoverHalf === "center"}
                  onRemove={(id) =>
                    setCenterIds((prev) => prev.filter((x) => x !== id))
                  }
                />
                {centerTasks.length > 1 && (
                  <p className="text-center text-[11px] leading-snug text-muted-foreground">
                    Nodes don't share all relationships. What's shown
                    is only the relationships in common.
                  </p>
                )}
                <DropPocket
                  title="May utilize"
                  hint="Dashed link, not a blocker"
                  hover={hoverHalf === "under"}
                  zone="under"
                  tasks={underTasks}
                  groups={groups}
                  groupById={groupById}
                  onRemove={unlinkUnder}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setHoverHalf("under");
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setHoverHalf(null);
                    applyDrop(readTaskDragIds(e), "under");
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {panelOpen && (
        <TaskSidePanel
          tasks={tasks}
          hint="Click to select · drag onto the board"
          onCollapse={() => setPanelOpen(false)}
        />
      )}
    </div>
  );
}

function ChipLane({
  tasks,
  groups,
  align,
  onRemove,
}: {
  tasks: Task[];
  groups: GroupLite[];
  align: "start" | "end";
  onRemove: (id: string) => void;
}) {
  const measureRef = useRef<HTMLDivElement>(null);
  const overflows = useOverflows(measureRef, tasks.length > 1);
  const [stacked, setStacked] = useState(false);

  useEffect(() => {
    setStacked(false);
  }, [tasks.length]);

  useEffect(() => {
    if (overflows) setStacked(true);
  }, [overflows]);

  if (tasks.length === 0) return <div />;

  if (stacked) {
    return (
      <div
        className={cn(
          "pointer-events-auto flex min-h-0 items-start",
          align === "end" && "justify-end",
        )}
      >
        <TaskStack
          tasks={tasks}
          groups={groups}
          onRemove={onRemove}
          align={align}
        />
      </div>
    );
  }

  return (
    <div
      ref={measureRef}
      className={cn(
        "pointer-events-auto flex min-h-0 flex-col gap-2 overflow-y-auto",
        align === "start" ? "items-start pr-2" : "items-end pl-2",
      )}
    >
      {tasks.map((t) => (
        <DepChip
          key={t.id}
          task={t}
          groups={groups}
          onRemove={() => onRemove(t.id)}
        />
      ))}
    </div>
  );
}

function DropPocket({
  title,
  hint,
  hover,
  tasks,
  groups,
  groupById,
  onRemove,
  onDragOver,
  onDrop,
  zone,
}: {
  title: string;
  hint: string;
  hover: boolean;
  tasks: Task[];
  groups: GroupLite[];
  groupById: Map<string, TaskGroup>;
  onRemove: (id: string) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  zone?: string;
}) {
  const top = tasks[0];
  return (
    <div
      data-drop-rel={zone}
      className={cn(
        "rounded-xl border border-dashed border-border bg-card/50 px-3 py-2.5 data-[drop-over]:border-primary data-[drop-over]:bg-primary/10",
        hover && "border-primary bg-primary/10",
      )}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <p
        className={cn(
          "mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground",
          hover && "text-primary",
        )}
      >
        {title}
      </p>
      {tasks.length === 0 || !top ? (
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-left shadow-sm",
                hover && "ring-2 ring-primary/40",
              )}
            >
              <div className="flex items-start gap-2">
                <ColorDot
                  color={groupColor(top.groupId, groups)}
                  className="mt-1.5"
                />
                <div className="min-w-0 flex-1">
                  <MiddleTruncate className="text-sm font-semibold">{top.name}</MiddleTruncate>
                  <p className="flex min-w-0 items-baseline text-[11px] text-muted-foreground">
                    <MiddleTruncate className="min-w-0 flex-1">
                      {groupById.get(top.groupId)?.name ?? "Task group"}
                    </MiddleTruncate>
                    {tasks.length > 1 && (
                      <span className="shrink-0 tabular"> · {tasks.length} linked</span>
                    )}
                  </p>
                </div>
              </div>
            </button>
          </PopoverTrigger>
          <PopoverContent align="center" className="w-64 p-1.5">
            <div className="mb-0.5 flex items-center justify-between gap-2 px-1.5 py-0.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {title}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-6 text-destructive hover:text-destructive"
                onClick={() => {
                  for (const t of tasks) onRemove(t.id);
                }}
              >
                Remove all
              </Button>
            </div>
            <ul className="max-h-56 space-y-0.5 overflow-y-auto">
              {tasks.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-secondary/70"
                >
                  <ColorDot color={groupColor(t.groupId, groups)} />
                  <MiddleTruncate
                    className={cn(
                      "min-w-0 flex-1 text-xs",
                      t.status === "completed" &&
                        "line-through text-muted-foreground",
                    )}
                  >
                    {t.name}
                  </MiddleTruncate>
                  <IconButton
                    size="icon-xs"
                    aria-label={`Unlink ${t.name}`}
                    onClick={() => onRemove(t.id)}
                  >
                    <X />
                  </IconButton>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

function FocusStack({
  tasks,
  groups,
  groupById,
  hover,
  onRemove,
}: {
  tasks: Task[];
  groups: GroupLite[];
  groupById: Map<string, TaskGroup>;
  hover: boolean;
  onRemove: (id: string) => void;
}) {
  const top = tasks[0];
  if (!top) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "w-full rounded-xl border border-primary/40 bg-card px-3 py-2.5 text-left shadow-sm",
            hover && "ring-2 ring-primary/40",
          )}
        >
          <div className="flex items-start gap-2">
            <ColorDot
              color={groupColor(top.groupId, groups)}
              className="mt-1.5"
            />
            <div className="min-w-0 flex-1">
              <MiddleTruncate className="text-sm font-semibold">{top.name}</MiddleTruncate>
              <p className="flex min-w-0 items-baseline text-[11px] text-muted-foreground">
                <MiddleTruncate className="min-w-0 flex-1">
                  {groupById.get(top.groupId)?.name ?? "Task group"}
                </MiddleTruncate>
                {tasks.length > 1 && (
                  <span className="shrink-0 tabular"> · {tasks.length} focused</span>
                )}
              </p>
            </div>
          </div>
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-64 p-1.5">
        <div className="mb-0.5 flex items-center justify-between gap-2 px-1.5 py-0.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Focused
          </p>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-6 text-destructive hover:text-destructive"
            onClick={() => {
              for (const t of tasks) onRemove(t.id);
            }}
          >
            Remove all
          </Button>
        </div>
        <ul className="max-h-56 space-y-0.5 overflow-y-auto">
          {tasks.map((t) => (
            <li
              key={t.id}
              className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-secondary/70"
            >
              <ColorDot color={groupColor(t.groupId, groups)} />
              <MiddleTruncate className="min-w-0 flex-1 text-xs">{t.name}</MiddleTruncate>
              <IconButton
                size="icon-xs"
                aria-label={`Remove ${t.name} from focus`}
                onClick={() => onRemove(t.id)}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function TaskStack({
  tasks,
  groups,
  onRemove,
  align = "stretch",
  compact,
}: {
  tasks: Task[];
  groups: GroupLite[];
  onRemove: (id: string) => void;
  align?: "start" | "end" | "stretch";
  compact?: boolean;
}) {
  const top = tasks[0];
  if (!top) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "rounded-lg border border-border bg-card px-2 py-1.5 text-left shadow-sm",
            compact ? "w-full" : "max-w-full",
            align === "end" && "ml-auto",
          )}
        >
          <span className="flex items-center gap-1.5">
            <ColorDot color={groupColor(top.groupId, groups)} />
            <MiddleTruncate className="max-w-[10rem] text-xs">{top.name}</MiddleTruncate>
            {tasks.length > 1 && (
              <span className="tabular text-[10px] text-muted-foreground">
                +{tasks.length - 1}
              </span>
            )}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align={align === "end" ? "end" : "start"}
        className="w-56 p-1.5"
      >
        <div className="mb-0.5 flex items-center justify-between gap-2 px-1.5 py-0.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Linked
          </p>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-6 text-destructive hover:text-destructive"
            onClick={() => {
              for (const t of tasks) onRemove(t.id);
            }}
          >
            Remove all
          </Button>
        </div>
        <ul className="max-h-52 space-y-0.5 overflow-y-auto">
          {tasks.map((t) => (
            <li
              key={t.id}
              className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-secondary/70"
            >
              <ColorDot color={groupColor(t.groupId, groups)} />
              <MiddleTruncate
                className={cn(
                  "min-w-0 flex-1 text-xs",
                  t.status === "completed" && "line-through text-muted-foreground",
                )}
              >
                {t.name}
              </MiddleTruncate>
              <IconButton
                size="icon-xs"
                aria-label={`Unlink ${t.name}`}
                onClick={() => onRemove(t.id)}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function DepChip({
  task,
  groups,
  onRemove,
}: {
  task: Task;
  groups: GroupLite[];
  onRemove: () => void;
}) {
  return (
    <div className="flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5 shadow-sm">
      <ColorDot color={groupColor(task.groupId, groups)} />
      <MiddleTruncate
        className={cn(
          "max-w-[10rem] text-xs",
          task.status === "completed" && "line-through text-muted-foreground",
        )}
      >
        {task.name}
      </MiddleTruncate>
      <IconButton
        size="icon-xs"
        aria-label={`Unlink ${task.name}`}
        onClick={onRemove}
      >
        <X />
      </IconButton>
    </div>
  );
}
