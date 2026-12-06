import { useEffect, useMemo, useRef } from "react";
import {
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  Coffee,
  Moon,
  ListChecks,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { useProjectTasks } from "@/lib/selectors";
import type { PomodoroPhase } from "@/lib/types";
import {
  buildMergedTaskChecklists,
  checklistTotalFocusSeconds,
  customChecklistGoalId,
  nextUncheckedStep,
  type TaskChecklist,
} from "@/lib/checklists";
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
import { cn } from "@/lib/utils";
import { playUiChime } from "@/lib/ui-chime";

function formatTime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function formatFocus(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) {
    return r > 0 ? `${h}h ${m}m ${r}s` : m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return r > 0 ? `${m}m ${r}s` : `${m}m`;
}

const PHASE_META: Record<
  PomodoroPhase,
  { label: string; blurb: string; icon: typeof Timer }
> = {
  work: {
    label: "Focus",
    blurb: "Deep work session",
    icon: Timer,
  },
  short_break: {
    label: "Short break",
    blurb: "Stretch, water, reset",
    icon: Coffee,
  },
  long_break: {
    label: "Long break",
    blurb: "Full recharge",
    icon: Moon,
  },
};

export function PomodoroView() {
  const projectId = useStore((s) => s.activeProjectId);
  const tasks = useProjectTasks(projectId);
  const customChecklists = useStore((s) => s.customChecklists);
  const settings = useStore((s) => s.settings.pomodoro);
  const pomo = useStore((s) => s.pomodoro);
  const updatePomodoroSettings = useStore((s) => s.updatePomodoroSettings);
  const pomodoroStart = useStore((s) => s.pomodoroStart);
  const pomodoroPause = useStore((s) => s.pomodoroPause);
  const pomodoroReset = useStore((s) => s.pomodoroReset);
  const pomodoroSkip = useStore((s) => s.pomodoroSkip);
  const pomodoroSetPhase = useStore((s) => s.pomodoroSetPhase);
  const pomodoroTick = useStore((s) => s.pomodoroTick);
  const pomodoroLinkChecklist = useStore((s) => s.pomodoroLinkChecklist);
  const selectTask = useStore((s) => s.selectTask);
  const setView = useStore((s) => s.setView);
  const activeView = useStore((s) => s.activeView);
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;

  useEffect(() => {
    if (!pomo.running) return;
    const id = window.setInterval(() => pomodoroTick(), 250);
    return () => window.clearInterval(id);
  }, [pomo.running, pomodoroTick]);

  // Phase beep only while Pomodoro is the open tab (pane stays mounted in background).
  // Tab enter/leave chime is in setView — do not depend on activeView here.
  const phaseChimeSkip = useRef(true);
  useEffect(() => {
    if (phaseChimeSkip.current) {
      phaseChimeSkip.current = false;
      return;
    }
    if (activeViewRef.current !== "pomodoro") return;
    playUiChime();
  }, [pomo.phase]);

  const checklists = useMemo(
    () =>
      projectId
        ? buildMergedTaskChecklists(tasks, customChecklists ?? [], projectId)
        : [],
    [tasks, customChecklists, projectId],
  );

  const checklistLabel = (c: TaskChecklist) => c.customName ?? c.task.name;

  const linkedChecklist: TaskChecklist | null = useMemo(() => {
    if (!pomo.linkedChecklistId) return null;
    return (
      checklists.find((c) => c.id === pomo.linkedChecklistId) ?? null
    );
  }, [checklists, pomo.linkedChecklistId]);

  const nextStep = useMemo(
    () => (linkedChecklist ? nextUncheckedStep(linkedChecklist) : null),
    [linkedChecklist],
  );

  const listFocusSec = useMemo(
    () =>
      linkedChecklist ? checklistTotalFocusSeconds(linkedChecklist) : 0,
    [linkedChecklist],
  );

  const totalSec = useMemo(() => {
    if (pomo.phase === "work") return settings.workMinutes * 60;
    if (pomo.phase === "short_break") return settings.shortBreakMinutes * 60;
    return settings.longBreakMinutes * 60;
  }, [pomo.phase, settings]);

  const progress = totalSec > 0 ? 1 - pomo.remainingSec / totalSec : 0;
  const meta = PHASE_META[pomo.phase];
  const Icon = meta.icon;

  const R = 108;
  const C = 2 * Math.PI * R;
  const dash = C * Math.min(1, Math.max(0, progress));

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Focus timer
            </p>
            <h2 className="text-xl font-semibold tracking-tight">Pomodoro</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Work · short break · long break. Link a checklist — time goes to
              the next unchecked step.
            </p>
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground">
            <span className="tabular text-foreground">
              {pomo.workSessionsCompleted}
            </span>
            <span>/</span>
            <span className="tabular">{settings.sessionsUntilLongBreak}</span>
            <span className="ml-1">to long break</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ["work", "Focus"],
              ["short_break", "Short break"],
              ["long_break", "Long break"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => pomodoroSetPhase(id)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                pomo.phase === id
                  ? "border-primary/50 bg-primary/15 text-foreground"
                  : "border-border text-muted-foreground hover:bg-secondary",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-col items-center gap-6 rounded-2xl border border-border bg-card/60 px-4 py-10 sm:px-8">
          <div className="relative flex h-[248px] w-[248px] items-center justify-center">
            <svg
              width={248}
              height={248}
              viewBox="0 0 248 248"
              className="-rotate-90"
              aria-hidden
            >
              <circle
                cx={124}
                cy={124}
                r={R}
                fill="none"
                stroke="var(--app-border)"
                strokeWidth={10}
              />
              <circle
                cx={124}
                cy={124}
                r={R}
                fill="none"
                stroke="var(--app-accent)"
                strokeWidth={10}
                strokeLinecap="round"
                strokeDasharray={`${dash} ${C}`}
                className="transition-[stroke-dasharray] duration-300 ease-linear"
                opacity={0.95}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <Icon className="h-3.5 w-3.5 text-[var(--app-accent)]" />
                {meta.label}
              </div>
              <p className="tabular text-5xl font-semibold tracking-tight sm:text-6xl">
                {formatTime(pomo.remainingSec)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{meta.blurb}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {!pomo.running ? (
              <Button size="lg" className="min-w-[7.5rem] gap-2" onClick={pomodoroStart}>
                <Play className="h-4 w-4" />
                Start
              </Button>
            ) : (
              <Button
                size="lg"
                variant="secondary"
                className="min-w-[7.5rem] gap-2"
                onClick={pomodoroPause}
              >
                <Pause className="h-4 w-4" />
                Pause
              </Button>
            )}
            <Button size="lg" variant="outline" className="gap-2" onClick={pomodoroReset}>
              <RotateCcw className="h-4 w-4" />
              Reset
            </Button>
            <Button size="lg" variant="ghost" className="gap-2" onClick={pomodoroSkip}>
              <SkipForward className="h-4 w-4" />
              Skip
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            {Array.from({ length: settings.sessionsUntilLongBreak }).map(
              (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-2 w-2 rounded-full transition-colors",
                    i < pomo.workSessionsCompleted
                      ? "bg-[var(--app-accent)]"
                      : "bg-secondary",
                  )}
                />
              ),
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold tracking-tight">
              Focus on checklist
            </h3>
            <p className="text-xs text-muted-foreground">
              Time from Focus sessions credits the{" "}
              <span className="font-medium text-foreground">
                next unchecked step
              </span>{" "}
              on that list.
            </p>
            <Select
              value={pomo.linkedChecklistId ?? "__none"}
              onValueChange={(v) => {
                const id = v === "__none" ? null : v;
                pomodoroLinkChecklist(id);
                if (id) {
                  if (id.startsWith("custom:")) {
                    const cl = (customChecklists ?? []).find(
                      (c) => c.id === id.slice(7),
                    );
                    const goalId = cl ? customChecklistGoalId(cl) : null;
                    if (goalId) selectTask(goalId);
                  } else {
                    selectTask(id);
                  }
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="No checklist linked" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">No checklist</SelectItem>
                {checklists.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {checklistLabel(c)}
                    {c.multi
                      ? ` · ${c.items.length + 1} steps`
                      : " · single"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {linkedChecklist && (
              <div className="space-y-2 rounded-lg border border-border bg-secondary/30 p-3">
                <div className="flex items-start gap-2">
                  <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">
                      {checklistLabel(linkedChecklist)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {nextStep ? (
                        <>
                          Next:{" "}
                          <span className="font-medium text-foreground">
                            {nextStep.name}
                          </span>
                        </>
                      ) : (
                        <span className="text-primary">All steps complete</span>
                      )}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  List total focus:{" "}
                  <span className="font-medium tabular text-foreground">
                    {formatFocus(listFocusSec)}
                  </span>
                  {nextStep && (
                    <>
                      {" · "}
                      this step:{" "}
                      <span className="font-medium tabular text-foreground">
                        {formatFocus(nextStep.focusSeconds ?? 0)}
                      </span>
                    </>
                  )}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      selectTask(linkedChecklist.task.id);
                      setView("checklists");
                    }}
                  >
                    Open checklist
                  </Button>
                  {nextStep && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => selectTask(nextStep.id)}
                    >
                      Open next step
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold tracking-tight">Durations</h3>
            <p className="text-xs text-muted-foreground">
              Minutes. Changes apply to the next reset / phase switch.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Work</Label>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={settings.workMinutes}
                  onChange={(e) =>
                    updatePomodoroSettings({
                      workMinutes: Number(e.target.value) || 1,
                    })
                  }
                  className="h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Short break</Label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={settings.shortBreakMinutes}
                  onChange={(e) =>
                    updatePomodoroSettings({
                      shortBreakMinutes: Number(e.target.value) || 1,
                    })
                  }
                  className="h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Long break</Label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={settings.longBreakMinutes}
                  onChange={(e) =>
                    updatePomodoroSettings({
                      longBreakMinutes: Number(e.target.value) || 1,
                    })
                  }
                  className="h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Sessions → long</Label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={settings.sessionsUntilLongBreak}
                  onChange={(e) =>
                    updatePomodoroSettings({
                      sessionsUntilLongBreak: Number(e.target.value) || 1,
                    })
                  }
                  className="h-9"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Focus totals per checklist */}
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold tracking-tight">
                Focus by checklist
              </h3>
              <p className="text-xs text-muted-foreground">
                Sum of focus time on every step in the list (deps + goal).
              </p>
            </div>
            <span className="text-[11px] tabular text-muted-foreground">
              Project total{" "}
              <span className="font-medium text-foreground">
                {formatFocus(
                  tasks.reduce((n, t) => n + (t.focusSeconds ?? 0), 0),
                )}
              </span>
            </span>
          </div>

          {(() => {
            const ranked = checklists
              .map((c) => ({
                c,
                sec: checklistTotalFocusSeconds(c),
              }))
              .filter((x) => x.sec > 0)
              .sort((a, b) => b.sec - a.sec);
            const max = ranked[0]?.sec ?? 1;
            if (ranked.length === 0) {
              return (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                  No focus logged yet. Link a checklist, run a Focus session, and
                  totals will show up here.
                </p>
              );
            }
            return (
              <ul className="space-y-2">
                {ranked.map(({ c, sec }) => {
                  const pct = Math.max(4, Math.round((sec / max) * 100));
                  const isLinked = c.id === pomo.linkedChecklistId;
                  const next = nextUncheckedStep(c);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          pomodoroLinkChecklist(c.id);
                          selectTask(c.task.id);
                        }}
                        className={cn(
                          "w-full rounded-lg border px-3 py-2 text-left transition-colors",
                          isLinked
                            ? "border-primary/40 bg-primary/10"
                            : "border-border hover:bg-secondary/50",
                        )}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-sm font-medium">
                            {checklistLabel(c)}
                            {isLinked && (
                              <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                                linked
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 tabular text-xs font-medium text-foreground">
                            {formatFocus(sec)}
                          </span>
                        </div>
                        {next && (
                          <p className="mb-1.5 truncate text-[10px] text-muted-foreground">
                            Next step: {next.name}
                          </p>
                        )}
                        <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-[var(--app-accent)] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
