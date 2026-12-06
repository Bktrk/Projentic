import { cn } from "@/lib/utils";

/** One look for due / created / completed — same shell everywhere. */
const SHELL =
  "box-border flex h-8 w-full max-w-full min-w-0 items-center overflow-hidden rounded-md border border-border bg-secondary/40 px-2.5 font-mono text-xs text-muted-foreground";

const INPUT =
  "created-date-input h-8 w-full min-w-0 max-w-full border-0 bg-transparent p-0 font-mono text-xs leading-8 text-muted-foreground outline-none [color-scheme:inherit]";

export function DateField({
  value,
  onChange,
  readOnly,
  emptyLabel = "—",
  className,
}: {
  value: string | null | undefined;
  onChange?: (yyyyMmDd: string) => void;
  readOnly?: boolean;
  emptyLabel?: string;
  className?: string;
}) {
  if (readOnly) {
    return (
      <p className={cn(SHELL, "truncate", className)}>
        {value ? value : emptyLabel}
      </p>
    );
  }
  return (
    <div className={cn(SHELL, className)}>
      <input
        type="date"
        value={value ?? ""}
        onChange={(e) => onChange?.(e.target.value)}
        className={INPUT}
      />
    </div>
  );
}
