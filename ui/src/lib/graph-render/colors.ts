import type { Theme } from "./types";

const cache = new Map<string, string>();

let probe: HTMLSpanElement | null = null;

function getProbe(): HTMLSpanElement {
  if (probe?.isConnected) return probe;
  const el = document.createElement("span");
  el.setAttribute("aria-hidden", "true");
  el.setAttribute("data-graph-color-probe", "");
  el.style.cssText =
    "position:absolute;left:-9999px;top:0;width:0;height:0;overflow:hidden;pointer-events:none;visibility:hidden;";
  (document.body ?? document.documentElement).appendChild(el);
  probe = el;
  return el;
}

function readCssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return raw || fallback;
}

/** Drop cached `resolveColor` results. Call when theme CSS variables change. */
export function clearColorCache(): void {
  cache.clear();
}

/**
 * Resolve a CSS color string (`var()`, `color-mix()`, hex, …) to a computed
 * `rgb()` / `rgba()` via a hidden probe element + `getComputedStyle`.
 * Cached per input string until `clearColorCache()`.
 */
export function resolveColor(cssColorString: string): string {
  const hit = cache.get(cssColorString);
  if (hit !== undefined) return hit;
  const el = getProbe();
  el.style.color = "";
  el.style.color = cssColorString;
  const resolved = getComputedStyle(el).color || cssColorString;
  cache.set(cssColorString, resolved);
  return resolved;
}

/** Snapshot of graph theme tokens as computed strings (no CSS variables). */
export function resolveTheme(): Theme {
  return {
    accent: resolveColor("var(--app-accent)"),
    fg: resolveColor("var(--app-fg, #e8eaed)"),
    card: resolveColor("var(--app-card, #151820)"),
    border: resolveColor("var(--app-border, #2a2e38)"),
    glass: readCssVar("--app-glass", "40%"),
    font: readCssVar("--font-sans", '"Segoe UI", system-ui, sans-serif'),
  };
}
