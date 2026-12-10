import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { QUICK_POP_MS } from "@/components/graph/quick-build";

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Cursor popup: stays mounted through exit so open and close both ease. */
export function QuickPopPresence({
  open,
  left,
  top,
  className,
  children,
}: {
  open: boolean;
  left: number;
  top: number;
  className?: string;
  children: ReactNode;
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
    const t = window.setTimeout(() => setPresent(false), QUICK_POP_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!present) return null;

  const reduced = reducedMotion();

  return createPortal(
    <div
      data-quick-build=""
      className={cn(
        "fixed z-[200]",
        phase === "out" && "pointer-events-none",
        className,
      )}
      style={{
        left,
        top,
        animation: reduced
          ? undefined
          : `${phase === "in" ? "quick-pop-in" : "quick-pop-out"} ${QUICK_POP_MS}ms var(--ui-ease) both`,
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}
