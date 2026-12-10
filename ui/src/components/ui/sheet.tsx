import { useLayoutEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const SHEET_MS = "260ms cubic-bezier(0.22, 0.61, 0.36, 1) both";

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Mobile bottom sheet (~50vh). Desktop callers should hide this and use a side panel. */
export function BottomSheet({
  open = true,
  onClose,
  children,
  label = "Panel",
  className,
}: {
  /** When false, plays the exit transition and then unmounts. Defaults to open. */
  open?: boolean;
  onClose: () => void;
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  const [present, setPresent] = useState(open);
  const [phase, setPhase] = useState<"in" | "out">(open ? "in" : "out");

  useLayoutEffect(() => {
    if (open) {
      setPresent(true);
      setPhase("in");
      return;
    }
    if (reducedMotion()) {
      setPhase("out");
      setPresent(false);
      return;
    }
    setPhase("out");
    const t = window.setTimeout(() => setPresent(false), 260);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!present) return null;

  const leaving = phase === "out";
  return (
    <div className="fixed inset-0 z-[45] md:hidden">
      <button
        type="button"
        className="absolute inset-0 bg-black/45"
        style={{
          animation: `${leaving ? "sheet-fade-out" : "sheet-fade-in"} ${SHEET_MS}`,
        }}
        aria-label={`Close ${label}`}
        onClick={onClose}
      />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 flex h-[50dvh] max-h-[50dvh] w-full max-w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border border-border border-b-0 bg-elevated shadow-2xl",
          className,
        )}
        style={{
          animation: `${leaving ? "sheet-slide-out" : "sheet-slide-in"} ${SHEET_MS}`,
        }}
        role="dialog"
        aria-label={label}
      >
        <div className="flex shrink-0 justify-center pb-1 pt-2">
          <div className="h-1 w-10 rounded-full bg-muted-foreground/35" />
        </div>
        <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
