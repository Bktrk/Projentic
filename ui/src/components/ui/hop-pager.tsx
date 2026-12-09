import { useLayoutEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { cn } from "@/lib/utils";

const HOP_PAGER_MS = 180;

/** Bottom-center fade + slide. Keeps the pill mounted through exit. */
function HopPagerPresence({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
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
    const t = window.setTimeout(() => setPresent(false), HOP_PAGER_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!present) return null;

  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-x-0 bottom-4 z-40 flex justify-center",
        phase === "out" && "[&_*]:pointer-events-none",
      )}
      style={{
        animation: `${phase === "in" ? "graph-pager-in" : "graph-pager-out"} ${HOP_PAGER_MS}ms cubic-bezier(0.33, 1, 0.68, 1) both`,
      }}
    >
      {children}
    </div>
  );
}

export function HopPager({
  label,
  onPrev,
  onNext,
  onLabelClick,
  ariaLabel,
  color,
  prevAriaLabel = "Previous",
  nextAriaLabel = "Next",
  presence,
  open = true,
}: {
  label: string;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  onLabelClick?: (() => void) | null;
  ariaLabel: string;
  /** System color for the leading dot. Omit in Step mode. */
  color?: string | null;
  prevAriaLabel?: string;
  nextAriaLabel?: string;
  /** Graph: eased fade+slide at bottom-center. Outline omits this. */
  presence?: "bottom";
  open?: boolean;
}) {
  const labelClass =
    "flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1.5";
  const name = (
    <>
      {color ? <ColorDot color={color} className="h-2 w-2" /> : null}
      <MiddleTruncate
        className="min-w-0 flex-1 text-center text-[12px] font-medium text-foreground"
        title={label}
      >
        {label}
      </MiddleTruncate>
    </>
  );

  const pill = (
    <div
      className="pointer-events-auto flex w-[min(40rem,calc(100%-2rem))] items-center gap-0.5 rounded-full border border-border bg-card/95 px-1 py-0.5 shadow-sm"
      role="navigation"
      aria-label={ariaLabel}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <IconButton
        size="icon-xs"
        type="button"
        aria-label={prevAriaLabel}
        disabled={!onPrev}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onPrev?.()}
      >
        <ChevronLeft />
      </IconButton>
      {onLabelClick ? (
        <button
          type="button"
          className={cn(labelClass, "min-h-6 rounded-full hover:bg-secondary/60")}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onLabelClick}
        >
          {name}
        </button>
      ) : (
        <div className={labelClass}>{name}</div>
      )}
      <IconButton
        size="icon-xs"
        type="button"
        aria-label={nextAriaLabel}
        disabled={!onNext}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onNext?.()}
      >
        <ChevronRight />
      </IconButton>
    </div>
  );

  if (presence === "bottom") {
    return <HopPagerPresence open={open}>{pill}</HopPagerPresence>;
  }
  return pill;
}
