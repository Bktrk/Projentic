import { Button } from "@/components/ui/button";

export function Segmented<T extends string>({
  label,
  ariaLabel,
  layout = "row",
  value,
  options,
  onChange,
}: {
  label?: string;
  /** Group name for screen readers when there is no visible label. */
  ariaLabel?: string;
  layout?: "row" | "stacked";
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const group = (
    <div
      role="radiogroup"
      aria-label={label ?? ariaLabel ?? "Project mode"}
      className="inline-flex shrink-0 gap-0.5 rounded-md border border-border p-0.5"
    >
      {options.map((o) => (
        <Button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          size="xs"
          variant={o.value === value ? "secondary" : "ghost"}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
  if (!label) return group;
  return (
    <div
      className={layout === "stacked" ? "flex flex-col items-start gap-1" : "flex items-center justify-between gap-2"}
    >
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {group}
    </div>
  );
}

export const PROJECT_MODE_OPTIONS = [
  { value: "review", label: "Review" },
  { value: "build", label: "Build" },
] as const;
