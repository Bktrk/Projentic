import { useEffect, useState, type RefObject } from "react";

/** True when the element's content is taller than its box (scroll would start). */
export function useOverflows(
  ref: RefObject<HTMLElement | null>,
  active = true,
) {
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (!active) {
      setOver(false);
      return;
    }
    let ro: ResizeObserver | null = null;
    let mo: MutationObserver | null = null;
    let raf = 0;
    let cancelled = false;

    const attach = () => {
      if (cancelled) return;
      const el = ref.current;
      if (!el) {
        raf = requestAnimationFrame(attach);
        return;
      }
      const check = () => {
        setOver(el.scrollHeight > el.clientHeight + 1);
      };
      check();
      ro = new ResizeObserver(check);
      ro.observe(el);
      mo = new MutationObserver(check);
      mo.observe(el, { childList: true, subtree: true, characterData: true });
    };
    attach();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [ref, active]);

  return over;
}
