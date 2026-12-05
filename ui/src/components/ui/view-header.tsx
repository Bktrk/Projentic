import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ViewHeader({
  title,
  subtitle,
  children,
  className,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-2 border-b border-border px-3 sm:px-4",
        "py-[var(--header-pad-y)]",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        {title ? (
          <div className="text-[length:var(--text-view)] font-semibold tracking-tight">
            {title}
          </div>
        ) : null}
        {subtitle ? (
          <div className="text-[11px] text-muted-foreground">{subtitle}</div>
        ) : null}
      </div>
      {children ? (
        <div className="ml-auto flex shrink-0 items-center gap-1.5">{children}</div>
      ) : null}
    </div>
  );
}
