import { useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  CalendarRange,
  CalendarX,
  PanelRightOpen,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { useLayerGroups, useLayerTasks } from "@/lib/selectors";
import { groupColor } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GroupSelect } from "@/components/groups/group-select";
import { DateField } from "@/components/ui/date-field";
import {
  TaskSidePanel,
  readTaskDragIds,
} from "@/components/tasks/task-side-panel";
import { hitPointerDrop, onPointerDrop } from "@/lib/drag-drop";
import { cn, todayISO } from "@/lib/utils";
import type { Task, TaskGroup } from "@/lib/types";
import { flattenGroupTree } from "@/lib/group-tree";
import { buildDependentWeights, computePriority } from "@/lib/priority";
import { accentForeground } from "@/lib/color";

function formatDue(due: string | null | undefined): string {
  if (!due) return "No set due date";
  try {
    return format(parseISO(due.slice(0, 10)), "MMM d, yyyy");
  } catch {
    return "No set due date";
  }
}

const DEFAULT_GAP_DAYS = 11;
const PATTERN_SLOTS = 4;

function parseSpacingPattern(slots: string[]): number[] {
  const nums = slots
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 0);
  return nums.length > 0 ? nums : [DEFAULT_GAP_DAYS];
}

function buildDueDateSlots(
  startKey: string,
  slotCount: number,
  gaps: number[],
): string[] {
  const keys: string[] = [];
  let d = parseISO(startKey);
  for (let i = 0; i < slotCount; i++) {
    keys.push(format(d, "yyyy-MM-dd"));
    d = addDays(d, gaps[i % gaps.length]);
  }
  return keys;
}

