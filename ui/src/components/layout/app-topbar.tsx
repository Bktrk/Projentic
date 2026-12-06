import type { ReactNode } from "react";
import { Menu } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";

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
    <header className="flex shrink-0 items-center gap-2 border-b border-border bg-elevated/80 px-3 py-[var(--header-pad-y)] shadow-[var(--app-shadow-panel)] backdrop-blur-sm sm:px-4">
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
        <h1 className="truncate text-[length:var(--text-view)] font-semibold tracking-tight">
          {title}
          {contextName ? (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              / {contextName}
            </span>
          ) : null}
        </h1>
      </div>
      {children}
    </header>
  );
}
