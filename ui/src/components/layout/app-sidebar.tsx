import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AppNavItem<Id extends string = string> = {
  id: Id;
  label: string;
  icon: React.ElementType;
};

/** Shared nav-row look — also used by the sidebar tree. Do not restyle. */
export function sidebarNavRowClass(active: boolean) {
  return cn(
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm",
    active
      ? "bg-secondary font-medium text-foreground"
      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
  );
}

/** Shared left rail — same collapse / overlay / chrome for every app. */
export function AppSidebar<Id extends string>({
  items,
  activeId,
  onNavigate,
  extras,
  footer,
  renderItem,
  onIntent,
}: {
  items: AppNavItem<Id>[];
  activeId: Id;
  onNavigate: (id: Id) => void;
  extras?: ReactNode;
  footer: ReactNode;
  /** Hover or focus, before the click — used to warm a lazy view. */
  onIntent?: (id: Id) => void;
  renderItem?: (
    item: AppNavItem<Id>,
    ctx: { active: boolean; onNavigate: () => void },
  ) => ReactNode;
}) {
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);

  return (
    <>
      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[min(100%,17.5rem)] flex-col border-r border-border bg-[var(--app-elevated)] pt-[var(--grok-banner-h,0px)] shadow-[var(--app-shadow-panel)] transition-transform duration-250 md:static md:z-0 md:h-full md:w-full md:translate-x-0 md:border-r-0 md:pt-0 md:shadow-none",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3 md:pt-4">
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto md:hidden"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {extras}

        <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeId === item.id;
            const go = () => {
              onNavigate(item.id);
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setSidebarOpen(false);
              }
            };
            const intent = () => onIntent?.(item.id);
            const custom = renderItem?.(item, { active, onNavigate: go });
            if (custom) {
              return (
                <div key={item.id} onPointerEnter={intent} onFocus={intent}>
                  {custom}
                </div>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                onClick={go}
                onPointerEnter={intent}
                onFocus={intent}
                className={sidebarNavRowClass(active)}
              >
                <Icon className="h-4 w-4 shrink-0 opacity-80" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-border px-3 py-3">
          {footer}
        </div>
      </aside>
    </>
  );
}
