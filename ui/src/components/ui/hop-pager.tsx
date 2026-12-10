import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  projectChoiceClass,
  projectChoiceStyle,
  useProjectPaint,
} from "@/components/ui/project-choice";
import { cn } from "@/lib/utils";
import { SectionCount } from "@/components/ui/section-header";

const HOP_PAGER_MS = 180;

export type HopPagerItem = {
  id: string;
  label: string;
  /** System color. Omit in Step mode. */
  color?: string | null;
  /** Steps in this System/Process. Omit in Step mode. */
  count?: number;
};

/** Top-center fade + slide from above. Keeps the pill mounted through exit. */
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
        "pointer-events-none relative z-40 flex shrink-0 justify-center px-3 pt-2",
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

function HopPagerName({
  color,
  label,
  count,
}: {
  color?: string | null;
  label: string;
  count?: number;
}) {
  return (
    <>
      {color ? <ColorDot color={color} className="h-2 w-2" /> : null}
      <MiddleTruncate
        className="min-w-0 text-center text-[12px] font-medium text-foreground"
        title={label}
      >
        {label}
      </MiddleTruncate>
      {typeof count === "number" ? <SectionCount count={count} /> : null}
    </>
  );
}

/** Crossfade the pill label when the selected kind or item changes. */
function HopPagerLabelSwap({
  swapKey,
  color,
  label,
  count,
}: {
  swapKey: string;
  color?: string | null;
  label: string;
  count?: number;
}) {
  const [live, setLive] = useState({ swapKey, color, label, count });
  const [leaving, setLeaving] = useState<{
    swapKey: string;
    color?: string | null;
    label: string;
    count?: number;
  } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;

  useLayoutEffect(() => {
    const prev = liveRef.current;
    if (
      swapKey === prev.swapKey &&
      label === prev.label &&
      (color ?? null) === (prev.color ?? null) &&
      count === prev.count
    ) {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLive({ swapKey, color, label, count });
      setLeaving(null);
      return;
    }
    setLeaving(prev);
    setLive({ swapKey, color, label, count });
    const t = window.setTimeout(() => setLeaving(null), HOP_PAGER_MS);
    return () => window.clearTimeout(t);
  }, [swapKey, color, label, count]);

  const fade = (name: "in" | "out") =>
    ({
      animation: `hop-label-${name} ${HOP_PAGER_MS}ms cubic-bezier(0.33, 1, 0.68, 1) both`,
    }) as const;

  return (
    <div className="relative flex min-w-0 flex-1 items-center justify-center gap-1.5">
      {leaving ? (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5"
          style={fade("out")}
          aria-hidden
        >
          <HopPagerName
            color={leaving.color}
            label={leaving.label}
            count={leaving.count}
          />
        </div>
      ) : null}
      <div
        className="flex min-w-0 flex-1 items-center justify-center gap-1.5"
        style={leaving ? fade("in") : undefined}
      >
        <HopPagerName color={live.color} label={live.label} count={live.count} />
      </div>
    </div>
  );
}

function focusMenuItem(root: HTMLElement, dir: 1 | -1) {
  const items = [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  if (!items.length) return;
  const i = items.findIndex((el) => el === document.activeElement);
  const next =
    i < 0
      ? dir === 1
        ? 0
        : items.length - 1
      : (i + dir + items.length) % items.length;
  items[next]?.focus();
}

function HopPagerMenuItem({
  label,
  color,
  count,
  current,
  onSelect,
}: {
  label: string;
  color?: string | null;
  count?: number;
  current: boolean;
  onSelect: () => void;
}) {
  const painted = useProjectPaint(color ?? undefined);
  const tinted = !!color;
  return (
    <button
      type="button"
      role="menuitem"
      data-active={current ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none",
        tinted
          ? cn(
              projectChoiceClass,
              "bg-[color-mix(in_oklab,var(--project)_8%,transparent)]",
              "focus-visible:bg-[color-mix(in_oklab,var(--project)_20%,transparent)]",
            )
          : "hover:bg-secondary focus-visible:bg-secondary",
        !tinted && current && "bg-secondary/70",
      )}
      style={tinted ? projectChoiceStyle(painted) : undefined}
      onClick={onSelect}
    >
      {color ? <ColorDot color={color} className="h-2.5 w-2.5" /> : null}
      <MiddleTruncate className="min-w-0">{label}</MiddleTruncate>
      {typeof count === "number" ? <SectionCount count={count} /> : null}
    </button>
  );
}

export function HopPager({
  label,
  onPrev,
  onNext,
  items,
  currentId,
  onPick,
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
  /** Full list opened by the name in the middle. */
  items?: HopPagerItem[];
  currentId?: string | null;
  onPick?: (id: string) => void;
  ariaLabel: string;
  /** System color for the leading dot. Omit in Step mode. */
  color?: string | null;
  prevAriaLabel?: string;
  nextAriaLabel?: string;
  /** Graph / Outline: eased fade+slide at top-center. */
  presence?: "top";
  open?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const list = items ?? [];
  const canPick = list.length > 0 && !!onPick;

  const labelClass =
    "flex min-w-0 flex-1 items-center justify-center gap-1.5 px-1.5";
  const currentCount = list.find((item) => item.id === currentId)?.count;
  const name = (
    <HopPagerLabelSwap
      swapKey={`${currentId ?? ""}:${label}:${color ?? ""}`}
      color={color}
      label={label}
      count={currentCount}
    />
  );

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const root = e.currentTarget;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusMenuItem(root, 1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      focusMenuItem(root, -1);
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      root.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      const all = root.querySelectorAll<HTMLElement>('[role="menuitem"]');
      all[all.length - 1]?.focus();
    }
  };

  const pick = (id: string) => {
    onPick?.(id);
    setMenuOpen(false);
  };

  const nameControl = canPick ? (
    <Popover open={menuOpen} onOpenChange={setMenuOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(labelClass, "min-h-6 rounded-full hover:bg-secondary/60")}
          aria-haspopup="menu"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {name}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        side="bottom"
        sideOffset={6}
        role="menu"
        onKeyDown={onMenuKeyDown}
        onPointerDown={(e) => e.stopPropagation()}
        onOpenAutoFocus={(e) => {
          const current = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
            '[data-active="true"]',
          );
          if (!current) return;
          e.preventDefault();
          current.focus();
        }}
        className="w-[var(--radix-popover-trigger-width)] min-w-[12rem] max-h-72 overflow-y-auto rounded-xl p-1 shadow-xl"
      >
        {list.map((item) => (
          <HopPagerMenuItem
            key={item.id}
            label={item.label}
            color={item.color}
            count={item.count}
            current={item.id === currentId}
            onSelect={() => pick(item.id)}
          />
        ))}
      </PopoverContent>
    </Popover>
  ) : (
    <div className={labelClass}>{name}</div>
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
      {nameControl}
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

  if (presence === "top") {
    return <HopPagerPresence open={open}>{pill}</HopPagerPresence>;
  }
  return pill;
}
