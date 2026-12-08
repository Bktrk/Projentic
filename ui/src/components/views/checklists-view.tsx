import { useEffect, useMemo, useRef, useState } from "react";
import { CheckSquare, ListChecks, Lock } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerTasks, useOnLayerProjects } from "@/lib/selectors";
import {
  customChecklistToGoal,
  goalsWithOpenIns,
  walkBackFromGoal,
  type GoalChecklist,
} from "@/lib/checklists";
import { isBlockedByDeps, canCompleteTask } from "@/lib/deps";
import { buildDependentWeights, computePriority } from "@/lib/priority";
import { groupColor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { ColorDot } from "@/components/ui/color-dot";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/empty-state";
import { HopSelect } from "@/components/ui/hop-select";
import { CreateChecklistDialog } from "@/components/views/create-checklist-dialog";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import type { Task } from "@/lib/types";

function ChecklistCard({
  list,
  allTasks,
  projectGroups,
  focused,
  focusTaskId,
  onOpenTask,
  onToggle,
}: {
  list: GoalChecklist;
  allTasks: Task[];
  projectGroups: Array<{ id: string; name: string; color?: string | null }>;
  focused?: boolean;
  focusTaskId?: string | null;
  onOpenTask: (id: string) => void;
  onToggle: (id: string, complete: boolean) => void;
}) {
  const steps = list.steps;
  const multi = steps.length > 1;
  const goal = list.goal;
  const stepDone = steps.filter((t) => t.status === "completed").length;
  const stepTotal = steps.length;
  const pct = stepTotal === 0 ? 0 : Math.round((stepDone / stepTotal) * 100);
  const allDone = stepTotal > 0 && stepDone === stepTotal;

  const groupName = (groupId: string | null | undefined) => {
    if (!groupId) return null;
    return projectGroups.find((g) => g.id === groupId)?.name ?? null;
  };

  return (
    <section
      className={cn(
        "rounded-xl border bg-card p-3 sm:p-4",
        allDone ? "border-primary/30 bg-primary/5" : "border-border",
        focused && "ring-2 ring-primary/35",
      )}
    >
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {list.customName ? (
            <>
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Checklist
              </p>
              <MiddleTruncate className="text-sm font-semibold tracking-tight">
                {list.customName}
              </MiddleTruncate>
              <p className="flex min-w-0 items-baseline text-[11px] text-muted-foreground">
                <span className="shrink-0">Goal:&nbsp;</span>
                <MiddleTruncate className="min-w-0 flex-1">{goal.name}</MiddleTruncate>
              </p>
            </>
          ) : (
            <>
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Goal
              </p>
              <MiddleTruncate className="text-sm font-semibold tracking-tight">
                {goal.name}
              </MiddleTruncate>
              <p className="text-[11px] text-muted-foreground">
                {multi
                  ? "Walk back from the goal · one list · goal last"
                  : "No open ins — just this task"}
              </p>
            </>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 tabular text-xs font-medium",
            allDone ? "text-primary" : "text-muted-foreground",
          )}
        >
          {stepDone}/{stepTotal}
        </span>
      </div>

      <Progress value={pct} className="mb-3 h-1.5" />

      <ol className="space-y-1">
        {steps.map((stepTask, step) => {
          const isGoal = stepTask.id === goal.id;
          const done = stepTask.status === "completed";
          const locked = isBlockedByDeps(stepTask, allTasks);
          const canToggleOn = canCompleteTask(stepTask, allTasks);
          const gName = groupName(stepTask.groupId);
          const badge = stepTask.groupId
            ? groupColor(stepTask.groupId, projectGroups)
            : null;
          const isFocus = focusTaskId === stepTask.id;

          return (
            <li key={`${list.id}-${stepTask.id}-${step}`}>
              <div
                className={cn(
                  "flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors",
                  done && "opacity-70",
                  locked && !done && "bg-secondary/40",
                  isFocus && "bg-primary/10 ring-1 ring-primary/25",
                  isGoal && multi && "mt-1 border border-dashed border-border/80",
                )}
              >
                <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-[11px] tabular text-muted-foreground">
                  {step + 1}.
                </span>
                <Checkbox
                  checked={done}
                  disabled={!done && !canToggleOn}
                  onCheckedChange={(v) => {
                    if (v === true) {
                      if (!canToggleOn) return;
                      onToggle(stepTask.id, true);
                    } else {
                      onToggle(stepTask.id, false);
                    }
                  }}
                  className="mt-0.5"
                  aria-label={
                    done
                      ? `Uncomplete ${stepTask.name}`
                      : `Complete ${stepTask.name}`
                  }
                />
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => onOpenTask(stepTask.id)}
                >
                  <span
                    className={cn(
                      "block text-sm leading-snug",
                      done && "line-through text-muted-foreground",
                      locked && !done && "text-muted-foreground",
                      isGoal && multi && !done && "font-medium",
                    )}
                  >
                    {stepTask.name}
                    {isGoal && multi && (
                      <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                        (goal)
                      </span>
                    )}
                  </span>
                  {(gName || (locked && !done)) && (
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      {gName && (
                        <span className="inline-flex items-center gap-1">
                          {badge && <ColorDot color={badge} className="h-1.5 w-1.5" />}
                          {gName}
                        </span>
                      )}
                      {locked && !done && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600/90 dark:text-amber-400/90">
                          <Lock className="h-2.5 w-2.5" />
                          Locked
                        </span>
                      )}
                    </span>
                  )}
                </button>
                {done && (
                  <CheckSquare className="mt-1 h-3.5 w-3.5 shrink-0 text-primary/70" />
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function ChecklistsView({
  createOnEscape,
  embedded = false,
}: {
  createOnEscape?: boolean;
  /** Planning already shows the panel title. */
  embedded?: boolean;
} = {}) {
  const projectId = useStore((s) => s.activeProjectId);
  const layerProjects = useOnLayerProjects();
  const tasks = useLayerTasks();
  const groups = useStore((s) => s.groups);
  const customChecklists = useStore((s) => s.customChecklists);
  const setTaskStatus = useStore((s) => s.setTaskStatus);
  const selectTask = useStore((s) => s.selectTask);
  const setView = useStore((s) => s.setView);
  const selectedTaskId = useStore((s) => s.selectedTaskId);
  const checklistFilterTaskId = useStore((s) => s.checklistFilterTaskId);
  const [pickedListId, setPickedListId] = useState<string | null>(null);
  const [stepIds, setStepIds] = useState<string[] | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const createOpenRef = useRef(false);
  createOpenRef.current = createOpen;
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const customRef = useRef(customChecklists);
  customRef.current = customChecklists;

  const selectChecklist = (id: string) => {
    setPickedListId(id);
    const all = tasksRef.current;
    if (id.startsWith("custom:")) {
      const cl = customRef.current.find((c) => c.id === id.slice(7));
      setStepIds(cl ? [...cl.taskIds] : null);
      return;
    }
    const g = all.find((t) => t.id === id);
    if (!g) {
      setStepIds(null);
      return;
    }
    setStepIds(walkBackFromGoal(g, all).map((t) => t.id));
  };

  const activeView = useStore((s) => s.activeView);
  const armed = createOnEscape ?? activeView === "checklists";

  useEffect(() => {
    if (!armed) {
      setCreateOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (createOpenRef.current) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setCreateOpen(true);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [armed]);

  const projectGroups = useMemo(() => groups, [groups]);

  const layerCustom = useMemo(() => {
    const on = new Set(layerProjects.map((p) => p.id));
    return (customChecklists ?? []).filter((c) => on.has(c.projectId));
  }, [customChecklists, layerProjects]);

  const weights = useMemo(
    () => buildDependentWeights(tasks, { activeOnly: false }),
    [tasks],
  );

  const goalsByPrio = useMemo(() => {
    return goalsWithOpenIns(tasks).sort((a, b) => {
      const dp =
        computePriority(b, tasks, weights) -
        computePriority(a, tasks, weights);
      if (dp) return dp;
      if (a.order !== b.order) return a.order - b.order;
      return a.name.localeCompare(b.name);
    });
  }, [tasks, weights]);

  const pickerSections = useMemo(() => {
    const showLabels = layerProjects.length > 1;
    const weightsByAll = weights;
    return layerProjects
      .map((p) => {
        const pTasks = tasks.filter((t) => t.projectId === p.id);
        const custom = layerCustom
          .filter((c) => c.projectId === p.id)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((c) => ({
            id: `custom:${c.id}`,
            label: (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MiddleTruncate className="min-w-0">{c.name}</MiddleTruncate>
                <span className="text-[10px] text-muted-foreground">custom</span>
              </span>
            ),
          }));
        const goals = goalsWithOpenIns(pTasks).sort((a, b) => {
          const dp =
            computePriority(b, tasks, weightsByAll) -
            computePriority(a, tasks, weightsByAll);
          if (dp) return dp;
          if (a.order !== b.order) return a.order - b.order;
          return a.name.localeCompare(b.name);
        });
        if (
          pickedListId &&
          !pickedListId.startsWith("custom:") &&
          !goals.some((t) => t.id === pickedListId)
        ) {
          const open = pTasks.find((t) => t.id === pickedListId);
          if (open) goals.push(open);
        }
        const auto = goals.map((t) => ({
          id: t.id,
          label: (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <MiddleTruncate className="min-w-0">{t.name}</MiddleTruncate>
              <span className="tabular text-muted-foreground">
                {computePriority(t, tasks, weightsByAll)}
              </span>
            </span>
          ),
        }));
        return {
          label: showLabels ? p.name : "",
          options: [...custom, ...auto],
        };
      })
      .filter((s) => s.options.length > 0);
  }, [layerProjects, layerCustom, tasks, weights, pickedListId]);

  useEffect(() => {
    if (!pickedListId) return;
    if (pickedListId.startsWith("custom:")) {
      const clId = pickedListId.slice(7);
      if (layerCustom.some((c) => c.id === clId)) return;
      setPickedListId(null);
      setStepIds(null);
      return;
    }
    // Finishing the last open step drops the goal from the menu. Keep the
    // list on screen so a tick does not wipe the checklist you are reading.
    if (tasks.some((t) => t.id === pickedListId)) return;
    setPickedListId(null);
    setStepIds(null);
  }, [pickedListId, layerCustom, tasks]);

  useEffect(() => {
    if (!checklistFilterTaskId) return;
    const t = tasksRef.current.find((x) => x.id === checklistFilterTaskId);
    if (t) selectChecklist(t.id);
    useStore.setState({ checklistFilterTaskId: null });
  }, [checklistFilterTaskId]);

  const list = useMemo((): GoalChecklist | null => {
    if (!pickedListId || !stepIds) return null;
    if (pickedListId.startsWith("custom:")) {
      const cl = layerCustom.find((c) => c.id === pickedListId.slice(7));
      if (!cl) return null;
      return customChecklistToGoal(cl, tasks);
    }
    const goal = tasks.find((t) => t.id === pickedListId);
    if (!goal) return null;
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const steps = stepIds
      .map((id) => byId.get(id))
      .filter((t): t is Task => !!t);
    if (!steps.some((t) => t.id === goal.id)) steps.push(goal);
    return { id: goal.id, goal, steps };
  }, [pickedListId, stepIds, tasks, layerCustom]);

  if (!projectId) {
    return (
      <EmptyState
        title="No project selected"
        description="Select a project from the sidebar."
      />
    );
  }

  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={<ListChecks className="h-8 w-8 text-muted-foreground/40" />}
        title="No tasks yet"
        description="Pick a checklist or press Esc to create one."
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {projectId && (
        <CreateChecklistDialog
          projectId={projectId}
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={selectChecklist}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5 sm:px-4">
        {!embedded && <ListChecks className="h-4 w-4 text-muted-foreground" />}
        <div className="min-w-0 flex-1">
          {!embedded && (
            <p className="text-sm font-semibold tracking-tight">Checklists</p>
          )}
          <p className="text-[11px] text-muted-foreground">
            Pick a checklist · Esc to create
          </p>
        </div>
        <div className="min-w-0 max-w-xs flex-1 sm:max-w-sm">
          <HopSelect
            value={pickedListId ?? ""}
            onChange={selectChecklist}
            placeholder="Checklist"
            prevLabel="Previous checklist"
            nextLabel="Next checklist"
            sections={pickerSections}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        <div className="mx-auto grid max-w-3xl gap-3">
          {list ? (
            <ChecklistCard
              list={list}
              allTasks={tasks}
              projectGroups={projectGroups}
              focused
              focusTaskId={selectedTaskId}
              onOpenTask={(id) => {
                selectTask(id);
                setView("list");
              }}
              onToggle={(id, complete) =>
                setTaskStatus(id, complete ? "completed" : "active")
              }
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-sm text-muted-foreground">
              <p>Pick a checklist from the menu above, or press Esc to create one.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
