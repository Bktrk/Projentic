import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { measureWithFont, middleEllipsis } from "@/lib/middle-ellipsis";

/**
 * Single-line name that cuts in the middle when the box is too narrow.
 * Layout, font, size and color come from `className` / inheritance —
 * this only replaces CSS end-ellipsis. The full name is in `title`.
 */
export function MiddleTruncate({
  children,
  className,
  title,
}: {
  children: string;
  className?: string;
  title?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(children);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const width = el.clientWidth;
      const font = getComputedStyle(el).font;
      setShown(middleEllipsis(children, width, measureWithFont(font)));
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  return (
    <span
      ref={ref}
      className={cn("block min-w-0 overflow-hidden whitespace-nowrap", className)}
      title={title ?? children}
    >
      {shown}
    </span>
  );
}
