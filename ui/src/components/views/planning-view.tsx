import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { CalendarView } from "@/components/views/calendar-view";
import { ChecklistsView } from "@/components/views/checklists-view";
import { KanbanView } from "@/components/views/kanban-view";
import {
  PLANNING_PANELS,
  StripController,
  planningCanScrollHorizontally,
  planningPanelIndex,
  planningPanBlocked,
  stripLayout,
  stripWheelDelta,
  type PlanningPanelId,
  type StripLayout,
} from "@/lib/planning-strip";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

function PanelHeading({
  label,
  active,
  onCenter,
}: {
  label: string;
  active: boolean;
  onCenter: () => void;
}) {
  return (
    <div className="flex shrink-0 cursor-grab items-end px-4 pb-2 pt-3">
      <h2 className="m-0 text-[1.65rem] font-medium leading-none tracking-tight">
        <button
          type="button"
          data-no-pan
          aria-current={active ? "true" : undefined}
          onMouseDown={(event) => {
            if (event.button === 0) event.preventDefault();
          }}
          onClick={onCenter}
          className={cn(
            "cursor-pointer rounded-sm bg-transparent p-0 text-left font-[inherit] text-[length:inherit] font-medium leading-[inherit] tracking-[inherit] transition-colors duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
            active
              ? "text-[var(--studio-accent-text)]"
              : "text-foreground hover:text-[var(--studio-accent-text)]",
          )}
        >
          {label}
        </button>
      </h2>
    </div>
  );
}

export function PlanningView() {
  const clipRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<StripController | null>(null);
  const [focus, setFocus] = useState(() =>
    typeof window === "undefined" ? 0 : planningPanelIndex(window.location.search),
  );
  const [layout, setLayout] = useState<StripLayout | null>(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const checklistFilterTaskId = useStore((s) => s.checklistFilterTaskId);

  useLayoutEffect(() => {
    const clip = clipRef.current;
    const track = trackRef.current;
    if (!clip || !track) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const engine = new StripController(
      {
        apply: (x) => {
          const safe = x > 0 ? x : 0;
          track.style.transform = `translate3d(${-safe}px,0,0)`;
        },
        onFocus: (index) => {
          if (focusRef.current === index) return;
          focusRef.current = index;
          setFocus(index);
        },
      },
      reduced,
    );
    engineRef.current = engine;

    const syncWidth = () => {
      const width = clip.clientWidth;
      if (width < 8) return;
      engine.setViewWidth(width);
      const next = stripLayout(width);
      setLayout((prev) =>
        prev &&
        prev.viewWidth === next.viewWidth &&
        prev.panelWidth === next.panelWidth &&
        prev.lead === next.lead
          ? prev
          : next,
      );
    };

    syncWidth();
    if (clip.clientWidth < 8) requestAnimationFrame(syncWidth);
    const initial = planningPanelIndex(window.location.search);
    engine.jump(initial);
    if (focusRef.current !== initial) {
      focusRef.current = initial;
      setFocus(initial);
    }

    const observer = new ResizeObserver(() => syncWidth());
    observer.observe(clip);

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      const delta = stripWheelDelta(event);
      if (delta == null) return;
      if (event.target instanceof Node && planningCanScrollHorizontally(event.target, clip, delta)) {
        return;
      }
      event.preventDefault();
      engine.wheel(delta);
    };
    clip.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      observer.disconnect();
      clip.removeEventListener("wheel", onWheel);
      engine.destroy();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!checklistFilterTaskId) return;
    engineRef.current?.seek(1);
  }, [checklistFilterTaskId]);

  const center = (index: number) => {
    engineRef.current?.seek(index);
  };

  const dragRef = useRef<{
    id: number;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    document.body.style.cursor = "";
    const clip = event.currentTarget;
    if (clip.hasPointerCapture(event.pointerId)) clip.releasePointerCapture(event.pointerId);
    if (!drag || drag.id !== event.pointerId || !drag.active) return;
    engineRef.current?.pointerUp();
    // A drag often emits no click. Drop the swallower before the next press
    // so Day / Week / a card is not stuck.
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
  };

  const focusId: PlanningPanelId = PLANNING_PANELS[focus]?.id ?? "board";

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
      data-planning-focus={focusId}
    >
      <div className="flex shrink-0 items-center px-4 pb-2 pt-1" data-no-pan>
        <div role="group" aria-label="Planning" className="flex items-center gap-1.5">
          {PLANNING_PANELS.map((panel, index) => {
            const on = focus === index;
            return (
              <button
                key={panel.id}
                type="button"
                aria-label={panel.label}
                aria-current={on ? "true" : undefined}
                onClick={() => center(index)}
                className={cn(
                  "h-2 w-7 rounded-[2px] border transition-colors duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]",
                  on
                    ? "border-[var(--studio-accent)] bg-[var(--studio-accent)]"
                    : "border-border bg-transparent hover:border-[var(--studio-accent-text)]",
                )}
              />
            );
          })}
        </div>
      </div>

      <div
        ref={clipRef}
        className="relative min-h-0 min-w-0 flex-1 touch-pan-y overflow-x-clip overflow-y-hidden overscroll-x-none"
        data-planning-strip
        onScroll={(event) => {
          const el = event.currentTarget;
          if (el.scrollLeft !== 0) el.scrollLeft = 0;
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          if (planningPanBlocked(event.target, event.currentTarget)) return;
          dragRef.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            active: false,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.id !== event.pointerId) return;
          const dx = event.clientX - drag.x;
          const dy = event.clientY - drag.y;
          if (!drag.active) {
            if (Math.hypot(dx, dy) < 6) return;
            if (Math.abs(dy) > Math.abs(dx)) {
              dragRef.current = null;
              return;
            }
            drag.active = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            document.body.style.cursor = "grabbing";
            engineRef.current?.pointerDown(event.clientX);
            return;
          }
          event.preventDefault();
          engineRef.current?.pointerMove(event.clientX);
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          ref={trackRef}
          className="flex h-full w-max items-stretch"
          style={
            layout
              ? { paddingLeft: layout.lead, paddingRight: layout.lead, gap: layout.gap }
              : undefined
          }
        >
          {PLANNING_PANELS.map((panel, index) => {
            const focused = focus === index;
            return (
              <section
                key={panel.id}
                data-planning-panel={panel.id}
                className={cn(
                  "relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden rounded-[var(--studio-radius,6px)] border border-border bg-background transition-opacity duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]",
                  !focused && "opacity-[0.72]",
                )}
                style={
                  layout
                    ? { width: layout.panelWidth, flexBasis: layout.panelWidth }
                    : undefined
                }
              >
                <PanelHeading
                  label={panel.label}
                  active={focused}
                  onCenter={() => center(index)}
                />
                <div className="flex min-h-0 min-w-0 flex-1 cursor-auto flex-col overflow-hidden">
                  {layout && panel.id === "board" ? <KanbanView /> : null}
                  {layout && panel.id === "checklists" ? (
                    <ChecklistsView embedded createOnEscape={focused} />
                  ) : null}
                  {layout && panel.id === "calendar" ? <CalendarView /> : null}
                </div>
                {!focused && (
                  <button
                    type="button"
                    aria-label={`Show ${panel.label}`}
                    className="absolute inset-0 z-20 cursor-pointer bg-background/20"
                    onClick={() => center(index)}
                  />
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
