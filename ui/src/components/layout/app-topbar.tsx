import type { ReactNode } from "react";
import { Menu } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { MiddleTruncate } from "@/components/ui/middle-truncate";

/** Shared page header — hamburger + title + actions. */
export function AppTopbar({
  title,
  contextName,
  children,
}: {
  title: string;
  contextName?: string | null;
  children?: ReactNode;
}) {
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);

  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-border bg-elevated/90 px-3 py-[var(--header-pad-y)] shadow-[var(--app-shadow-panel)] sm:px-4">
      <Button
        variant="ghost"
        size="icon-sm"
        className="md:hidden"
        onClick={() => setSidebarOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-4 w-4" />
      </Button>

      <div className="min-w-0 flex-1">
        <h1 className="flex min-w-0 items-baseline text-[length:var(--text-view)] font-semibold tracking-tight">
          <span className="shrink-0">{title}</span>
          {contextName ? (
            <span className="ml-2 min-w-0 flex-1 text-sm font-normal text-muted-foreground">
              <MiddleTruncate>{`/ ${contextName}`}</MiddleTruncate>
            </span>
          ) : null}
        </h1>
      </div>
      {children}
    </header>
  );
}
