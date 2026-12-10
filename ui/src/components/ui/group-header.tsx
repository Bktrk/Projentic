import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ColorDot } from "@/components/ui/color-dot";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

export function GroupHeader({
  name,
  color,
  count,
  collapsed,
  canCollapse,
  onToggle,
  onSelect,
  children,
  className,
}: {
  name: string;
  color: string;
  count?: number;
  collapsed?: boolean;
  canCollapse?: boolean;
  onToggle?: () => void;
  /** Name click selects this process. Chevron still folds when `onToggle` is set. */
  onSelect?: () => void;
  children?: ReactNode;
  className?: string;
}) {
  const foldable = !!canCollapse && !!onToggle;
  const nameSelects = !!onSelect;

  return (
    <div className={cn("flex items-center gap-1.5 px-1", className)}>
      {foldable ? (
        <button
          type="button"
          className="flex h-6 w-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand process" : "Collapse process"}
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
      <ColorDot color={color} />
      {foldable || nameSelects ? (
        <button
          type="button"
          className="min-w-0 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation();
            if (onSelect) onSelect();
            else onToggle?.();
          }}
        >
          <MiddleTruncate>{name}</MiddleTruncate>
        </button>
      ) : (
        <h3 className="min-w-0 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <MiddleTruncate>{name}</MiddleTruncate>
        </h3>
      )}
      {typeof count === "number" && (
        <span className="shrink-0 text-[10px] tabular text-muted-foreground/70">
          ({count})
        </span>
      )}
      <span className="flex-1" />
      {children ? (
        <div className="flex shrink-0 items-center gap-0.5">{children}</div>
      ) : null}
    </div>
  );
}
