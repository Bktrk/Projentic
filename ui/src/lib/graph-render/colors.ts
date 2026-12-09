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

type SettleListener = () => void;

const settleListeners = new Set<SettleListener>();
let watching = false;
let settleGeneration = 0;
let settleTimer: ReturnType<typeof setTimeout> | 0 = 0;
/** One flux check per synchronous scene build, not per color string. */
let fluxChecked = false;

/**
 * Fires once `--app-*` / `--studio-*` transitions and the root view-transition
 * snapshot have finished. Canvas fills are sampled strings, so a read taken
 * while those colors are still the previous theme must be dropped.
 */
export function subscribeSettledThemeColors(listener: SettleListener): () => void {
  armThemeColorWatch();
  settleListeners.add(listener);
  return () => {
    settleListeners.delete(listener);
  };
}

function publishSettled(): void {
  clearColorCache();
  const list = [...settleListeners];
  for (const listener of list) listener();
}

function armSettle(): void {
  const gen = ++settleGeneration;
  if (settleTimer) globalThis.clearTimeout(settleTimer);
  const attempt = (left: number) => {
    settleTimer = globalThis.setTimeout(() => {
      if (gen !== settleGeneration) return;
      if (!themeTokensInFlux()) {
        settleTimer = 0;
        publishSettled();
        return;
      }
      if (left > 0) attempt(left - 1);
      else settleTimer = 0;
    }, 48);
  };
  attempt(12);
}

function transitionPropertyOf(anim: Animation): string {
  if ("transitionProperty" in anim) {
    const prop = (anim as CSSTransition).transitionProperty;
    if (typeof prop === "string") return prop;
  }
  return "";
}

function pseudoElementOf(anim: Animation): string {
  const effect = anim.effect as { pseudoElement?: string | null } | null;
  const pseudo = effect?.pseudoElement;
  return typeof pseudo === "string" ? pseudo : "";
}

/** True while theme tokens are interpolating or a root view transition is up. */
function themeTokensInFlux(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as Document & { activeViewTransition?: unknown };
  if (doc.activeViewTransition) return true;
  const getAnimations = doc.getAnimations;
  if (typeof getAnimations !== "function") return false;
  let anims: Animation[];
  try {
    anims = getAnimations.call(doc);
  } catch {
    return false;
  }
  for (const anim of anims) {
    const state = anim.playState as string;
    if (state !== "running" && state !== "pending") continue;
    if (pseudoElementOf(anim).includes("view-transition")) return true;
    const prop = transitionPropertyOf(anim);
    if (prop.startsWith("--app-") || prop.startsWith("--studio-")) return true;
  }
  return false;
}

function onRootTransitionEnd(event: TransitionEvent): void {
  if (event.target !== document.documentElement) return;
  const name = event.propertyName;
  if (!name.startsWith("--app-") && !name.startsWith("--studio-")) return;
  armSettle();
}

function onViewTransitionAnimationEnd(event: AnimationEvent): void {
  if (!(event.pseudoElement ?? "").includes("view-transition")) return;
  armSettle();
}

function wrapViewTransitions(): void {
  const doc = document as Document & {
    startViewTransition?: ((callback?: () => unknown) => ViewTransition) & {
      __projenticThemeWatch?: boolean;
    };
  };
  const original = doc.startViewTransition;
  if (!original || original.__projenticThemeWatch) return;
  const wrapped = function (this: Document, callback?: () => unknown) {
    const vt = original.call(this, callback);
    void vt?.finished?.then(
      () => armSettle(),
      () => armSettle(),
    );
    return vt;
  };
  wrapped.__projenticThemeWatch = true;
  doc.startViewTransition = wrapped;
}

function armThemeColorWatch(): void {
  if (watching || typeof document === "undefined") return;
  const root = document.documentElement;
  if (!root || typeof root.addEventListener !== "function") return;
  watching = true;
  root.addEventListener("transitionend", onRootTransitionEnd);
  root.addEventListener("transitioncancel", onRootTransitionEnd);
  root.addEventListener("animationend", onViewTransitionAnimationEnd);
  if (typeof document.addEventListener === "function") {
    document.addEventListener("animationend", onViewTransitionAnimationEnd, true);
  }
  wrapViewTransitions();
}

/**
 * Resolve a CSS color string (`var()`, `color-mix()`, hex, …) to a computed
 * `rgb()` / `rgba()` via a hidden probe element + `getComputedStyle`.
 * Cached per input string until `clearColorCache()`.
 * A sample taken while theme tokens are still moving is cleared when they settle.
 */
export function resolveColor(cssColorString: string): string {
  const hit = cache.get(cssColorString);
  if (hit !== undefined) return hit;
  armThemeColorWatch();
  const el = getProbe();
  el.style.color = "";
  el.style.color = cssColorString;
  const resolved = getComputedStyle(el).color || cssColorString;
  cache.set(cssColorString, resolved);
  if (!fluxChecked) {
    fluxChecked = true;
    queueMicrotask(() => {
      fluxChecked = false;
    });
    if (themeTokensInFlux()) armSettle();
  }
  return resolved;
}

/** Snapshot of graph theme tokens as computed strings (no CSS variables). */
export function resolveTheme(): Theme {
  return {
    accent: resolveColor("var(--app-accent)"),
    fg: resolveColor("var(--app-fg, #e8eaed)"),
    card: resolveColor("var(--app-card, #151820)"),
    border: resolveColor("var(--app-border, #2a2e38)"),
    muted: resolveColor("var(--app-muted, #9399a8)"),
    glass: readCssVar("--app-glass", "40%"),
    font: readCssVar("--font-sans", '"Segoe UI", system-ui, sans-serif'),
  };
}
