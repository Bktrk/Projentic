import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  type TransitionEvent as ReactTransitionEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  CircleCheck,
  Eye,
  EyeOff,
  Check,
  GripVertical,
  ListChecks,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useLayerGroups, useLayerTasks, useOnLayerProjects } from "@/lib/selectors";
import {
  KANBAN_COLUMNS,
  groupColor,
  projectColor,
  type CustomChecklist,
  type KanbanColumnId,
  type Task,
  type TaskGroup,
} from "@/lib/types";
import { flattenGroupTree } from "@/lib/group-tree";
import { canCompleteTask, isBlockedByDeps, isLockedTask } from "@/lib/deps";
import {
  buildChecklistForGoal,
  customChecklistToGoal,
  goalsWithOpenIns,
  walkBackFromGoal,
  type GoalChecklist,
} from "@/lib/checklists";
import {
  beginPointerDrag,
  hitPointerDrop,
  onPointerDrop,
  subscribePointerDrag,
} from "@/lib/drag-drop";
import { CalendarDayDialog, CalendarGenerateDialog } from "@/components/views/calendar-view";
import { ChecklistCard } from "@/components/views/checklists-view";
import { CreateChecklistDialog } from "@/components/views/create-checklist-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Segmented } from "@/components/ui/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ColorDot } from "@/components/ui/color-dot";
import {
  SectionCount,
  SectionHeader as ProcessSectionHeader,
} from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import {
  PROJECT_CHOICE_EASE,
  projectChoiceClass,
  projectChoiceFill,
  projectChoiceStyle,
  useProjectPaint,
} from "@/components/ui/project-choice";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn, formatRelative } from "@/lib/utils";

const EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";
let cardWasDragged = false;
const WEEK_MS = 420;
const HEIGHT_MS = 300;

type CardList = {
  id: string;
  title: string | null;
  steps: Task[];
};

function weekStart(date: Date): Date {
  return startOfWeek(date, { weekStartsOn: 0 });
}

function weekTitle(start: Date): string {
  const end = addDays(start, 6);
  if (start.getMonth() === end.getMonth()) {
    return `${format(start, "MMM d")} – ${format(end, "d")}`;
  }
  return `${format(start, "MMM d")} – ${format(end, "MMM d")}`;
}

function cardChecklist(
  task: Task,
  tasks: Task[],
  customs: CustomChecklist[],
): CardList | null {
  const owned = customs.find(
    (c) => c.projectId === task.projectId && c.taskIds[c.taskIds.length - 1] === task.id,
  );
  if (owned) {
    const goal = customChecklistToGoal(owned, tasks);
    if (goal && goal.steps.length > 1) {
      return { id: goal.id, title: owned.name, steps: goal.steps };
    }
  }
  const steps = walkBackFromGoal(task, tasks);
  if (steps.length > 1) return { id: task.id, title: null, steps };
  return null;
}

const DayCell = memo(function DayCell({
  day,
  tasks,
  groups,
  inMonth,
  compact,
  focusedWeek,
  showWeekday,
  onFocus,
  onOpenDay,
}: {
  day: Date;
  tasks: Task[];
  groups: TaskGroup[];
  inMonth: boolean;
  compact: boolean;
  focusedWeek: boolean;
  showWeekday: boolean;
  onFocus: (id: string) => void;
  onOpenDay?: (key: string) => void;
}) {
  const key = format(day, "yyyy-MM-dd");
  const today = isSameDay(day, new Date());
  const limit = compact ? 2 : 3;
  const shown = tasks.slice(0, limit);
  const extra = tasks.length - shown.length;
  return (
    <div
      data-drop-day={key}
      role="button"
      tabIndex={0}
      onClick={() => onOpenDay?.(key)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenDay?.(key);
        }
      }}
      className={cn(
        "flex min-h-[4.5rem] cursor-pointer flex-col rounded-lg border bg-card px-1 py-1 data-[drop-over]:border-primary data-[drop-over]:bg-primary/10 data-[drop-over]:ring-1 data-[drop-over]:ring-primary/30",
        "transition-colors hover:border-primary/40 hover:bg-secondary/30",
        today ? "border-primary" : "border-border",
        !inMonth && "opacity-40",
        focusedWeek && inMonth && !today && "bg-secondary/40",
      )}
    >
      <div className="mb-1 flex items-baseline justify-between gap-1 px-0.5">
        {showWeekday ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {format(day, "EEE")}
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          className={cn(
            "text-[11px] font-medium tabular",
            today ? "text-primary" : "text-foreground",
          )}
          aria-label={format(day, "EEEE, MMMM d")}
          onClick={(e) => {
            e.stopPropagation();
            onOpenDay?.(key);
          }}
        >
          {format(day, "d")}
        </button>
      </div>
      <div className="flex min-h-0 flex-col gap-0.5">
        {shown.map((task) => (
          <button
            key={task.id}
            type="button"
            data-chip
            onClick={(e) => {
              e.stopPropagation();
              onFocus(task.id);
            }}
            className={cn(
              "flex w-full min-w-0 items-center gap-1 rounded-md bg-secondary px-1 py-0.5 text-left text-[10px] leading-tight text-foreground",
              task.status === "completed" && "opacity-70 line-through",
            )}
          >
            <ColorDot color={groupColor(task.groupId, groups)} className="h-1.5 w-1.5" />
            <span className="truncate">{task.name}</span>
          </button>
        ))}
        {extra > 0 && (
          <p className="px-1 text-[10px] text-muted-foreground">+{extra} more</p>
        )}
      </div>
    </div>
  );
});

