import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

const FLOAT_MS = "240ms cubic-bezier(0.22, 0.61, 0.36, 1) both";

/** Keeps a floating panel mounted through its exit so open and close both ease. */
export function FloatPresence({ open, children }: { open: boolean; children: ReactNode }) {
  const [present, setPresent] = useState(open);
  const [phase, setPhase] = useState<"in" | "out">(open ? "in" : "out");

  useLayoutEffect(() => {
    if (open) {
      setPresent(true);
      setPhase("in");
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("out");
      setPresent(false);
      return;
    }
    setPhase("out");
    const t = window.setTimeout(() => setPresent(false), 240);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!present) return null;

  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 z-30",
        phase === "out" && "[&_*]:pointer-events-none",
      )}
      style={{
        animation: `${phase === "in" ? "float-panel-in" : "float-panel-out"} ${FLOAT_MS}`,
      }}
    >
      {children}
    </div>
  );
}

export type GraphPanelPos = { left: number; top: number };

type Props = {
  title: string;
  /** Optional controls in the drag header (e.g. Default / Kick). */
  headerRight?: ReactNode;
  initialPos?: GraphPanelPos;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
};

/**
 * Draggable glass floating panel — same shell/clamp rules as Groups legend.
 * Positioned with left/top inside the graph canvas (offsetParent).
 */
export function GraphFloatingPanel({
  title,
  headerRight,
  initialPos = { left: 12, top: 56 },
  className,
  bodyClassName,
  children,
}: Props) {
  const [pos, setPos] = useState<GraphPanelPos>(initialPos);
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    ox: number;
    oy: number;
    left: number;
    top: number;
  } | null>(null);

  const clampPos = useCallback((left: number, top: number) => {
    const el = rootRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    const pad = 4;
    const padTop = 56;
    if (!el || !parent) {
      return { left: Math.max(pad, left), top: Math.max(padTop, top) };
    }
    const maxLeft = Math.max(pad, parent.clientWidth - el.offsetWidth - pad);
    const maxTop = Math.max(padTop, parent.clientHeight - el.offsetHeight - pad);
    return {
      left: clamp(left, pad, maxLeft),
      top: clamp(top, padTop, maxTop),
    };
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      drag.current = {
        ox: e.clientX,
        oy: e.clientY,
        left: pos.left,
        top: pos.top,
      };
    },
    [pos.left, pos.top],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const d = drag.current;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      setPos(clampPos(d.left + (e.clientX - d.ox), d.top + (e.clientY - d.oy)));
    },
    [clampPos],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent) => {
      if (drag.current) {
        setPos((p) => clampPos(p.left, p.top));
      }
      drag.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
    },
    [clampPos],
  );

  return (
    <div
      ref={rootRef}
      className={cn(
        "absolute z-30 flex w-44 flex-col overflow-hidden rounded-lg border border-border bg-[color-mix(in_oklab,var(--app-card,#151820)_var(--app-glass,40%),transparent)] text-foreground shadow-lg ring-1 ring-border/60 touch-auto sm:w-48",
        className,
      )}
      style={{ left: pos.left, top: pos.top }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onPointerCancel={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="flex cursor-grab items-center gap-1 border-b border-[color-mix(in_oklab,var(--app-border,#2a2e38)_var(--app-glass-border,28%),transparent)] px-1.5 py-1 active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <MiddleTruncate className="min-w-0 flex-1 text-[11px] font-medium text-foreground/90">
          {title}
        </MiddleTruncate>
        {headerRight ? (
          <div
            className="flex shrink-0 items-center gap-0.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {headerRight}
          </div>
        ) : null}
      </div>
      <div className={cn("p-2", bodyClassName)}>{children}</div>
    </div>
  );
}
