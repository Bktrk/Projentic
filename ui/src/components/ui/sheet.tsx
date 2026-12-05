import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Mobile bottom sheet (~50vh). Desktop callers should hide this and use a side panel. */
export function BottomSheet({
  onClose,
  children,
  label = "Panel",
  className,
}: {
  onClose: () => void;
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <div className="fixed inset-0 z-[45] md:hidden">
      <button
        type="button"
        className="absolute inset-0 bg-black/45"
        aria-label={`Close ${label}`}
        onClick={onClose}
      />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 flex h-[50dvh] max-h-[50dvh] w-full max-w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border border-border border-b-0 bg-elevated shadow-2xl",
          className,
        )}
        role="dialog"
        aria-label={label}
      >
        <div className="flex shrink-0 justify-center pb-1 pt-2">
          <div className="h-1 w-10 rounded-full bg-muted-foreground/35" />
        </div>
        <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-hidden">
          {children}
        </div>
      </div>
    </div>
  );
}
