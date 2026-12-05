import type { LucideIcon } from "lucide-react";

/** Column title used in Edit outline / Edit timeline. */
export function ColumnHeader({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mb-2 shrink-0 space-y-0.5">
      <div className="flex items-center gap-1.5 text-sm font-semibold tracking-tight">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        {title}
      </div>
      {hint ? (
        <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