function CalendarGenerateDialog({
  open,
  onOpenChange,
  tasks,
  groups,
  selectedIds,
  onApplied,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
  groups: TaskGroup[];
  selectedIds: string[];
  onApplied: (firstDate: string) => void;
}) {
  const updateTask = useStore((s) => s.updateTask);
  const [start, setStart] = useState(todayISO);
  const [slots, setSlots] = useState<string[]>(() =>
    Array.from({ length: PATTERN_SLOTS }, () => ""),
  );
  const [amount, setAmount] = useState("2");
  const [scope, setScope] = useState<"undated" | "all" | "selected">("undated");

  useEffect(() => {
    if (!open) return;
    setStart(todayISO());
    setScope(selectedIds.length > 0 ? "selected" : "undated");
  }, [open, selectedIds.length]);

  const treeOrder = useMemo(() => {
    const projectId = tasks[0]?.projectId;
    if (!projectId) return tasks;
    const flat = flattenGroupTree(groups, projectId);
    const rank = new Map(flat.map((g, i) => [g.id, i]));
    const weights = buildDependentWeights(tasks);
    return [...tasks].sort((a, b) => {
      const pa = computePriority(a, tasks, weights);
      const pb = computePriority(b, tasks, weights);
      if (pb !== pa) return pb - pa;
      const ga = rank.get(a.groupId) ?? 0;
      const gb = rank.get(b.groupId) ?? 0;
      if (ga !== gb) return ga - gb;
      return a.order - b.order;
    });
  }, [tasks, groups]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const targets = useMemo(() => {
    if (scope === "selected") {
      return treeOrder.filter((t) => selectedSet.has(t.id));
    }
    if (scope === "all") {
      return treeOrder.filter((t) => t.status !== "completed");
    }
    return treeOrder.filter((t) => !t.dueDate && t.status !== "completed");
  }, [treeOrder, scope, selectedSet]);

  const gaps = parseSpacingPattern(slots);
  const perDay = Math.max(1, Number.parseInt(amount, 10) || 2);
  const slotCount = targets.length === 0 ? 0 : Math.ceil(targets.length / perDay);
  const dates =
    slotCount > 0 && start
      ? buildDueDateSlots(start, slotCount, gaps)
      : [];

  const apply = () => {
    if (targets.length === 0 || dates.length === 0) return;
    targets.forEach((t, i) => {
      const date = dates[Math.floor(i / perDay)];
      if (date) updateTask(t.id, { dueDate: date });
    });
    onApplied(dates[0]);
    onOpenChange(false);
  };

  const setSlot = (i: number, v: string) => {
    setSlots((prev) => prev.map((s, idx) => (idx === i ? v.replace(/[^\d]/g, "") : s)));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-3 p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle>Generate due dates</DialogTitle>
          <DialogDescription>
            Space tasks with a day-gap pattern. Empty pattern uses {DEFAULT_GAP_DAYS}{" "}
            days (a week and a half).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label>First due date</Label>
          <DateField value={start} onChange={setStart} />
        </div>

        <div className="space-y-1.5">
          <Label>Spacing pattern (days until next date)</Label>
          <div className="grid grid-cols-4 gap-1.5">
            {slots.map((s, i) => (
              <Input
                key={i}
                size="sm"
                inputMode="numeric"
                placeholder={i === 0 ? `${DEFAULT_GAP_DAYS}` : "—"}
                value={s}
                onChange={(e) => setSlot(i, e.target.value)}
                aria-label={`Gap ${i + 1}`}
              />
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground">
            After the first date, wait slot 1 days, then slot 2, and so on. Unused
            slots are skipped. Pattern repeats.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tasks-a-day">Tasks a day</Label>
          <Input
            id="tasks-a-day"
            size="sm"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
          />
          <p className="text-[10px] text-muted-foreground">
            {perDay} task{perDay === 1 ? "" : "s"} share each date, highest
            priority first.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label>Apply to</Label>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={scope === "undated" ? "secondary" : "outline"}
              onClick={() => setScope("undated")}
            >
              Undated
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scope === "all" ? "secondary" : "outline"}
              onClick={() => setScope("all")}
            >
              All
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scope === "selected" ? "secondary" : "outline"}
              disabled={selectedIds.length === 0}
              onClick={() => setScope("selected")}
            >
              Selected
              {selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
            </Button>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          {targets.length === 0
            ? scope === "selected"
              ? "Select tasks in the list first."
              : scope === "all"
                ? "No active tasks to schedule."
                : "No undated active tasks to schedule."
            : `${targets.length} task${targets.length === 1 ? "" : "s"} · ${dates.length} date${dates.length === 1 ? "" : "s"} · gaps ${gaps.join(" / ")}`}
          {dates.length > 0 && (
            <>
              <br />
              {dates[0]}
              {dates.length > 1 ? ` → ${dates[dates.length - 1]}` : ""}
            </>
          )}
        </p>

        <Button
          type="button"
          className="w-full"
          disabled={targets.length === 0 || !start}
          onClick={apply}
        >
          Generate
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function CalendarDayDialog({
  dateKey,
  open,
  onOpenChange,
  tasks,
  projectId,
}: {
  dateKey: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tasks: Task[];
  projectId: string;
}) {
  const groups = useLayerGroups();
  const createTask = useStore((s) => s.createTask);
  const updateTask = useStore((s) => s.updateTask);
  const requestGroupNudge = useStore((s) => s.requestGroupNudge);
  const openCalendarDetail = useStore((s) => s.openCalendarDetail);
  const [draft, setDraft] = useState("");
  const [groupId, setGroupId] = useState(groups[0]?.id ?? "");
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setDraft("");
    setGroupId((cur) =>
      groups.some((g) => g.id === cur) ? cur : (groups[0]?.id ?? ""),
    );
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open, dateKey, groups]);

  // Plain panel — not Radix Dialog. Opening the details rail must never dismiss this.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const bumpCapitalize = (el: HTMLInputElement | null) => {
    if (!el) return;
    el.setAttribute("autocapitalize", "off");
    el.blur();
    requestAnimationFrame(() => {
      el.setAttribute("autocapitalize", "sentences");
      el.focus();
    });
  };

  const submit = () => {
    if (!dateKey) return;
    const name = draft.trim();
    if (!name) return;
    if (!groups.length) {
      requestGroupNudge();
      return;
    }
    const gid = groupId || groups[0]?.id;
    const g = groups.find((x) => x.id === gid);
    const pid = g?.projectId ?? projectId;
    const id = createTask(
      pid,
      { name, groupId: gid, dueDate: dateKey },
      { select: false },
    );
    if (!id) return;
    setDraft("");
    requestAnimationFrame(() => bumpCapitalize(inputRef.current));
  };

  if (!open || !dateKey) return null;

  const label = format(parseISO(dateKey), "EEEE, MMM d, yyyy");

  // Absolute inside the calendar pane (not body portal):
  // mask covers only the calendar; details rail stays clear beside it.
  return (
    <>
      <button
        type="button"
        aria-label="Close day"
        className="absolute inset-0 z-[55] bg-black/55"
        onClick={() => onOpenChange(false)}
      />
      <div
        ref={panelRef}
        data-calendar-day-panel
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="absolute left-1/2 top-[min(18%,5rem)] z-[60] grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 gap-3 rounded-xl border border-border bg-card p-4 shadow-xl sm:p-5"
        onMouseDown={(e) => e.stopPropagation()}
      >
<div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">{label}</h2>
          <p className="text-sm text-muted-foreground">
            {tasks.length === 0
              ? "Nothing due this day yet."
              : `${tasks.length} task${tasks.length === 1 ? "" : "s"} due`}
          </p>
        </div>
        <button
          type="button"
          className="rounded-md p-1 text-muted-foreground opacity-70 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring/50"
          aria-label="Close"
          onClick={() => onOpenChange(false)}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="max-h-[40vh] min-h-0 space-y-1 overflow-y-auto">
        {tasks.map((t) => (
          <div
            key={t.id}
            className={cn(
              "flex w-full items-center gap-1 rounded-lg border border-border pr-1 hover:bg-secondary/60",
              t.status === "completed" && "opacity-70",
            )}
          >
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                // Never close the day window — only open details.
                openCalendarDetail(t.id);
              }}
              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-sm"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  background: t.groupId
                    ? groupColor(t.groupId, groups)
                    : "var(--app-border)",
                }}
              />
              <MiddleTruncate
                className={cn(
                  "min-w-0 flex-1",
                  t.status === "completed" &&
                    "line-through text-muted-foreground",
                )}
              >
                {t.name}
              </MiddleTruncate>
            </button>
            <button
              type="button"
              title="Remove from day"
              aria-label={`Remove ${t.name} from day`}
              className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-70 hover:bg-secondary hover:text-foreground hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring/50"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                updateTask(t.id, { dueDate: null });
              }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {groups.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Create a task group first, then add tasks to this day.
        </p>
      ) : (
        <div className="space-y-2 border-t border-border pt-3">
          <div className="space-y-1.5">
            <Label>Task group</Label>
            <GroupSelect
              projectId={projectId}
              value={groupId}
              onChange={setGroupId}
            />
          </div>
          <Input
            ref={inputRef}
            size="sm"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Task name — Enter to add"
            autoCapitalize="sentences"
            autoCorrect="on"
            autoComplete="off"
            enterKeyHint="done"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape") {
                onOpenChange(false);
              }
            }}
          />
          <p className="text-[10px] text-muted-foreground">
            Enter adds another · Esc closes
          </p>
        </div>
      )}
    </div>
    </>
  );

}

