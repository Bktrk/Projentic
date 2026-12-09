/**
 * Default surface colors for the Paper and Ink themes.
 * Values match the active theme in styles/ink-paper.css.
 */
import { accentForeground, parseHex } from "@/lib/color";
import { clearColorCache } from "@/lib/graph-render/colors";
import { getVivid } from "@/lib/vivid";

export type ThemeStudio = "ink" | "paper";

export type ThemeColorKey =
  | "background"
  | "panels"
  | "cards"
  | "text"
  | "muted"
  | "accent";

export type ThemeColorMap = Record<ThemeColorKey, string>;

export const THEME_COLOR_KEYS: ThemeColorKey[] = [
  "background",
  "panels",
  "cards",
  "text",
  "muted",
  "accent",
];

export const THEME_COLOR_SWATCHES: { key: ThemeColorKey; label: string }[] = [
  { key: "background", label: "Background" },
  { key: "panels", label: "Panels" },
  { key: "cards", label: "Cards" },
  { key: "text", label: "Text" },
  { key: "muted", label: "Muted text" },
  { key: "accent", label: "Accent" },
];

export const THEME_COLOR_DEFAULTS: Record<ThemeStudio, ThemeColorMap> = {
  ink: {
    background: "#1B2320",
    panels: "#222B27",
    cards: "#222B27",
    text: "#E6E4DC",
    muted: "#9AA39A",
    accent: "#C9A77A",
  },
  paper: {
    background: "#E9E7E2",
    panels: "#F4F2ED",
    cards: "#F4F2ED",
    text: "#1F2420",
    muted: "#7F867D",
    accent: "#C9A77A",
  },
};

/** Ink defaults while Vivid dark is on. Custom Colors still win over these. */
export const VIVID_INK_DEFAULTS: ThemeColorMap = {
  background: "#0B0B0C",
  panels: "#111113",
  cards: "#161618",
  text: "#EDEDEF",
  muted: "#8A8A90",
  accent: "#6E8BFF",
};

export function themeColorDefaults(studio: ThemeStudio): ThemeColorMap {
  if (studio === "ink" && getVivid()) return VIVID_INK_DEFAULTS;
  return THEME_COLOR_DEFAULTS[studio];
}

const CSS_VARS: Record<ThemeColorKey, readonly string[]> = {
  background: ["--app-bg", "--studio-bg"],
  panels: ["--app-elevated", "--studio-panel"],
  cards: ["--app-card", "--studio-card"],
  text: ["--app-fg", "--studio-text"],
  muted: ["--app-muted", "--studio-muted"],
  accent: ["--app-accent", "--studio-accent"],
};

const ACCENT_FG_VARS = ["--app-accent-fg", "--studio-accent-ink"] as const;

const session: Record<ThemeStudio, Partial<ThemeColorMap>> = {
  ink: {},
  paper: {},
};

export function studioFromTheme(theme: "dark" | "light"): ThemeStudio {
  return theme === "light" ? "paper" : "ink";
}

export function normalizeThemeHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  const rgb = parseHex(withHash);
  if (!rgb) return null;
  const hex = `#${rgb
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
  return hex.toUpperCase();
}

function sameHex(a: string, b: string): boolean {
  const left = normalizeThemeHex(a);
  const right = normalizeThemeHex(b);
  return !!left && left === right;
}

export function getThemeColors(studio: ThemeStudio): ThemeColorMap {
  return { ...themeColorDefaults(studio), ...session[studio] };
}

export function themeColorIsDefault(
  studio: ThemeStudio,
  key: ThemeColorKey,
  hex: string,
): boolean {
  return sameHex(hex, themeColorDefaults(studio)[key]);
}

export function themeHasColorEdits(studio: ThemeStudio): boolean {
  return THEME_COLOR_KEYS.some((key) => session[studio][key] != null);
}

function writeColorVar(
  root: HTMLElement,
  key: ThemeColorKey,
  hex: string | undefined,
): void {
  const vars = CSS_VARS[key];
  if (hex) {
    for (const name of vars) root.style.setProperty(name, hex);
    if (key === "accent") {
      const fg = accentForeground(hex);
      for (const name of ACCENT_FG_VARS) root.style.setProperty(name, fg);
    }
    return;
  }
  for (const name of vars) root.style.removeProperty(name);
  if (key === "accent") {
    for (const name of ACCENT_FG_VARS) root.style.removeProperty(name);
  }
}

/** Paint edited colors onto the root. Unedited keys are left to the theme. */
export function applyThemeColorOverrides(studio: ThemeStudio): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const over = session[studio];
  for (const key of THEME_COLOR_KEYS) {
    const hex = over[key];
    if (!hex) continue;
    writeColorVar(root, key, hex);
  }
  clearColorCache();
}

export function setThemeColor(
  studio: ThemeStudio,
  key: ThemeColorKey,
  raw: string,
): string | null {
  const hex = normalizeThemeHex(raw);
  if (!hex) return null;
  if (sameHex(hex, themeColorDefaults(studio)[key])) {
    delete session[studio][key];
  } else {
    session[studio][key] = hex;
  }
  if (typeof document !== "undefined") {
    writeColorVar(document.documentElement, key, session[studio][key]);
    clearColorCache();
  }
  return hex;
}

export function resetThemeColor(
  studio: ThemeStudio,
  key: ThemeColorKey,
): ThemeColorMap {
  delete session[studio][key];
  if (typeof document !== "undefined") {
    writeColorVar(document.documentElement, key, undefined);
    clearColorCache();
  }
  return getThemeColors(studio);
}

export function resetAllThemeColors(studio: ThemeStudio): ThemeColorMap {
  for (const key of THEME_COLOR_KEYS) delete session[studio][key];
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    for (const key of THEME_COLOR_KEYS) writeColorVar(root, key, undefined);
    clearColorCache();
  }
  return getThemeColors(studio);
}