function WeekFilmstrip({
  anchor,
  onAnchor,
  renderWeek,
  apiRef,
}: {
  anchor: Date;
  onAnchor: (next: Date) => void;
  renderWeek: (start: Date) => ReactNode;
  apiRef: RefObject<{ nudge: (dir: -1 | 1) => void } | null>;
}) {
  const viewRef = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [easing, setEasing] = useState(false);
  const dragXRef = useRef(0);
  const pendingDir = useRef<-1 | 0 | 1>(0);
  const skipAnchorReset = useRef(false);
  const anchorRef = useRef(anchor);
  const onAnchorRef = useRef(onAnchor);
  anchorRef.current = anchor;
  onAnchorRef.current = onAnchor;
  const pointer = useRef<{
    id: number;
    x: number;
    lastX: number;
    lastT: number;
    vx: number;
    moved: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const apply = () => setViewW(el.clientWidth);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (skipAnchorReset.current) {
      skipAnchorReset.current = false;
      return;
    }
    pendingDir.current = 0;
    dragXRef.current = 0;
    setEasing(false);
    setDragX(0);
  }, [anchor]);

  const commit = (dir: -1 | 1) => {
    if (pendingDir.current !== dir) return;
    pendingDir.current = 0;
    skipAnchorReset.current = true;
    onAnchorRef.current(addWeeks(anchorRef.current, dir));
    dragXRef.current = 0;
    setEasing(false);
    setDragX(0);
  };

  useEffect(() => {
    if (!easing || !pendingDir.current) return;
    const dir = pendingDir.current;
    const t = window.setTimeout(() => {
      if (pendingDir.current !== dir) return;
      commit(dir);
    }, WEEK_MS + 80);
    return () => window.clearTimeout(t);
  }, [easing, dragX]);

  const nudge = (dir: -1 | 1) => {
    if (pendingDir.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onAnchorRef.current(addWeeks(anchorRef.current, dir));
      return;
    }
    const w = viewRef.current?.clientWidth ?? viewW;
    if (w < 8) {
      onAnchorRef.current(addWeeks(anchorRef.current, dir));
      return;
    }
    pendingDir.current = dir;
    const x = dir === 1 ? -w : w;
    dragXRef.current = x;
    setEasing(true);
    setDragX(x);
  };

  useEffect(() => {
    apiRef.current = { nudge };
  });

  const onTransitionEnd = (e: ReactTransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== "transform") return;
    const dir = pendingDir.current;
    if (!dir) return;
    commit(dir);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pendingDir.current) return;
    if ((e.target as HTMLElement).closest("button")) return;
    pointer.current = {
      id: e.pointerId,
      x: e.clientX,
      lastX: e.clientX,
      lastT: e.timeStamp,
      vx: 0,
      moved: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = pointer.current;
    if (!p || e.pointerId !== p.id) return;
    const dx = e.clientX - p.x;
    const dt = e.timeStamp - p.lastT;
    if (dt > 0) p.vx = (e.clientX - p.lastX) / dt;
    p.lastX = e.clientX;
    p.lastT = e.timeStamp;
    if (!p.moved && Math.abs(dx) < 8) return;
    if (!p.moved) {
      p.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const w = viewRef.current?.clientWidth ?? 1;
    const clamped = Math.max(-w, Math.min(w, dx));
    dragXRef.current = clamped;
    setEasing(false);
    setDragX(clamped);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const clip = e.currentTarget;
    if (clip.hasPointerCapture(e.pointerId)) clip.releasePointerCapture(e.pointerId);
    const p = pointer.current;
    if (!p || e.pointerId !== p.id) return;
    pointer.current = null;
    if (!p.moved) return;
    // Swallow only the click from this pan, and drop the listener if none arrives.
    let gone = false;
    const swallow = (click: MouseEvent) => {
      if (gone) return;
      gone = true;
      click.preventDefault();
      click.stopPropagation();
      clip.removeEventListener("click", swallow, true);
    };
    clip.addEventListener("click", swallow, true);
    window.setTimeout(() => {
      if (gone) return;
      gone = true;
      clip.removeEventListener("click", swallow, true);
    }, 0);
    const w = viewRef.current?.clientWidth ?? 1;
    const dx = dragXRef.current;
    const dir: -1 | 0 | 1 =
      dx < -w * 0.18 || p.vx < -0.55 ? 1 : dx > w * 0.18 || p.vx > 0.55 ? -1 : 0;
    if (!dir) {
      dragXRef.current = 0;
      setEasing(true);
      setDragX(0);
      return;
    }
    pendingDir.current = dir;
    const x = dir === 1 ? -w : w;
    dragXRef.current = x;
    setEasing(true);
    setDragX(x);
  };

  const weeks = [addWeeks(anchor, -1), anchor, addWeeks(anchor, 1)];
  const width = viewW || undefined;

  return (
    <div
      ref={viewRef}
      className="w-full cursor-grab overflow-hidden active:cursor-grabbing"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className="flex"
        onTransitionEnd={onTransitionEnd}
        style={{
          width: width ? width * 3 : "300%",
          transform: width
            ? `translate3d(${-width + dragX}px, 0, 0)`
            : `translate3d(calc(-33.333% + ${dragX}px), 0, 0)`,
          transition: easing ? `transform ${WEEK_MS}ms ${EASE}` : "none",
        }}
      >
        {weeks.map((start) => (
          <div
            key={format(start, "yyyy-MM-dd")}
            className="shrink-0"
            style={{ width: width ?? "33.333%" }}
          >
            {renderWeek(start)}
          </div>
        ))}
      </div>
    </div>
  );
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Crossfade the day/week/month grid. The outgoing layer is taken out of flow so height still eases. */
function SpanCrossfade({ fadeKey, children }: { fadeKey: string; children: ReactNode }) {
  const prev = useRef<{ key: string; node: ReactNode }>({ key: fadeKey, node: children });
  const [ghost, setGhost] = useState<null | { key: string; node: ReactNode }>(null);

  useLayoutEffect(() => {
    const snap = prev.current;
    if (snap.key !== fadeKey) {
      if (prefersReducedMotion()) setGhost(null);
      else setGhost({ key: snap.key, node: snap.node });
    }
    prev.current = { key: fadeKey, node: children };
  }, [fadeKey, children]);

  useEffect(() => {
    if (!ghost) return;
    const t = window.setTimeout(() => setGhost(null), 280);
    return () => window.clearTimeout(t);
  }, [ghost]);

  return (
    <div className="relative">
      {ghost ? (
        <div
          key={ghost.key}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0"
          style={{ animation: `view-fade-out 260ms ${EASE} both` }}
        >
          {ghost.node}
        </div>
      ) : null}
      <div key={fadeKey} style={ghost ? { animation: `view-reveal 260ms ${EASE} both` } : undefined}>
        {children}
      </div>
    </div>
  );
}

/** Slide/fade a day or month the way the week filmstrip eases a week. */
function CalendarSlide({
  pageKey,
  dirRef,
  children,
}: {
  pageKey: string;
  dirRef: { current: -1 | 0 | 1 };
  children: ReactNode;
}) {
  const prev = useRef<{ key: string; node: ReactNode }>({ key: pageKey, node: children });
  const [ghost, setGhost] = useState<null | { key: string; node: ReactNode; dir: -1 | 1 }>(null);

  useLayoutEffect(() => {
    const snap = prev.current;
    if (snap.key !== pageKey) {
      const dir = dirRef.current;
      dirRef.current = 0;
      if (!prefersReducedMotion() && (dir === 1 || dir === -1)) {
        setGhost({ key: snap.key, node: snap.node, dir });
      } else {
        setGhost(null);
      }
    }
    prev.current = { key: pageKey, node: children };
  }, [pageKey, children, dirRef]);

  useEffect(() => {
    if (!ghost) return;
    const t = window.setTimeout(() => setGhost(null), WEEK_MS + 40);
    return () => window.clearTimeout(t);
  }, [ghost]);

  const enter = ghost ? (ghost.dir === 1 ? "cal-in-right" : "cal-in-left") : null;
  const exit = ghost ? (ghost.dir === 1 ? "cal-out-left" : "cal-out-right") : null;

  return (
    <div className="relative overflow-hidden">
      {ghost && exit ? (
        <div
          key={ghost.key}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0"
          style={{ animation: `${exit} ${WEEK_MS}ms ${EASE} both` }}
        >
          {ghost.node}
        </div>
      ) : null}
      <div key={pageKey} style={enter ? { animation: `${enter} ${WEEK_MS}ms ${EASE} both` } : undefined}>
        {children}
      </div>
    </div>
  );
}

type CalendarSpan = "day" | "week" | "month";

function PlanningCalendar({
  tasks,
  tasksByDate,
  groups,
  onFocus,
}: {
  tasks: Task[];
  tasksByDate: Map<string, Task[]>;
  groups: TaskGroup[];
  onFocus: (id: string) => void;
}) {
  const projectId = useStore((s) => s.activeProjectId);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const [cursor, setCursor] = useState(() => new Date());
  const [span, setSpan] = useState<CalendarSpan>("week");
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const innerRef = useRef<HTMLDivElement>(null);
  const [frameH, setFrameH] = useState<number | null>(null);
  const apiRef = useRef<{ nudge: (dir: -1 | 1) => void } | null>(null);
  const slideDir = useRef<-1 | 0 | 1>(0);

  const anchor = weekStart(cursor);
  const cursorKey = format(cursor, "yyyy-MM-dd");

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const measure = () => setFrameH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [span, cursorKey]);

  const shift = (dir: -1 | 1) => {
    if (span === "week") {
      if (apiRef.current) apiRef.current.nudge(dir);
      else setCursor((d) => addWeeks(d, dir));
      return;
    }
    slideDir.current = dir;
    setCursor((d) => (span === "day" ? addDays(d, dir) : addMonths(d, dir)));
  };

  const latestDue = useMemo(() => {
    let latest: string | null = null;
    for (const key of tasksByDate.keys()) {
      if (!latest || key > latest) latest = key;
    }
    return latest;
  }, [tasksByDate]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [cursorKey]);

  const renderWeek = (start: Date) => {
    const days = eachDayOfInterval({ start, end: addDays(start, 6) });
    return (
      <div className="grid grid-cols-7 gap-1 px-3 pb-3 sm:px-4">
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          return (
            <DayCell
              key={key}
              day={day}
              tasks={tasksByDate.get(key) ?? []}
              groups={groups}
              inMonth
              compact
              focusedWeek={false}
              showWeekday
              onFocus={onFocus}
              onOpenDay={setOpenDay}
            />
          );
        })}
      </div>
    );
  };

  const period = span === "day" ? "day" : span === "week" ? "week" : "month";
  const title =
    span === "day"
      ? format(cursor, "EEEE, MMM d")
      : span === "week"
        ? weekTitle(anchor)
        : format(cursor, "MMMM yyyy");

  return (
    <div data-planning-span={span} data-planning-cursor={cursorKey}>
      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 sm:px-4" data-no-pan>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={`Previous ${period}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => shift(-1)}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">{title}</h3>
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setCursor(new Date())}
        >
          Today
        </Button>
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
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1 text-xs"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setGenerateOpen(true)}
        >
          <CalendarRange className="h-3.5 w-3.5" />
          Generate
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1 text-xs"
          disabled={!latestDue}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            if (!latestDue) return;
            setCursor(parseISO(latestDue));
          }}
        >
          <ChevronsRight className="h-3.5 w-3.5" />
          End
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={`Next ${period}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => shift(1)}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div
        className="overflow-hidden"
        style={{
          height: frameH ?? undefined,
          transition: `height ${HEIGHT_MS}ms ${EASE}`,
        }}
      >
        <div ref={innerRef}>
          <SpanCrossfade fadeKey={span}>
            {span === "week" && (
              <WeekFilmstrip
                anchor={anchor}
                onAnchor={setCursor}
                renderWeek={renderWeek}
                apiRef={apiRef}
              />
            )}
            {span === "day" && (
              <CalendarSlide pageKey={cursorKey} dirRef={slideDir}>
                <div className="px-3 pb-3 sm:px-4">
                  <DayCell
                    day={cursor}
                    tasks={tasksByDate.get(cursorKey) ?? []}
                    groups={groups}
                    inMonth
                    compact={false}
                    focusedWeek
                    showWeekday
                    onFocus={onFocus}
                    onOpenDay={setOpenDay}
                  />
                </div>
              </CalendarSlide>
            )}
            {span === "month" && (
              <CalendarSlide
                pageKey={format(startOfMonth(cursor), "yyyy-MM")}
                dirRef={slideDir}
              >
                <div>
                  <div className="mb-1 grid grid-cols-7 gap-1 px-3 sm:px-4">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                      <div
                        key={d}
                        className="px-1 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
                      >
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1 px-3 pb-3 sm:px-4">
                    {monthDays.map((day) => {
                      const key = format(day, "yyyy-MM-dd");
                      return (
                        <DayCell
                          key={key}
                          day={day}
                          tasks={tasksByDate.get(key) ?? []}
                          groups={groups}
                          inMonth={isSameMonth(day, cursor)}
                          compact={false}
                          focusedWeek={weekStart(day).getTime() === anchor.getTime()}
                          showWeekday={false}
                          onFocus={onFocus}
                          onOpenDay={setOpenDay}
                        />
                      );
                    })}
                  </div>
                </div>
              </CalendarSlide>
            )}
          </SpanCrossfade>
        </div>
      </div>
      {projectId && (
        <CalendarDayDialog
          dateKey={openDay}
          open={!!openDay}
          onOpenChange={(next) => {
            if (!next) setOpenDay(null);
          }}
          tasks={openDay ? (tasksByDate.get(openDay) ?? []) : []}
          projectId={projectId}
        />
      )}
      <CalendarGenerateDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        tasks={tasks}
        groups={groups}
        selectedIds={selectedTaskIds}
        onApplied={(firstDate) => {
          try {
            setCursor(parseISO(firstDate));
          } catch {
            /* keep the current date */
          }
        }}
      />
    </div>
  );
}

function InlineSteps({
  list,
  tasks,
  open,
}: {
  list: CardList;
  tasks: Task[];
  open: boolean;
}) {
  const setTaskStatus = useStore((s) => s.setTaskStatus);
  return (
    <div
      className="grid"
      style={{
        gridTemplateRows: open ? "1fr" : "0fr",
        transition: `grid-template-rows ${HEIGHT_MS}ms ${EASE}`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="overflow-hidden">
        {list.title && (
          <p className="px-0.5 pt-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {list.title}
          </p>
        )}
        <ol className="space-y-0.5 pb-0.5 pt-1.5">
          {list.steps.map((step, index) => {
            const done = step.status === "completed";
            const locked = isBlockedByDeps(step, tasks);
            const canToggleOn = canCompleteTask(step, tasks);
            const isGoal = step.id === list.steps[list.steps.length - 1]?.id && list.steps.length > 1;
            return (
              <li key={`${list.id}-${step.id}-${index}`} className="flex items-start gap-2 rounded-md px-0.5 py-1">
                <Checkbox
                  checked={done}
                  disabled={!done && !canToggleOn}
                  className="mt-0.5"
                  aria-label={done ? `Mark ${step.name} not done` : `Mark ${step.name} done`}
                  onCheckedChange={(v) => {
                    if (v === true) {
                      if (!canToggleOn) return;
                      setTaskStatus(step.id, "completed");
                    } else {
                      setTaskStatus(step.id, "active");
                    }
                  }}
                />
                <span
                  className={cn(
                    "min-w-0 flex-1 text-xs leading-snug",
                    done && "text-muted-foreground line-through",
                    locked && !done && "text-muted-foreground",
                  )}
                >
                  {step.name}
                  {isGoal && (
                    <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">goal</span>
                  )}
                  {locked && !done && (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                      <Lock className="h-2.5 w-2.5" />
                      Locked
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

type GhostMeta = { offsetX: number; offsetY: number; width: number };

function ChecklistAnchor({
  focused,
  children,
}: {
  focused: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focused) return;
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focused]);
  return <div ref={ref}>{children}</div>;
}

function moveGhost(el: HTMLDivElement | null, meta: GhostMeta | null, x: number, y: number) {
  if (!el || !meta) return;
  el.style.transform = `translate3d(${x - meta.offsetX}px, ${y - meta.offsetY}px, 0)`;
}

type BoardSection = { groupId: string; name: string; color: string; tasks: Task[] };

const PlanningCard = memo(function PlanningCard({
  task,
  list,
  taskTags,
  locked,
  open,
  allTasks,
  onPointerDown,
  onToggleOpen,
}: {
  task: Task;
  list: CardList | null;
  taskTags: Array<{ id: string; name: string; color: string }>;
  locked: boolean;
  open: boolean;
  allTasks: Task[];
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>, task: Task) => void;
  onToggleOpen: (taskId: string) => void;
}) {
  const done = task.status === "completed";
  const stepDone = list ? list.steps.filter((s) => s.status === "completed").length : 0;
  const stepTotal = list?.steps.length ?? 0;
  const pct = stepTotal === 0 ? 0 : Math.round((stepDone / stepTotal) * 100);
  return (
    <div
      data-planning-card={task.id}
      data-task-id={task.id}
      onPointerDown={(e) => onPointerDown(e, task)}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-checklist]")) return;
        if (cardWasDragged) return;
        if (!list) return;
        onToggleOpen(task.id);
      }}
      className={cn(
        "rounded-lg border border-border bg-[var(--app-elevated)] p-2.5 select-none",
        locked ? "cursor-grab opacity-80" : "cursor-grab active:cursor-grabbing",
        open && "border-primary/40",
      )}
    >
      <div className="flex items-start gap-2">
        {done && <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />}
        {locked && !done && <Lock className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />}
        <p className={cn("text-sm font-medium leading-snug", done && "line-through decoration-muted-foreground/80")}>
          {task.name}
        </p>
      </div>
      {taskTags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {taskTags.map((tag) => (
            <Badge key={tag.id} variant="secondary" className="h-4 px-1.5 text-[10px]" style={{ color: tag.color }}>
              {tag.name}
            </Badge>
          ))}
        </div>
      )}
      {task.dueDate && (
        <p className="mt-1.5 text-[10px] text-muted-foreground">{formatRelative(task.dueDate)}</p>
      )}
      {list && (
        <div className="mt-2 flex items-center gap-2">
          <Progress value={pct} className="h-1 flex-1" />
          <span className="text-[10px] text-muted-foreground tabular">
            {stepDone}/{stepTotal}
          </span>
        </div>
      )}
      {list && (
        <div data-checklist>
          <InlineSteps list={list} tasks={allTasks} open={open} />
        </div>
      )}
    </div>
  );
});

const BoardColumn = memo(function BoardColumn({
  id,
  label,
  sections,
  openId,
  listsByTask,
  tagsByTask,
  tasks,
  onPointerDown,
  onToggleOpen,
}: {
  id: KanbanColumnId;
  label: string;
  sections: BoardSection[];
  openId: string | null;
  listsByTask: Map<string, CardList | null>;
  tagsByTask: Map<string, Array<{ id: string; name: string; color: string }>>;
  tasks: Task[];
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>, task: Task) => void;
  onToggleOpen: (taskId: string) => void;
}) {
  const visibleCount = sections.reduce((n, s) => n + s.tasks.length, 0);
  return (
    <div
      data-drop-col={id}
      className="flex min-w-[12rem] flex-1 flex-col rounded-xl border border-border bg-card/60 data-[drop-over]:ring-1 data-[drop-over]:ring-primary/40"
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h3>
        <span className="text-[10px] text-muted-foreground tabular">{visibleCount}</span>
      </div>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-2">
        {sections.length === 0 && (
          <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">Nothing here</p>
        )}
        {sections.map((section) => (
          <div key={`${id}-${section.groupId}`} className="space-y-1.5">
            <ProcessSectionHeader
              name={section.name}
              count={section.tasks.length}
              color={section.color}
              className="px-0.5"
              nameClassName="text-[10px]"
            />
            <div className="flex flex-col gap-2">
              {section.tasks.map((task) => (
                <PlanningCard
                  key={task.id}
                  task={task}
                  list={listsByTask.get(task.id) ?? null}
                  taskTags={tagsByTask.get(task.id) ?? EMPTY_TAGS}
                  locked={isLockedTask(task, tasks)}
                  open={openId === task.id}
                  allTasks={tasks}
                  onPointerDown={onPointerDown}
                  onToggleOpen={onToggleOpen}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

const EMPTY_TAGS: Array<{ id: string; name: string; color: string }> = [];

const SECTION_KEY = "projentic.planning.sections";
type SectionId = "calendar" | "board" | "checklists";
const DEFAULT_SECTIONS: SectionId[] = ["calendar", "board", "checklists"];
const SECTION_LABEL: Record<SectionId, string> = {
  calendar: "Calendar",
  board: "Board",
  checklists: "Checklists",
};

function readSectionOrder(): SectionId[] {
  if (typeof localStorage === "undefined") return DEFAULT_SECTIONS;
  try {
    const raw = localStorage.getItem(SECTION_KEY);
    if (!raw) return DEFAULT_SECTIONS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_SECTIONS;
    const ids = parsed.filter(
      (id): id is SectionId => id === "calendar" || id === "board" || id === "checklists",
    );
    if (ids.length !== 3 || new Set(ids).size !== 3) return DEFAULT_SECTIONS;
    return ids;
  } catch {
    return DEFAULT_SECTIONS;
  }
}

function saveSectionOrder(order: SectionId[]) {
  try {
    localStorage.setItem(SECTION_KEY, JSON.stringify(order));
  } catch {
    /* this preference stays in the browser */
  }
}

function SectionHeader({
  title,
  index,
  count,
  onMove,
  onGripDown,
  onGripMove,
  onGripUp,
  children,
}: {
  title: string;
  index: number;
  count: number;
  onMove: (dir: -1 | 1) => void;
  onGripDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onGripMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onGripUp: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  children?: ReactNode;
}) {
  return (
    <div data-section-header className="flex flex-wrap items-center gap-1.5 px-3 pt-2 sm:px-4">
      <button
        type="button"
        data-section-grip
        aria-label={`Move ${title}`}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground/80 hover:bg-secondary hover:text-foreground"
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            onMove(-1);
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            onMove(1);
          }
        }}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
      <div className="ml-auto flex flex-wrap items-center gap-1.5">{children}</div>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7"
            aria-label={`${title} actions`}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-40 p-1">
          <button
            type="button"
            disabled={index === 0}
            className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary disabled:opacity-40"
            onClick={() => onMove(-1)}
          >
            Move up
          </button>
          <button
            type="button"
            disabled={index === count - 1}
            className="flex w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-secondary disabled:opacity-40"
            onClick={() => onMove(1)}
          >
            Move down
          </button>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function checklistLabel(list: GoalChecklist): string {
  return list.customName || list.goal.name;
}

const MENU_EASE =
  "grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]";

function ChecklistMenuRow({
  active,
  label,
  hint,
  count,
  chevron,
  color,
  dot,
  onClick,
}: {
  active?: boolean;
  label: string;
  hint?: string;
  count?: number;
  chevron?: boolean;
  color?: string;
  dot?: boolean;
  onClick: () => void;
}) {
  const painted = useProjectPaint(color);
  return (
    <button
      type="button"
      data-active={active ? "true" : undefined}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
        painted ? projectChoiceClass : "transition-colors hover:bg-secondary data-[active=true]:bg-secondary",
      )}
      style={painted ? projectChoiceStyle(painted) : undefined}
      onClick={onClick}
    >
      {dot && color ? <ColorDot color={color} className="h-2.5 w-2.5" /> : null}
      {chevron ? null : (
        <Check
          className={cn("h-3.5 w-3.5 shrink-0", active ? "opacity-100" : "opacity-0")}
          style={active && painted ? { color: painted } : undefined}
        />
      )}
      <MiddleTruncate className="min-w-0">{label}</MiddleTruncate>
      {typeof count === "number" ? <SectionCount count={count} /> : null}
      {hint ? (
        <span
          className={cn("shrink-0 text-[10px]", painted ? "" : "text-muted-foreground")}
          style={painted && !chevron ? { color: painted } : undefined}
        >
          {hint}
        </span>
      ) : null}
      <span className="flex-1" />
      {chevron ? (
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : null}
    </button>
  );
}

/** Projects first, then that project's checklists. One project skips the first step. */
function ChecklistPicker({
  lists,
  projects,
  value,
  onChange,
}: {
  lists: GoalChecklist[];
  projects: { id: string; name: string; color: string }[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuProjectId, setMenuProjectId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const selected = lists.find((list) => list.id === value) ?? null;
  const several = projects.length > 1;
  const q = query.trim().toLowerCase();
  const searching = q.length > 0;
  const showingProjects = several && !searching && !menuProjectId;
  const drilled = projects.find((project) => project.id === menuProjectId) ?? null;
  const projectLists = (projectId: string) =>
    lists.filter((list) => list.goal.projectId === projectId);
  const matches = searching
    ? lists.filter((list) => checklistLabel(list).toLowerCase().includes(q))
    : [];
  const hopPool = selected
    ? projectLists(selected.goal.projectId)
    : projectLists(projects[0]?.id ?? "");

  const hop = (dir: -1 | 1) => {
    const pool = hopPool.length ? hopPool : lists;
    if (!pool.length) return;
    const index = pool.findIndex((list) => list.id === value);
    const start = index < 0 ? 0 : index;
    const next = pool[(start + dir + pool.length) % pool.length];
    onChange(next.id);
  };

  const listsFor = drilled ? projectLists(drilled.id) : projectLists(projects[0]?.id ?? "");
  const buttonProject = selected
    ? projects.find((project) => project.id === selected.goal.projectId)
    : projects.length === 1
      ? projects[0]
      : undefined;
  const buttonPaint = useProjectPaint(buttonProject?.color);
  const drilledPaint = useProjectPaint(drilled?.color);

  return (
    <div className="flex min-w-0 items-center">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="h-7 w-7 shrink-0"
        onClick={() => hop(-1)}
        aria-label="Previous checklist"
        disabled={!hopPool.length}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setQuery("");
            setMenuProjectId(null);
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn(
              "h-7 min-w-0 flex-1 justify-between bg-card px-2.5 text-[11px] font-normal",
              PROJECT_CHOICE_EASE,
            )}
            aria-label="Checklist"
            style={projectChoiceFill(buttonPaint)}
          >
            {buttonProject ? (
              <ColorDot color={buttonProject.color} className="h-2.5 w-2.5" />
            ) : null}
            <MiddleTruncate className="min-w-0 flex-1 text-left">
              {selected ? checklistLabel(selected) : "Checklist"}
            </MiddleTruncate>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[var(--radix-popover-trigger-width)] min-w-[16rem] p-1.5"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchRef.current?.focus();
          }}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search checklists…"
              size="sm"
              className="h-7 pl-7 text-xs"
              aria-label="Search checklists"
            />
          </div>
          <div
            className={cn("mt-1", MENU_EASE)}
            style={{ gridTemplateRows: showingProjects ? "1fr" : "0fr" }}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="max-h-64 overflow-y-auto">
                {projects.map((project) => (
                  <ChecklistMenuRow
                    key={project.id}
                    label={project.name}
                    count={projectLists(project.id).length}
                    chevron
                    dot
                    color={project.color}
                    active={project.id === selected?.goal.projectId}
                    onClick={() => setMenuProjectId(project.id)}
                  />
                ))}
              </div>
            </div>
          </div>
          <div
            className={MENU_EASE}
            style={{ gridTemplateRows: !showingProjects && !searching ? "1fr" : "0fr" }}
          >
            <div className="min-h-0 overflow-hidden">
              {several && drilled ? (
                <button
                  type="button"
                  className={cn(
                    "mb-0.5 flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs",
                    projectChoiceClass,
                  )}
                  aria-label="Back to systems"
                  style={{
                    ...projectChoiceStyle(drilledPaint),
                    color: drilledPaint,
                    background: drilledPaint
                      ? `color-mix(in oklab, ${drilledPaint} 12%, transparent)`
                      : undefined,
                  }}
                  onClick={() => setMenuProjectId(null)}
                >
                  <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                  {drilled ? <ColorDot color={drilled.color} className="h-2.5 w-2.5" /> : null}
                  <span className="min-w-0 flex-1 truncate">{drilled.name}</span>
                </button>
              ) : null}
              <div className="max-h-64 overflow-y-auto">
                {listsFor.length === 0 ? (
                  <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                    No checklists
                  </p>
                ) : (
                  listsFor.map((list) => (
                    <ChecklistMenuRow
                      key={list.id}
                      active={list.id === value}
                      label={checklistLabel(list)}
                      color={(drilled ?? projects[0])?.color}
                      onClick={() => {
                        onChange(list.id);
                        setOpen(false);
                      }}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
          <div
            className={MENU_EASE}
            style={{ gridTemplateRows: searching ? "1fr" : "0fr" }}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="max-h-64 overflow-y-auto">
                {matches.length === 0 ? (
                  <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                    No matching checklists
                  </p>
                ) : (
                  matches.map((list) => {
                    const project = projects.find((item) => item.id === list.goal.projectId);
                    return (
                      <ChecklistMenuRow
                        key={list.id}
                        active={list.id === value}
                        label={checklistLabel(list)}
                        hint={several ? project?.name : undefined}
                        color={project?.color}
                        dot={several}
                        onClick={() => {
                          onChange(list.id);
                          setOpen(false);
                        }}
                      />
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="h-7 w-7 shrink-0"
        onClick={() => hop(1)}
        aria-label="Next checklist"
        disabled={!hopPool.length}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function PlanningView() {
  const projectId = useStore((s) => s.activeProjectId);
  const tasks = useLayerTasks();
  const groups = useLayerGroups();
  const layerProjects = useOnLayerProjects();
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const tags = useStore((s) => s.tags);
  const customChecklists = useStore((s) => s.customChecklists);
  const moveTaskKanban = useStore((s) => s.moveTaskKanban);
  const updateTasks = useStore((s) => s.updateTasks);
  const setTaskStatus = useStore((s) => s.setTaskStatus);
  const selectTask = useStore((s) => s.selectTask);
  const checklistFilterTaskId = useStore((s) => s.checklistFilterTaskId);
  const selectedTaskId = useStore((s) => s.selectedTaskId);

  const [showLocked, setShowLocked] = useState(false);
  const [pickedListId, setPickedListId] = useState<string | null>(null);
  const [sectionOrder, setSectionOrder] = useState<SectionId[]>(readSectionOrder);
  const [dragSlot, setDragSlot] = useState<number | null>(null);
  const sectionEls = useRef<Partial<Record<SectionId, HTMLElement | null>>>({});
  const orderRef = useRef(sectionOrder);
  orderRef.current = sectionOrder;
  const gripDrag = useRef<{
    id: SectionId;
    pointerId: number;
    startY: number;
    lastY: number;
    grabOffset: number;
    barH: number;
    origin: number;
    slot: number;
    ty: number;
    raf: number;
    ready: boolean;
    foldTimer: number;
  } | null>(null);
  const unfoldAfterFlip = useRef(false);
  const foldGen = useRef(0);
  const unfoldTimers = useRef<number[]>([]);
  const flipFrom = useRef<Map<SectionId, number> | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const ghostElRef = useRef<HTMLDivElement | null>(null);
  const hoverElRef = useRef<HTMLElement | null>(null);
  const hoverRaf = useRef(0);
  const hoverPoint = useRef({ x: 0, y: 0 });
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const pressRef = useRef<{
    id: string;
    name: string;
    x: number;
    y: number;
    dragged: boolean;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    width: number;
    el: HTMLElement;
  } | null>(null);

  const listsByTask = useMemo(() => {
    const map = new Map<string, CardList | null>();
    const customs = customChecklists ?? [];
    for (const task of tasks) map.set(task.id, cardChecklist(task, tasks, customs));
    return map;
  }, [tasks, customChecklists]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const key = task.dueDate.slice(0, 10);
      const list = map.get(key);
      if (list) list.push(task);
      else map.set(key, [task]);
    }
    return map;
  }, [tasks]);

  const projectIds = useMemo(() => {
    const ids = new Set<string>();
    for (const task of tasks) ids.add(task.projectId);
    if (projectId) ids.add(projectId);
    return ids;
  }, [tasks, projectId]);

  const allLists = useMemo(() => {
    const customs = (customChecklists ?? []).filter((c) => projectIds.has(c.projectId));
    const custom = customs
      .map((c) => customChecklistToGoal(c, tasks))
      .filter((g): g is GoalChecklist => !!g);
    const customGoals = new Set(custom.map((g) => g.goal.id));
    const scoped = tasks.filter((t) => projectIds.has(t.projectId));
    const auto = goalsWithOpenIns(scoped)
      .filter((g) => !customGoals.has(g.id))
      .map((g) => buildChecklistForGoal(g, tasks));
    let lists = [...custom, ...auto];
    if (focusId && !lists.some((l) => l.goal.id === focusId || l.id === focusId || l.steps.some((s) => s.id === focusId))) {
      const task = tasks.find((t) => t.id === focusId);
      if (task) {
        lists = [{ id: task.id, goal: task, steps: walkBackFromGoal(task, tasks) }, ...lists];
      }
    }
    return lists;
  }, [customChecklists, tasks, projectIds, focusId]);

  useEffect(() => {
    if (!checklistFilterTaskId) return;
    setFocusId(checklistFilterTaskId);
    useStore.setState({ checklistFilterTaskId: null });
  }, [checklistFilterTaskId]);

  useEffect(() => {
    if (!focusId) return;
    const match = allLists.find(
      (list) =>
        list.id === focusId ||
        list.goal.id === focusId ||
        list.steps.some((step) => step.id === focusId),
    );
    if (match) setPickedListId(match.id);
  }, [focusId, allLists]);

  useEffect(() => {
    if (pickedListId && allLists.some((list) => list.id === pickedListId)) return;
    setPickedListId(allLists[0]?.id ?? null);
  }, [allLists, pickedListId]);

  const shownList = allLists.find((list) => list.id === pickedListId) ?? null;
  const shownFocused = !!shownList && (
    focusId === shownList.id ||
    focusId === shownList.goal.id ||
    shownList.steps.some((step) => step.id === focusId)
  );

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.planningChecklists = "on";
    return () => {
      delete root.dataset.planningChecklists;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || createOpen) return;
      if (document.querySelector("[role='dialog']")) return;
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
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [createOpen]);

  const orderedGroups = useMemo(
    () => (projectId ? flattenGroupTree(groups, projectId) : []),
    [groups, projectId],
  );

  const lockedCount = useMemo(
    () => tasks.filter((t) => isLockedTask(t, tasks)).length,
    [tasks],
  );

  const byCol = useMemo(() => {
    const result: Record<KanbanColumnId, Array<{ groupId: string; name: string; color: string; tasks: Task[] }>> = {
      todo: [],
      in_progress: [],
      done: [],
    };
    for (const col of KANBAN_COLUMNS) {
      const colTasks = tasks.filter((t) => t.kanbanColumn === col.id);
      const push = (groupId: string, name: string, color: string, rows: Task[]) => {
        let gt = rows;
        if (!showLocked) gt = gt.filter((t) => !isLockedTask(t, tasks));
        else {
          gt = [...gt].sort((a, b) => {
            const la = isLockedTask(a, tasks) ? 1 : 0;
            const lb = isLockedTask(b, tasks) ? 1 : 0;
            if (la !== lb) return la - lb;
            return a.order - b.order;
          });
        }
        if (!showLocked) gt = [...gt].sort((a, b) => a.order - b.order);
        if (gt.length) result[col.id].push({ groupId, name, color, tasks: gt });
      };
      for (const g of orderedGroups) {
        push(g.id, g.name, groupColor(g.id, groups), colTasks.filter((t) => t.groupId === g.id));
      }
      const known = new Set(orderedGroups.map((g) => g.id));
      push("__orphan__", "No process", "var(--app-muted)", colTasks.filter((t) => !known.has(t.groupId)));
    }
    return result;
  }, [tasks, orderedGroups, showLocked, groups]);

  const tagsByTask = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string; color: string }>>();
    for (const task of tasks) {
      if (!task.tagIds.length) continue;
      const row = tags.filter((t) => task.tagIds.includes(t.id));
      if (row.length) map.set(task.id, row);
    }
    return map;
  }, [tasks, tags]);

  const onCardPointerDown = (e: React.PointerEvent<HTMLDivElement>, task: Task) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-checklist]") || (e.target as HTMLElement).closest("[data-section-grip]")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    pressRef.current = {
      id: task.id,
      name: task.name,
      x: e.clientX,
      y: e.clientY,
      dragged: false,
      pointerId: e.pointerId,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      el: e.currentTarget,
    };
  };

  const toggleCardOpen = (taskId: string) => {
    setOpenId((id) => (id === taskId ? null : taskId));
  };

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
  const updateTasksRef = useRef(updateTasks);
  updateTasksRef.current = updateTasks;

  const clearDragUi = () => {
    if (hoverElRef.current) {
      delete hoverElRef.current.dataset.dropOver;
      hoverElRef.current = null;
    }
    const press = pressRef.current;
    if (press?.el) press.el.classList.remove("pointer-events-none", "opacity-40");
    if (ghostElRef.current) ghostElRef.current.hidden = true;
    if (hoverRaf.current) {
      cancelAnimationFrame(hoverRaf.current);
      hoverRaf.current = 0;
    }
  };

  const paintHover = () => {
    hoverRaf.current = 0;
    const hit = hitPointerDrop(hoverPoint.current.x, hoverPoint.current.y);
    const next = hit && (hit.zone === "day" || hit.zone === "col") ? hit.el : null;
    if (hoverElRef.current === next) return;
    if (hoverElRef.current) delete hoverElRef.current.dataset.dropOver;
    hoverElRef.current = next;
    if (next) next.dataset.dropOver = "";
  };

  const showGhost = (name: string, width: number, x: number, y: number, offsetX: number, offsetY: number) => {
    let el = ghostElRef.current;
    if (!el) {
      el = document.createElement("div");
      el.className = "pointer-events-none fixed left-0 top-0 z-[200]";
      const card = document.createElement("div");
      card.className = "rounded-lg border border-primary/35 bg-[var(--app-elevated)] p-2.5 ring-1 ring-primary/25";
      const label = document.createElement("p");
      label.className = "text-sm font-medium leading-snug";
      card.appendChild(label);
      el.appendChild(card);
      document.body.appendChild(el);
      ghostElRef.current = el;
    }
    el.hidden = false;
    el.style.width = `${width}px`;
    const label = el.querySelector("p");
    if (label) label.textContent = name;
    el.style.transform = `translate3d(${x - offsetX}px, ${y - offsetY}px, 0)`;
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      hoverPoint.current = { x: e.clientX, y: e.clientY };
      const press = pressRef.current;
      if (press && !press.dragged && e.pointerId === press.pointerId) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 8) {
          press.dragged = true;
          cardWasDragged = true;
          press.el.classList.add("pointer-events-none", "opacity-40");
          showGhost(press.name, press.width, e.clientX, e.clientY, press.offsetX, press.offsetY);
          beginPointerDrag([press.id], "kanban", press.x, press.y);
        }
      }
      if (press?.dragged && e.pointerId === press.pointerId && ghostElRef.current) {
        ghostElRef.current.style.transform = `translate3d(${e.clientX - press.offsetX}px, ${e.clientY - press.offsetY}px, 0)`;
      }
      if (!press?.dragged) return;
      if (hoverRaf.current) return;
      hoverRaf.current = requestAnimationFrame(paintHover);
    };
    const onUp = (e: PointerEvent) => {
      const press = pressRef.current;
      if (!press || e.pointerId !== press.pointerId) return;
      if (!press.dragged) {
        pressRef.current = null;
        cardWasDragged = false;
        return;
      }
      requestAnimationFrame(() => {
        cardWasDragged = false;
        if (pressRef.current?.pointerId === press.pointerId) pressRef.current = null;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      ghostElRef.current?.remove();
      ghostElRef.current = null;
    };
  }, []);

  useEffect(() => {
    return onPointerDrop(({ ids, hit }) => {
      if (!ids.length || !hit) {
        clearDragUi();
        return;
      }
      if (hit.zone === "day") updateTasksRef.current(ids, { dueDate: hit.id });
      else if (hit.zone === "col") moveManyRef.current(ids, hit.id as KanbanColumnId);
      clearDragUi();
    });
  }, []);

  useEffect(() => subscribePointerDrag((ids) => {
    if (!ids.length) clearDragUi();
  }), []);

  const commitSectionOrder = (next: SectionId[], from?: Map<SectionId, number>) => {
    const tops = from ?? new Map<SectionId, number>();
    if (!from) {
      for (const id of sectionOrder) {
        const top = sectionEls.current[id]?.getBoundingClientRect().top;
        if (top != null) tops.set(id, top);
      }
    }
    flipFrom.current = tops;
    setDragSlot(null);
    setSectionOrder(next);
    saveSectionOrder(next);
  };

  const sectionBody = (id: SectionId) =>
    sectionEls.current[id]?.querySelector("[data-section-body]") as HTMLElement | null;

  const foldSections = () => {
    for (const timer of unfoldTimers.current) window.clearTimeout(timer);
    unfoldTimers.current = [];
    const gen = ++foldGen.current;
    for (const id of orderRef.current) {
      const body = sectionBody(id);
      if (!body) continue;
      body.style.overflow = "hidden";
      body.style.minHeight = "0";
      body.style.padding = "0";
      body.style.transition = "none";
      body.style.height = `${body.offsetHeight}px`;
      requestAnimationFrame(() => {
        if (foldGen.current !== gen) return;
        body.style.transition = `height 200ms ${EASE}`;
        body.style.height = "0px";
      });
    }
  };

  const unfoldSections = () => {
    foldGen.current += 1;
    for (const id of orderRef.current) {
      const body = sectionBody(id);
      if (!body) continue;
      const full = body.scrollHeight;
      body.style.overflow = "hidden";
      body.style.transition = `height 200ms ${EASE}`;
      body.style.height = `${full}px`;
      const finish = () => {
        body.style.height = "";
        body.style.minHeight = "";
        body.style.padding = "";
        body.style.overflow = "";
        body.style.transition = "";
        body.removeEventListener("transitionend", clear);
      };
      const clear = (ev: TransitionEvent) => {
        if (ev.propertyName !== "height") return;
        finish();
      };
      body.addEventListener("transitionend", clear);
      unfoldTimers.current.push(window.setTimeout(finish, 260));
    }
  };

  const shiftFor = (id: SectionId, slot: number) => {
    const drag = gripDrag.current;
    if (!drag || id === drag.id) return 0;
    const index = orderRef.current.indexOf(id);
    if (slot > drag.origin && index > drag.origin && index <= slot) return -drag.barH;
    if (slot < drag.origin && index < drag.origin && index >= slot) return drag.barH;
    return 0;
  };

  const placeNeighbors = (slot: number) => {
    const drag = gripDrag.current;
    if (!drag) return;
    for (const id of orderRef.current) {
      if (id === drag.id) continue;
      const el = sectionEls.current[id];
      if (!el) continue;
      el.style.transition = `transform 280ms ${EASE}`;
      el.style.transform = `translate3d(0, ${shiftFor(id, slot)}px, 0)`;
    }
  };

  const translateY = (el: HTMLElement) => {
    const match = /translate3d\(\s*[^,]+,\s*(-?[\d.]+)px/.exec(el.style.transform);
    return match ? Number(match[1]) : 0;
  };

  /** Dragged bar center vs the other bars' midpoints, including the gap they have opened. */
  const slotFromCenters = () => {
    const drag = gripDrag.current;
    if (!drag?.ready) return drag?.origin ?? 0;
    const self = sectionEls.current[drag.id];
    if (!self) return drag.slot;
    const center = self.offsetTop + drag.ty + self.offsetHeight / 2;
    let slot = 0;
    for (const id of orderRef.current) {
      if (id === drag.id) continue;
      const el = sectionEls.current[id];
      if (!el) continue;
      const mid = el.offsetTop + translateY(el) + el.offsetHeight / 2;
      if (mid < center) slot += 1;
    }
    return Math.max(0, Math.min(orderRef.current.length - 1, slot));
  };

  const moveSection = (id: SectionId, dir: -1 | 1) => {
    const index = sectionOrder.indexOf(id);
    const dest = index + dir;
    if (index < 0 || dest < 0 || dest >= sectionOrder.length) return;
    const next = sectionOrder.slice();
    const [item] = next.splice(index, 1);
    next.splice(dest, 0, item!);
    commitSectionOrder(next);
  };

  useLayoutEffect(() => {
    const from = flipFrom.current;
    if (!from) return;
    flipFrom.current = null;
    const els: HTMLElement[] = [];
    for (const id of sectionOrder) {
      const el = sectionEls.current[id];
      const prev = from.get(id);
      if (!el || prev == null) continue;
      const dy = prev - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      el.style.transition = "none";
      el.style.transform = `translate3d(0, ${dy}px, 0)`;
      els.push(el);
    }
    requestAnimationFrame(() => {
      for (const el of els) {
        el.style.transition = `transform 280ms ${EASE}`;
        el.style.transform = "translate3d(0, 0, 0)";
      }
      if (unfoldAfterFlip.current) {
        unfoldAfterFlip.current = false;
        unfoldSections();
      }
    });
  }, [sectionOrder]);

  const onGripDown = (id: SectionId, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = sectionEls.current[id];
    if (!el) return;
    const header = el.querySelector("[data-section-header]") as HTMLElement | null;
    const rect = el.getBoundingClientRect();
    const barH = Math.max(36, header?.offsetHeight ?? 44);
    const origin = orderRef.current.indexOf(id);
    for (const other of orderRef.current) {
      if (other === id) continue;
      const node = sectionEls.current[other];
      if (!node) continue;
      node.style.transition = `transform 280ms ${EASE}`;
      node.style.transform = "translate3d(0, 0, 0)";
    }
    el.style.zIndex = "5";
    el.style.cursor = "grabbing";
    el.style.boxShadow = "0 8px 20px color-mix(in srgb, var(--app-fg) 16%, transparent)";
    document.body.style.cursor = "grabbing";
    gripDrag.current = {
      id,
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      grabOffset: e.clientY - rect.top,
      barH,
      origin,
      slot: origin,
      ty: 0,
      raf: 0,
      ready: false,
      foldTimer: 0,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    foldSections();
    gripDrag.current.foldTimer = window.setTimeout(() => {
      const current = gripDrag.current;
      if (!current || current.pointerId !== e.pointerId) return;
      const folded = sectionEls.current[current.id];
      if (folded) current.barH = folded.offsetHeight || current.barH;
      current.ready = true;
    }, 220);
    const tick = () => {
      const drag = gripDrag.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const node = sectionEls.current[drag.id];
      if (node) {
        const layoutTop = node.getBoundingClientRect().top - drag.ty;
        const ty = drag.lastY - drag.grabOffset - layoutTop;
        drag.ty = ty;
        node.style.transition = "none";
        node.style.transform = `translate3d(0, ${ty}px, 0)`;
      }
      if (!drag.ready) {
        const folded = orderRef.current.every((sid) => {
          const body = sectionBody(sid);
          return !body || body.getBoundingClientRect().height < 2;
        });
        if (folded) {
          const foldedEl = sectionEls.current[drag.id];
          if (foldedEl) drag.barH = foldedEl.offsetHeight || drag.barH;
          drag.ready = true;
        }
      }
      const slot = drag.ready ? slotFromCenters() : drag.origin;
      if (slot !== drag.slot) {
        drag.slot = slot;
        placeNeighbors(slot);
        setDragSlot(slot);
      }
      drag.raf = requestAnimationFrame(tick);
    };
    gripDrag.current.raf = requestAnimationFrame(tick);
  };

  const onGripMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = gripDrag.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    e.preventDefault();
    drag.lastY = e.clientY;
  };

  const clearGripStyles = () => {
    document.body.style.cursor = "";
    for (const id of orderRef.current) {
      const el = sectionEls.current[id];
      if (!el) continue;
      el.style.transition = "none";
      el.style.transform = "";
      el.style.zIndex = "";
      el.style.cursor = "";
      el.style.boxShadow = "";
    }
  };

  const onGripUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const drag = gripDrag.current;
    if (drag?.raf) cancelAnimationFrame(drag.raf);
    if (drag?.foldTimer) window.clearTimeout(drag.foldTimer);
    if (!drag || e.pointerId !== drag.pointerId) {
      gripDrag.current = null;
      document.body.style.cursor = "";
      return;
    }
    const from = new Map<SectionId, number>();
    for (const id of orderRef.current) {
      const top = sectionEls.current[id]?.getBoundingClientRect().top;
      if (top != null) from.set(id, top);
    }
    const slot = drag.ready ? slotFromCenters() : drag.slot;
    const origin = drag.origin;
    gripDrag.current = null;
    clearGripStyles();
    if (slot === origin) {
      setDragSlot(null);
      unfoldSections();
      return;
    }
    const next = orderRef.current.slice();
    const [item] = next.splice(origin, 1);
    next.splice(slot, 0, item!);
    unfoldAfterFlip.current = true;
    commitSectionOrder(next, from);
  };

  useLayoutEffect(() => {
    const drag = gripDrag.current;
    if (!drag) return;
    const el = sectionEls.current[drag.id];
    if (!el) return;
    el.style.transition = "none";
    el.style.transform = `translate3d(0, ${drag.ty}px, 0)`;
    el.style.zIndex = "5";
    el.style.boxShadow = "0 8px 20px color-mix(in srgb, var(--app-fg) 16%, transparent)";
  });

  const sectionStyle = (id: SectionId): CSSProperties => {
    const shift = gripDrag.current && dragSlot != null && id !== gripDrag.current.id
      ? `translate3d(0, ${shiftFor(id, dragSlot)}px, 0)`
      : undefined;
    return {
      order: sectionOrder.indexOf(id),
      transform: shift,
      transition: shift != null ? `transform 280ms ${EASE}` : undefined,
    };
  };

  const focusTask = (id: string) => {
    const task = tasks.find((t) => t.id === id);
    if (task && isLockedTask(task, tasks)) setShowLocked(true);
    setOpenId(id);
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-planning-card="${CSS.escape(id)}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  if (!projectId) {
    return (
      <EmptyState
        title="No system selected"
        description="Choose a system from the sidebar."
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {projectId && (
        <CreateChecklistDialog
          projectId={projectId}
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={(id) => setFocusId(id)}
        />
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <section
          data-planning-section="calendar"
          ref={(node) => {
            sectionEls.current.calendar = node;
          }}
          className="relative border-b border-border"
          style={sectionStyle("calendar")}
        >
          <SectionHeader
            title="Calendar"
            index={sectionOrder.indexOf("calendar")}
            count={sectionOrder.length}
            onMove={(dir) => moveSection("calendar", dir)}
            onGripDown={(e) => onGripDown("calendar", e)}
            onGripMove={onGripMove}
            onGripUp={onGripUp}
          />
          <div data-section-body>
          <PlanningCalendar
            tasks={tasks}
            tasksByDate={tasksByDate}
            groups={groups}
            onFocus={focusTask}
          />
          </div>
        </section>

        <section
          data-planning-section="checklists"
          ref={(node) => {
            sectionEls.current.checklists = node;
          }}
          className="border-b border-border"
          style={sectionStyle("checklists")}
        >
          <SectionHeader
            title="Checklists"
            index={sectionOrder.indexOf("checklists")}
            count={sectionOrder.length}
            onMove={(dir) => moveSection("checklists", dir)}
            onGripDown={(e) => onGripDown("checklists", e)}
            onGripMove={onGripMove}
            onGripUp={onGripUp}
          >
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              New checklist
            </Button>
          </SectionHeader>
          <div data-section-body className="p-3 sm:p-4">
          <div className="mx-auto grid max-w-3xl gap-3">
            {allLists.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                No checklists yet. Create one to track a run of tasks.
              </p>
            ) : (
              <>
                <div className="max-w-sm">
                  <ChecklistPicker
                    lists={allLists}
                    projects={layerProjects.map((project) => ({
                      id: project.id,
                      name: project.name,
                      color: projectColor(project, layerFolders),
                    }))}
                    value={pickedListId}
                    onChange={setPickedListId}
                  />
                </div>
                {shownList ? (
                  <ChecklistAnchor focused={shownFocused}>
                    <ChecklistCard
                      list={shownList}
                      allTasks={tasks}
                      projectGroups={groups}
                      focused={shownFocused}
                      focusTaskId={selectedTaskId}
                      onOpenTask={(id) => selectTask(id)}
                      onToggle={(id, complete) =>
                        setTaskStatus(id, complete ? "completed" : "active")
                      }
                    />
                  </ChecklistAnchor>
                ) : (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    Pick a checklist from the menu.
                  </p>
                )}
              </>
            )}
          </div>
          </div>
        </section>

        <section
          data-planning-section="board"
          ref={(node) => {
            sectionEls.current.board = node;
          }}
          className="border-b border-border"
          style={sectionStyle("board")}
        >
          <SectionHeader
            title="Board"
            index={sectionOrder.indexOf("board")}
            count={sectionOrder.length}
            onMove={(dir) => moveSection("board", dir)}
            onGripDown={(e) => onGripDown("board", e)}
            onGripMove={onGripMove}
            onGripUp={onGripUp}
          >
            <Button
              size="sm"
              variant={showLocked ? "secondary" : "outline"}
              className="h-7 gap-1.5 text-xs"
              onClick={() => setShowLocked((v) => !v)}
            >
              {showLocked ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {showLocked ? "Hide locked" : "Show locked"}
              {lockedCount > 0 && (
                <span className="text-muted-foreground tabular">({lockedCount})</span>
              )}
            </Button>
            <p className="text-[11px] text-muted-foreground">
              Drag a card onto a day to set when it’s due.
            </p>
          </SectionHeader>
          <div data-section-body className="flex h-[32rem] gap-3 overflow-x-auto p-3 sm:p-4">
          {KANBAN_COLUMNS.map((col) => (
            <BoardColumn
              key={col.id}
              id={col.id}
              label={col.label}
              sections={byCol[col.id]}
              openId={openId}
              listsByTask={listsByTask}
              tagsByTask={tagsByTask}
              tasks={tasks}
              onPointerDown={onCardPointerDown}
              onToggleOpen={toggleCardOpen}
            />
          ))}
          </div>
        </section>
      </div>
    </div>
  );
}
