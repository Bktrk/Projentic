import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

/** Inspector rail (task details, index entry). Same chrome everywhere. */
export function DetailPanel({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <aside
      data-detail-panel
      className={cn(
        "box-border flex h-full min-h-0 w-full max-w-full min-w-0 flex-col overflow-hidden border-border bg-[var(--app-elevated)] shadow-[var(--app-shadow-panel)] md:w-[var(--side-panel-rail,22rem)] md:border-l",
        className,
      )}
    >
      {children}
    </aside>
  );
}

export function DetailPanelHeader({
  title,
  onClose,
  children,
}: {
  title: ReactNode;
  onClose?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-border px-3 py-[var(--header-pad-y)]">
      <h2 className="min-w-0 flex-1 text-[length:var(--text-panel)] font-semibold tracking-tight">
        {typeof title === "string" ? (
          <MiddleTruncate>{title}</MiddleTruncate>
        ) : (
          title
        )}
      </h2>
      {children}
      {onClose ? (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  );
}

export function DetailPanelBody({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "task-detail-scroll box-border min-h-0 min-w-0 max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 py-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
