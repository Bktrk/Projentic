import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { fitName, measureWithFont } from "@/lib/middle-ellipsis";

/**
 * Single-line name that cuts in the middle when the box is too narrow.
 * Layout, font, size and color come from `className` / inheritance —
 * this only replaces CSS end-ellipsis. The full name is in `title`.
 *
 * Until the box has a real width (hidden view, first layout, fonts not
 * ready), the full name stays visible and CSS end-ellipsis clips it.
 * A 0-width measure must never replace the name with an empty string:
 * this node sizes to its content, so an empty label would stay 0px
 * and never get a later measure.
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
  const sizerRef = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(children);
  const [pending, setPending] = useState(true);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;

    const update = () => {
      if (cancelled) return;
      // Fractional width (clientWidth rounds down and would clip a name that fits).
      const width = el.getBoundingClientRect().width + 0.5;
      if (!(width > 0.5)) {
        setShown(children);
        setPending(true);
        return;
      }
      // Real rendered width of the full name: if it fits, never cut it.
      const full = sizerRef.current?.scrollWidth ?? Infinity;
      if (full <= width) {
        setShown(children);
        setPending(false);
        return;
      }
      const font = getComputedStyle(el).font;
      const fitted = fitName(children, width, measureWithFont(font));
      setShown(fitted.text);
      setPending(fitted.pending);
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);

    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    void fonts?.ready.then(() => {
      if (!cancelled) update();
    });
    fonts?.addEventListener("loadingdone", update);

    return () => {
      cancelled = true;
      ro.disconnect();
      fonts?.removeEventListener("loadingdone", update);
    };
  }, [children]);

  // Outer grid: the hidden full-text copy gives this box its natural width,
  // so it only shrinks when there's truly no room (e.g. when a "(n)" count
  // sits right after it instead of the name filling the row).
  return (
    <span
      className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)]", className)}
      title={title ?? children}
    >
      <span
        ref={sizerRef}
        aria-hidden
        data-full={children}
        className="invisible block h-0 overflow-hidden whitespace-nowrap [grid-area:1/1] before:content-[attr(data-full)]"
      />
      <span
        ref={ref}
        className={cn(
          "block w-full min-w-0 overflow-hidden whitespace-nowrap [grid-area:1/1]",
          pending && "text-ellipsis",
        )}
      >
        {shown}
      </span>
    </span>
  );
}
