import type { ReactNode } from "react";
import { Menu } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { cn } from "@/lib/utils";

/** Shared page header — hamburger + title + actions. */
export function AppTopbar({
  title,
  contextName,
  children,
  overlay = false,
  actionsOffsetPx = 0,
}: {
  title?: ReactNode;
  contextName?: string | null;
  children?: ReactNode;
  /** Float over the view with no bar chrome and no reserved height. */
  overlay?: boolean;
  /** Shift the trailing buttons left by this many pixels (e.g. an open right rail). */
  actionsOffsetPx?: number;
}) {
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);

  return (
    <header
      className={cn(
        "flex items-center gap-2 px-3 py-[var(--header-pad-y)] sm:px-4",
        overlay
          ? "pointer-events-none absolute inset-x-0 top-0 z-40"
          : "shrink-0 border-b border-border bg-elevated/90 shadow-[var(--app-shadow-panel)]",
      )}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("md:hidden", overlay && "pointer-events-auto")}
        onClick={() => setSidebarOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-4 w-4" />
      </Button>

      <div className="min-w-0 flex-1">
        {title ? (
          <h1
            className={cn(
              "flex w-full min-w-0 items-baseline text-[length:var(--text-view)] font-semibold tracking-tight",
              overlay && "pointer-events-auto",
            )}
          >
            {overlay ? (
              typeof title === "string" ? (
                <MiddleTruncate>{title}</MiddleTruncate>
              ) : (
                <span className="flex min-w-0 items-center gap-2 overflow-hidden">{title}</span>
              )
            ) : (
              <>
                <span className="shrink-0">{title}</span>
                {contextName ? (
                  <span className="ml-2 min-w-0 flex-1 text-sm font-normal text-muted-foreground">
                    <MiddleTruncate>{`/ ${contextName}`}</MiddleTruncate>
                  </span>
                ) : null}
              </>
            )}
          </h1>
        ) : null}
      </div>
      {children ? (
        <div
          className={cn(
            "flex items-center gap-2",
            overlay && "pointer-events-auto transition-[margin-right] duration-[280ms] ease-out",
          )}
          style={overlay ? { marginRight: actionsOffsetPx } : undefined}
        >
          {children}
        </div>
      ) : null}
    </header>
  );
}
