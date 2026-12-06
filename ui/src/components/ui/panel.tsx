import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Bordered surface used for editor sections, cards, and side panels. */
export function Panel({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card shadow-[var(--app-shadow-panel)]",
        className,
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 border-b border-border px-2 py-1.5",
        className,
      )}
      {...props}
    />
  );
}

export function PanelBody({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-1", className)} {...props} />;
}

/** Lighter inset block (priority box, hints). */
export function Section({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "space-y-1.5 rounded-lg border border-border bg-card/50 p-2.5",
        className,
      )}
      {...props}
    />
  );
}
