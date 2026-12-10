import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { cn } from "@/lib/utils";
import {
  placePopupAtCursor,
  eventInQuickBuild,
  QUICK_BUILD_RELS,
  type QuickBuildRel,
} from "@/components/graph/quick-build";
import { QuickPopPresence } from "@/components/graph/quick-pop";

export function QuickBuildRelMenu({
  open,
  x,
  y,
  onPick,
  onClose,
}: {
  open: boolean;
  x: number;
  y: number;
  onPick: (kind: QuickBuildRel) => void;
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  // The box mounts a render after `open` flips (it sits behind the presence
  // wrapper), so size effects key off this instead of `open` alone.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const setBoxRef = useCallback((el: HTMLDivElement | null) => {
    boxRef.current = el;
    setBox(el);
  }, []);
  const [pos, setPos] = useState(() => placePopupAtCursor(x, y, 200, 168));
  const [hi, setHi] = useState(0);

  useLayoutEffect(() => {
    if (!open) return;
    setHi(0);
    setPos(placePopupAtCursor(x, y, 200, 168));
  }, [open, x, y]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = boxRef.current;
    if (!el) return;
    setPos(placePopupAtCursor(x, y, el.offsetWidth, el.offsetHeight));
  }, [open, box, x, y]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      const el = boxRef.current;
      if (!el) return;
      setPos(placePopupAtCursor(x, y, el.offsetWidth, el.offsetHeight));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, x, y]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => boxRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (eventInQuickBuild(e)) return;
      onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open, onClose]);

  const pick = (kind: QuickBuildRel) => {
    onPick(kind);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((i) => (i + 1) % QUICK_BUILD_RELS.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((i) => (i - 1 + QUICK_BUILD_RELS.length) % QUICK_BUILD_RELS.length);
      return;
    }
    if (e.key === " ") {
      // Space opens this menu; it never confirms a choice.
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const item = QUICK_BUILD_RELS[hi];
      if (item) pick(item.kind);
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= QUICK_BUILD_RELS.length) {
      e.preventDefault();
      const item = QUICK_BUILD_RELS[n - 1];
      if (item) pick(item.kind);
    }
  };

  return (
    <QuickPopPresence open={open} left={pos.left} top={pos.top}>
      <div
        ref={setBoxRef}
        role="menu"
        tabIndex={-1}
        aria-label="New step relationship"
        className="w-[13.5rem] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-xl outline-none"
        onKeyDown={onKeyDown}
      >
        {QUICK_BUILD_RELS.map((item, i) => (
          <button
            key={item.kind}
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-active={i === hi ? "true" : undefined}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none",
              i === hi
                ? "bg-secondary text-foreground"
                : "text-foreground/90 hover:bg-secondary/70",
            )}
            onMouseEnter={() => setHi(i)}
            onClick={() => pick(item.kind)}
          >
            <span className="w-4 shrink-0 text-center text-[11px] tabular-nums text-muted-foreground">
              {item.num}
            </span>
            <span className="min-w-0 flex-1">{item.label}</span>
          </button>
        ))}
      </div>
    </QuickPopPresence>
  );
}
