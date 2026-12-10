import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ColorDot } from "@/components/ui/color-dot";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import {
  PROJECT_CHOICE_EASE,
  useProjectPaint,
} from "@/components/ui/project-choice";
import { cn } from "@/lib/utils";

/** Shared "(n)" after a System / Process name. Shrink-0 so it never clips. */
export const SECTION_COUNT_CLASS =
  "shrink-0 text-[10px] tabular text-muted-foreground/70";

export function SectionCount({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  return (
    <span className={cn(SECTION_COUNT_CLASS, className)}>({count})</span>
  );
}

const PROCESS_NAME =
  "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
const SYSTEM_NAME = "text-[11px] font-medium uppercase tracking-wide";

export function SectionHeader({
  name,
  count,
  color,
  systemColor,
  collapsed = false,
  canCollapse,
  onToggle,
  onSelect,
  onNameDoubleClick,
  nameFolds = true,
  foldLabel = "process",
  leading,
  children,
  className,
  nameClassName,
  style,
}: {
  name: string | ReactNode;
  count: number;
  color?: string;
  /** System painted-label look: ColorDot + name in the project color. */
  systemColor?: string;
  collapsed?: boolean;
  canCollapse?: boolean;
  onToggle?: () => void;
  onSelect?: () => void;
  onNameDoubleClick?: (e: MouseEvent) => void;
  /** Name click folds when there is no `onSelect`. Default true. */
  nameFolds?: boolean;
  /** Noun in Expand/Collapse aria-label. Empty string → "Expand" / "Collapse". */
  foldLabel?: string;
  leading?: ReactNode;
  children?: ReactNode;
  className?: string;
  nameClassName?: string;
  style?: CSSProperties;
}) {
  const painted = useProjectPaint(systemColor);
  const foldable = !!canCollapse && !!onToggle;
  const nameSelects = !!onSelect;
  const nameIsString = typeof name === "string";
  const swatch = systemColor ?? color;
  const aria =
    foldLabel === ""
      ? collapsed
        ? "Expand"
        : "Collapse"
      : collapsed
        ? `Expand ${foldLabel}`
        : `Collapse ${foldLabel}`;

  const onNameClick = (e: MouseEvent) => {
    e.stopPropagation();
    if (onSelect) onSelect();
    else if (nameFolds) onToggle?.();
  };

  const nameInner = nameIsString ? (
    <MiddleTruncate>{name}</MiddleTruncate>
  ) : (
    name
  );

  const nameClass = cn(
    "min-w-0",
    !nameIsString && "flex-1",
    systemColor ? SYSTEM_NAME : PROCESS_NAME,
    (foldable || nameSelects) && "hover:text-foreground",
    systemColor && PROJECT_CHOICE_EASE,
    nameClassName,
  );

  const paintedStyle = painted ? { color: painted } : undefined;
  const nameInteractive =
    nameIsString &&
    (nameSelects || !!onNameDoubleClick || (foldable && nameFolds));

  const nameNode = nameInteractive ? (
    <button
      type="button"
      className={cn("text-left", nameClass)}
      style={paintedStyle}
      onClick={onNameClick}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onNameDoubleClick?.(e);
      }}
    >
      {nameInner}
    </button>
  ) : nameIsString ? (
    <h3 className={nameClass} style={paintedStyle}>
      {nameInner}
    </h3>
  ) : (
    <div className={nameClass} style={paintedStyle}>
      {nameInner}
    </div>
  );

  return (
    <div
      className={cn("flex items-center gap-1.5 px-1", className)}
      style={style}
    >
      {foldable ? (
        <button
          type="button"
          className="flex h-6 w-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          aria-expanded={!collapsed}
          aria-label={aria}
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      ) : typeof canCollapse === "boolean" ? (
        <span className="inline-block w-5 shrink-0" />
      ) : null}
      {leading}
      {swatch ? <ColorDot color={swatch} /> : null}
      {nameNode}
      <SectionCount count={count} />
      <span className="flex-1" />
      {children ? (
        <div className="flex shrink-0 items-center gap-0.5">{children}</div>
      ) : null}
    </div>
  );
}
