import type { ReactNode } from "react";
import { PanelRightClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Right-hand list panel (calendar tasks, story index). Same chrome everywhere. */
export function SidePanel({
  title,
  hint,
  onCollapse,
  collapseLabel = "Collapse panel",
  actions,
  footer,
  children,
  className,
  embedded,
}: {
  title: string;
  hint?: ReactNode;
  onCollapse?: () => void;
  collapseLabel?: string;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Fill a parent column (dialog / split pane) instead of the docked rail. */
  embedded?: boolean;
}) {
  return (
    <aside
      className={cn(
        embedded
          ? "flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-elevated shadow-[var(--app-shadow-panel)]"
          : "flex max-h-[42vh] min-h-0 w-full shrink-0 flex-col border-t border-border bg-elevated shadow-[var(--app-shadow-panel)] md:max-h-none md:h-full md:w-[var(--side-panel-rail,22rem)] md:border-l md:border-t-0",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-[var(--header-pad-y)]">
        <div className="min-w-0">
          <p className="text-[length:var(--text-panel)] font-semibold tracking-tight">
            {title}
          </p>
          {hint ? (
            <p className="text-[11px] text-muted-foreground">{hint}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {actions}
          {onCollapse ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={collapseLabel}
              title="Collapse"
              onClick={onCollapse}
            >
              <PanelRightClose className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2 py-2">
        {children}
      </div>
      {footer}
    </aside>
  );
}
