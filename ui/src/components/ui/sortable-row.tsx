import type { ReactNode } from "react";
import { useEffect } from "react";
import { GripVertical } from "lucide-react";
import {
  cnDropRow,
  dropIndicatorClassName,
  dropModeFromEvent,
  gripHandleClassName,
  onPointerDrop,
  startGripDrag,
  subscribePointerDrag,
  usePointerDropHover,
  type DropMode,
  type DropTarget,
} from "@/lib/drag-drop";
import { cn } from "@/lib/utils";

/**
 * One row in a reorderable list.
 * Drag starts only from the ⋮⋮ handle. Drop feedback (line + ring + source fade)
 * is built-in so every list looks the same.
 */
export function SortableRow({
  id,
  dragId,
  dropTarget,
  onDragId,
  onDropTarget,
  onReorder,
  allowInto = false,
  children,
  className,
  contentClassName,
  disabled = false,
}: {
  id: string;
  dragId: string | null;
  dropTarget: DropTarget | null;
  onDragId: (id: string | null) => void;
  onDropTarget: (t: DropTarget | null) => void;
  /** Called with before/after (or into when allowInto) */
  onReorder: (dragId: string, targetId: string, mode: DropMode) => void;
  allowInto?: boolean;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  disabled?: boolean;
}) {
  const hover = usePointerDropHover();
  const pointerHit = hover?.zone === "row" && hover.id === id;
  const isSource = dragId === id;
  const isTarget = pointerHit || dropTarget?.id === id;
  const mode = pointerHit
    ? (hover?.mode ?? null)
    : isTarget
      ? dropTarget!.mode
      : null;

  const clear = () => {
    onDragId(null);
    onDropTarget(null);
  };

  useEffect(() => {
    return subscribePointerDrag((ids) => {
      if (ids[0] === id) onDragId(id);
      else if (dragId === id) onDragId(null);
    });
  }, [id, dragId, onDragId]);

  useEffect(() => {
    return onPointerDrop(({ ids, hit }) => {
      if (hit?.zone !== "row" || hit.id !== id) return;
      const src = ids[0];
      if (!src || src === id || disabled) return;
      onReorder(src, id, hit.mode ?? "after");
      clear();
    });
  });

  return (
    <li className={cn("list-none", className)}>
      {isTarget && mode === "before" && (
        <div className={cn(dropIndicatorClassName(), "mb-0.5")} />
      )}
      <div
        data-drop-id={id}
        data-drop-into={allowInto ? "1" : undefined}
        className={cnDropRow(isSource, !!isTarget, mode, contentClassName)}
        onDragOver={(e) => {
          if (disabled) return;
          const types = Array.from(e.dataTransfer.types);
          const isOurs =
            !!dragId ||
            types.includes("text/plain") ||
            types.includes("text/task-id");
          if (!isOurs) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          const m = dropModeFromEvent(
            e,
            e.currentTarget as HTMLElement,
            allowInto,
          );
          onDropTarget({ id, mode: m });
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const dropped =
            dragId ||
            e.dataTransfer.getData("text/task-id") ||
            e.dataTransfer.getData("text/plain");
          if (!dropped || disabled) {
            clear();
            return;
          }
          const m =
            dropTarget?.id === id
              ? dropTarget.mode
              : dropModeFromEvent(
                  e,
                  e.currentTarget as HTMLElement,
                  allowInto,
                );
          onReorder(dropped, id, m);
          clear();
        }}
      >
        {!disabled && (
          <span
            draggable
            onPointerDown={(e) => {
              if (disabled) return;
              startGripDrag(e, [id], "row");
              onDragId(id);
            }}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", id);
              e.dataTransfer.setData("text/task-id", id);
              onDragId(id);
            }}
            onDragEnd={clear}
            onClick={(e) => e.stopPropagation()}
            className={gripHandleClassName()}
            title="Drag to reorder"
            aria-label="Drag to reorder"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        )}
        {children}
      </div>
      {isTarget && mode === "after" && (
        <div className={cn(dropIndicatorClassName(), "mt-0.5")} />
      )}
      {isTarget && mode === "into" && (
        <div className="sr-only">Drop into</div>
      )}
    </li>
  );
}

/** Hint shown while a drag is active */
export function DragHint({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <p className="mt-1 px-1 text-[10px] text-muted-foreground">
      Drop on a row to place · top/bottom edge for order
    </p>
  );
}