export function CalendarView({ search = "" }: { search?: string }) {
  const projectId = useStore((s) => s.activeProjectId);
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const selectTask = useStore((s) => s.selectTask);
  const toggleTaskSelection = useStore((s) => s.toggleTaskSelection);
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const updateTasks = useStore((s) => s.updateTasks);
  const [cursor, setCursor] = useState(() => new Date());
  const [span, setSpan] = useState<"day" | "week" | "month">("month");
  const [panelOpen, setPanelOpen] = useState(true);
  const [dragOverDay, setDragOverDay] = useState<string | null>(null);
  const openDay = useStore((s) => s.calendarOpenDay);
  const setOpenDay = useStore((s) => s.setCalendarOpenDay);
  const [generateOpen, setGenerateOpen] = useState(false);

  const q = search.trim().toLowerCase();
  const selected = useMemo(
    () => new Set(selectedTaskIds),
    [selectedTaskIds],
  );

  const days = useMemo(() => {
    if (span === "day") return [cursor];
    if (span === "week") {
      return eachDayOfInterval({
        start: startOfWeek(cursor, { weekStartsOn: 0 }),
        end: endOfWeek(cursor, { weekStartsOn: 0 }),
      });
    }
    return eachDayOfInterval({
      start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 }),
      end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 }),
    });
  }, [cursor, span]);

  const visibleTasks = useMemo(() => {
    if (!q) return tasks;
    return tasks.filter((t) => t.name.toLowerCase().includes(q));
  }, [tasks, q]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of visibleTasks) {
      if (!t.dueDate) continue;
      const key = t.dueDate.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return map;
  }, [visibleTasks]);

  const latestDue = useMemo(() => {
    let latest: string | null = null;
    for (const t of tasks) {
      const key = t.dueDate?.slice(0, 10);
      if (!key) continue;
      if (!latest || key > latest) latest = key;
    }
    return latest;
  }, [tasks]);

  const jumpToLatest = () => {
    if (!latestDue) return;
    try {
      setCursor(parseISO(latestDue));
    } catch {
      /* ignore */
    }
  };

  const assignDue = (dateKey: string, ids: string[]) => {
    const valid = ids.filter((id) => tasks.some((t) => t.id === id));
    if (valid.length === 0) return;
    updateTasks(valid, { dueDate: dateKey });
    clearTaskSelection();
  };
  const assignDueRef = useRef(assignDue);
  assignDueRef.current = assignDue;

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const hit = hitPointerDrop(e.clientX, e.clientY);
      setDragOverDay(hit?.zone === "day" ? hit.id : null);
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  useEffect(() => {
    return onPointerDrop(({ ids, hit }) => {
      if (hit?.zone === "day") assignDueRef.current(hit.id, ids);
    });
  }, []);

  if (!projectId) {
    return (
      <EmptyState
        title="No project selected"
        description="Select a project from the sidebar."
      />
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2" data-no-pan>
          <h2 className="text-sm font-semibold tracking-tight">
            {span === "day"
              ? format(cursor, "EEEE, MMM d")
              : span === "week"
                ? `${format(startOfWeek(cursor, { weekStartsOn: 0 }), "MMM d")} – ${format(endOfWeek(cursor, { weekStartsOn: 0 }), "MMM d")}`
                : format(cursor, "MMMM yyyy")}
          </h2>
          <Segmented
            ariaLabel="Calendar range"
            value={span}
            options={[
              { value: "day", label: "Day" },
              { value: "week", label: "Week" },
              { value: "month", label: "Month" },
            ]}
            onChange={setSpan}
          />
          <p className="hidden text-[11px] text-muted-foreground lg:block">
            Click a day to view · drag tasks from the list onto a day
          </p>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() => setGenerateOpen(true)}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Generate</span>
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() =>
                setCursor((d) =>
                  span === "day" ? addDays(d, -1) : span === "week" ? addDays(d, -7) : subMonths(d, 1),
                )
              }
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCursor(new Date())}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              disabled={!latestDue}
              onClick={jumpToLatest}
              title={latestDue ? `Jump to ${latestDue}` : "No due dates yet"}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">End</span>
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() =>
                setCursor((d) =>
                  span === "day" ? addDays(d, 1) : span === "week" ? addDays(d, 7) : addMonths(d, 1),
                )
              }
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {!panelOpen && (
              <Button
                variant="secondary"
                size="sm"
                className="ml-1 gap-1"
                onClick={() => setPanelOpen(true)}
              >
                <PanelRightOpen className="h-4 w-4" />
                Tasks
              </Button>
            )}
          </div>
        </div>

        {span !== "day" && <div className="mb-1 grid grid-cols-7 gap-1">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div
              key={d}
              className="px-1 py-1 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              {d}
            </div>
          ))}
        </div>}

        <div
          className={cn(
            "grid min-h-0 flex-1 gap-1.5 overflow-y-auto auto-rows-fr p-0.5 sm:p-1",
            span === "day" ? "grid-cols-1" : "grid-cols-7",
          )}
        >
          {days.map((day) => {
            const key = format(day, "yyyy-MM-dd");
            const dayTasks = tasksByDate.get(key) ?? [];
            const inMonth = isSameMonth(day, cursor);
            const today = isSameDay(day, new Date());
            const isOver = dragOverDay === key;
            return (
              <div
                key={key}
                data-drop-day={key}
                role="button"
                tabIndex={0}
                onClick={() => setOpenDay(key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpenDay(key);
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDragOverDay(key);
                }}
                onDragLeave={() => {
                  setDragOverDay((cur) => (cur === key ? null : cur));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverDay(null);
                  assignDue(key, readTaskDragIds(e));
                }}
                className={cn(
                  "group min-h-[72px] cursor-pointer rounded-lg border bg-card p-1 text-left sm:min-h-[88px] sm:p-1.5",
                  "transition-colors hover:border-primary/40 hover:bg-secondary/30",
                  !inMonth && "opacity-40",
                  today ? "border-primary" : "border-border",
                  isOver && "border-primary bg-primary/10 ring-2 ring-primary/30",
                  openDay === key && "border-primary/50 bg-secondary/40",
                )}
              >
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      "text-[11px] tabular font-medium",
                      today ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {format(day, "d")}
                  </span>
                  {dayTasks.length > 0 && (
                    <span className="text-[10px] tabular text-muted-foreground">
                      {dayTasks.length}
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  {dayTasks.slice(0, 3).map((t) => {
                    const bg = groupColor(t.groupId, groups);
                    return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.ctrlKey || e.metaKey) toggleTaskSelection(t.id);
                        else selectTask(t.id);
                      }}
                      style={{
                        background: bg,
                        color: accentForeground(bg),
                      }}
                      className={cn(
                        "block w-full min-w-0 overflow-hidden rounded px-1 py-0.5 text-left text-[10px] leading-tight",
                        t.status === "completed" && "line-through opacity-70",
                        selected.has(t.id) && "ring-1 ring-ring/70",
                      )}
                    >
                      <MiddleTruncate>{t.name}</MiddleTruncate>
                    </button>
                    );
                  })}
                  {dayTasks.length > 3 && (
                    <p className="px-1 text-[10px] text-muted-foreground">
                      +{dayTasks.length - 3} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {panelOpen && (
        <TaskSidePanel
          tasks={visibleTasks}
          hint="Click to select · double-click for details"
          hideEmptyGroups={!!q}
          onCollapse={() => setPanelOpen(false)}
          renderMeta={(t) => (
            <span
              className={cn(
                "text-[11px]",
                t.dueDate
                  ? "text-muted-foreground"
                  : "text-muted-foreground/80",
              )}
            >
              {formatDue(t.dueDate)}
            </span>
          )}
          footer={
            selectedTaskIds.length > 0 ? (
              <div className="shrink-0 border-t border-border p-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    updateTasks(selectedTaskIds, { dueDate: null })
                  }
                >
                  <CalendarX className="h-3.5 w-3.5" />
                  Clear due date
                  {selectedTaskIds.length > 1
                    ? ` (${selectedTaskIds.length})`
                    : ""}
                </Button>
              </div>
            ) : null
          }
        />
      )}

      <CalendarDayDialog
        dateKey={openDay}
        open={!!openDay}
        onOpenChange={(next) => {
          if (!next) setOpenDay(null);
        }}
        tasks={openDay ? (tasksByDate.get(openDay) ?? []) : []}
        projectId={projectId}
      />
      <CalendarGenerateDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        tasks={visibleTasks}
        groups={groups}
        selectedIds={selectedTaskIds}
        onApplied={(firstDate) => {
          try {
            setCursor(parseISO(firstDate));
          } catch {
            /* keep month */
          }
        }}
      />
    </div>
  );
}
