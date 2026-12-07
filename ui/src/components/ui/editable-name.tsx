import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Input, inputVariants, type InputProps } from "@/components/ui/input";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

/**
 * Heading-style name field: middle-ellipsis when idle, a normal text
 * input while focused. Look (font, size, color, layout) matches `Input`.
 * Saving is just the usual controlled `value` / `onChange`.
 */
export function EditableName({
  value,
  className,
  size,
  onBlur,
  onFocus,
  ...props
}: InputProps & { value: string }) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!editing) {
    return (
      <button
        type="button"
        className={cn(
          inputVariants({ size }),
          "cursor-text text-left",
          className,
        )}
        title={value}
        aria-label={value || "Name"}
        onClick={() => setEditing(true)}
        onFocus={() => setEditing(true)}
      >
        <MiddleTruncate className="w-full" title={value}>
          {value}
        </MiddleTruncate>
      </button>
    );
  }

  return (
    <Input
      {...props}
      ref={inputRef}
      value={value}
      size={size}
      className={className}
      onFocus={onFocus}
      onBlur={(e) => {
        onBlur?.(e);
        setEditing(false);
      }}
    />
  );
}
