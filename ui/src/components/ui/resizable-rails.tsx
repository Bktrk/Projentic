import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Group,
  Panel,
  Separator,
  type PanelSize,
} from "react-resizable-panels";
import { cn } from "@/lib/utils";

export type RailSpec = {
  id: string;
  baseRem: number;
  maxRem: number;
};

type ResizableRailsProps = {
  className?: string;
  left: {
    spec: RailSpec;
    widthRem: number;
    onWidthRem: (rem: number) => void;
    children: React.ReactNode;
    /** Hide the left rail + separator below md (mobile overlay owns it). */
    desktopOnly?: boolean;
  };
  main: React.ReactNode;
  /** Floats over main + the right rail (e.g. the app topbar). */
  overlay?: React.ReactNode;
  right?: {
    spec: RailSpec;
    widthRem: number;
    onWidthRem: (rem: number) => void;
    children: React.ReactNode;
    /** When false, right rail is omitted (main fills). */
    open: boolean;
  };
};

function remFromPixels(px: number): number {
  if (typeof window === "undefined") return px / 16;
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return px / (root || 16);
}

function clampRem(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(v * 100) / 100));
}

/** Keep the right rail mounted through its exit so width and slide can ease. */
function useRailPresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const [phase, setPhase] = useState<"open" | "closed">(open ? "open" : "closed");

  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (open) {
      setMounted(true);
      if (reduce) {
        setPhase("open");
        return;
      }
      setPhase("closed");
      let inner = 0;
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => setPhase("open"));
      });
      return () => {
        cancelAnimationFrame(outer);
        if (inner) cancelAnimationFrame(inner);
      };
    }
    if (reduce) {
      setPhase("closed");
      setMounted(false);
      return;
    }
    setPhase("closed");
    const t = window.setTimeout(() => setMounted(false), 260);
    return () => window.clearTimeout(t);
  }, [open]);

  return { mounted, phase };
}

/**
 * Shared docked-rail layout: left + main (+ optional right).
 * min = base, max = 2x base. Resize works in classic and sheet.
 */
export function ResizableRails({
  className,
  left,
  main,
  overlay,
  right,
}: ResizableRailsProps) {
  const leftSave = useRef(0);
  const rightSave = useRef(0);
  /** Ignore layout thrash on mount / fullscreen — only persist user drags. */
  const leftReady = useRef(false);
  const rightReady = useRef(false);
  const dragging = useRef(false);

  const leftDefault = useMemo(
    () => `${clampRem(left.widthRem, left.spec.baseRem, left.spec.maxRem)}rem`,
    [left.widthRem, left.spec.baseRem, left.spec.maxRem],
  );
  const rightDefault = useMemo(() => {
    if (!right) return undefined;
    return `${clampRem(right.widthRem, right.spec.baseRem, right.spec.maxRem)}rem`;
  }, [right?.widthRem, right?.spec.baseRem, right?.spec.maxRem]);

  useEffect(() => {
    leftReady.current = false;
    const id = window.setTimeout(() => {
      leftReady.current = true;
    }, 400);
    return () => window.clearTimeout(id);
  }, [left.spec.id]);

  useEffect(() => {
    if (!right?.open) {
      rightReady.current = false;
      return;
    }
    rightReady.current = false;
    const id = window.setTimeout(() => {
      rightReady.current = true;
    }, 400);
    return () => window.clearTimeout(id);
  }, [right?.open, right?.spec.id]);

  const onLeftResize = (size: PanelSize, _id?: string | number, prev?: PanelSize) => {
    if (!leftReady.current || !dragging.current || prev == null) return;
    const rem = clampRem(
      remFromPixels(size.inPixels),
      left.spec.baseRem,
      left.spec.maxRem,
    );
    if (Math.abs(rem - left.widthRem) < 0.05) return;
    if (leftSave.current) cancelAnimationFrame(leftSave.current);
    leftSave.current = requestAnimationFrame(() => {
      leftSave.current = 0;
      left.onWidthRem(rem);
    });
  };

  const onRightResize = (size: PanelSize, _id?: string | number, prev?: PanelSize) => {
    if (!right || !rightReady.current || !dragging.current || prev == null) return;
    const rem = clampRem(
      remFromPixels(size.inPixels),
      right.spec.baseRem,
      right.spec.maxRem,
    );
    if (Math.abs(rem - right.widthRem) < 0.05) return;
    if (rightSave.current) cancelAnimationFrame(rightSave.current);
    rightSave.current = requestAnimationFrame(() => {
      rightSave.current = 0;
      right.onWidthRem(rem);
    });
  };

  const rightPresence = useRailPresence(!!right?.open);

  const markDrag = {
    onPointerDown: () => {
      dragging.current = true;
    },
    onPointerUp: () => {
      dragging.current = false;
    },
    onPointerCancel: () => {
      dragging.current = false;
    },
  };

  return (
    <Group
      orientation="horizontal"
      className={cn("flex min-h-0 min-w-0 flex-1", className)}
    >
      <Panel
        id={left.spec.id}
        className={cn(
          "min-h-0",
          left.desktopOnly && "hidden md:block",
        )}
        defaultSize={leftDefault}
        minSize={`${left.spec.baseRem}rem`}
        maxSize={`${left.spec.maxRem}rem`}
        groupResizeBehavior="preserve-pixel-size"
        onResize={onLeftResize}
      >
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          {left.children}
        </div>
      </Panel>
      <Separator
        className={cn(
          "w-px shrink-0 bg-border outline-none data-[separator=hover]:bg-accent data-[separator=active]:bg-accent",
          left.desktopOnly && "hidden md:block",
        )}
        {...markDrag}
      />
      <Panel
        id="main"
        className="min-h-0 min-w-0"
        minSize="30%"
        groupResizeBehavior="preserve-relative-size"
      >
        {/*
          Always keep `main` under the same Panel so toggling the details rail
          never remounts Calendar (which wiped the day-window openDay state).
        */}
        <div className="relative isolate flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
          {overlay}
          <Group orientation="horizontal" className="relative z-0 flex h-full min-h-0 min-w-0">
          <Panel
            id="main-content"
            className="min-h-0 min-w-0"
            minSize="30%"
            groupResizeBehavior="preserve-relative-size"
          >
            <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
              {main}
            </div>
          </Panel>
          {rightPresence.mounted && right ? (
            <>
              <Separator
                className={cn(
                  "detail-rail-sep hidden w-px shrink-0 bg-border outline-none data-[separator=hover]:bg-accent data-[separator=active]:bg-accent md:block",
                  rightPresence.phase === "closed" && "detail-rail-sep-closed",
                )}
                {...markDrag}
              />
              <Panel
                id={right.spec.id}
                className={cn(
                  "detail-rail relative z-[70] hidden min-h-0 md:block",
                  rightPresence.phase === "open" ? "detail-rail-open" : "detail-rail-closed",
                )}
                defaultSize={rightDefault}
                minSize={`${right.spec.baseRem}rem`}
                maxSize={`${right.spec.maxRem}rem`}
                groupResizeBehavior="preserve-pixel-size"
                onResize={onRightResize}
              >
                <div className="detail-rail-body flex h-full min-h-0 w-full flex-col overflow-hidden">
                  {right.children}
                </div>
              </Panel>
            </>
          ) : null}
          </Group>
        </div>
      </Panel>
    </Group>
  );
}
