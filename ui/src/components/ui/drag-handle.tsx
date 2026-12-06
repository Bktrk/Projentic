import type { HTMLAttributes } from "react";
import { GripVertical } from "lucide-react";
import { gripHandleClassName } from "@/lib/drag-drop";
import { cn } from "@/lib/utils";

/** Shared ⋮⋮ grip. Drag starts only from this handle. */
export function DragHandle({
  className,
  label = "Drag to reorder",
  ...props
}: HTMLAttributes<HTMLSpanElement> & { label?: string }) {
  return (
    <span
      className={cn(gripHandleClassName("h-8 w-6"), className)}
      title={label}
      aria-label={label}
      {...props}
    >
      <GripVertical className="h-4 w-4" />
    </span>
  );
}
