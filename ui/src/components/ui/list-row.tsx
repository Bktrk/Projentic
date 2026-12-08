import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { cnDropRow, type DropMode } from "@/lib/drag-drop";

export function ListRow({
  selected,
  locked,
  completed,
  dragging,
  dropTarget,
  dropMode,
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  selected?: boolean;
  locked?: boolean;
  completed?: boolean;
  dragging?: boolean;
  dropTarget?: boolean;
  dropMode?: DropMode | null;
  children: ReactNode;
}) {
  return (
    <div
      className={cnDropRow(
        !!dragging,
        !!dropTarget,
        dropMode ?? null,
        "min-w-0 cursor-pointer select-none border border-transparent",
        selected && "border-primary/40 bg-primary/10",
        locked && "opacity-70",
        completed && "text-muted-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function ListRowTitle({
  completed,
  locked,
  className,
  children,
}: {
  completed?: boolean;
  locked?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "task-title block min-w-0 flex-1 text-sm leading-snug",
        completed && "line-through decoration-muted-foreground/80",
        locked && !completed && "text-muted-foreground opacity-55",
        className,
      )}
    >
      {typeof children === "string" ? (
        <MiddleTruncate className="w-full">{children}</MiddleTruncate>
      ) : (
        children
      )}
    </span>
  );
}
