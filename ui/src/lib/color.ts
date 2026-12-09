import { clearColorCache } from "./graph-render/colors";
import { getVivid } from "./vivid";

/** Parse #rgb / #rrggbb → [r,g,b] 0–255 */
export function parseHex(hex: string): [number, number, number] | null {
  const h = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(h)) {
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(h)) {
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }
  return null;
}

export function toHex(r: number, g: number, b: number): string {
  const c = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Mix `into` toward `tint` by t (0–1). */
export function mixHex(into: string, tint: string, t: number): string {
  const a = parseHex(into);
  const b = parseHex(tint);
  if (!a || !b) return into;
  const k = Math.max(0, Math.min(1, t));
  return toHex(
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  );
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0.5;
  const lin = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function accentForeground(hex: string): string {
  return relativeLuminance(hex) > 0.55 ? "#0b0c0e" : "#f7f8fa";
}

/** Drop saturation; keep hue/lightness. factor 0.45 → S * 0.45. */
export function desaturateHex(hex: string, factor: number): string {
  const hsl = hexToHsl(hex);
  if (!hsl) return hex;
  return hslToHex(hsl.h, hsl.s * Math.max(0, Math.min(1, factor)), hsl.l);
}

/**
 * White-balance for painting stored hex on app surfaces.
 * Keeps stored values as stored; only returns a display hex.
 * Light: clamp L 36–42, drop S ~18%. Dark: clamp L 55–65.
 * Vivid dark: keep saturation high so system colors read against near-black.
 */
export function displayColor(
  hex: string,
  theme: "dark" | "light",
): string {
  const hsl = hexToHsl(hex);
  if (!hsl) return hex;
  if (theme === "light") {
    const s = Math.max(0, hsl.s * 0.82);
    const l = Math.max(36, Math.min(42, hsl.l));
    return hslToHex(hsl.h, s, l);
  }
  if (getVivid()) {
    const s = Math.min(90, Math.max(hsl.s, 64));
    const l = Math.max(52, Math.min(62, hsl.l));
    return hslToHex(hsl.h, s, l);
  }
  const l = Math.max(55, Math.min(65, hsl.l));
  return hslToHex(hsl.h, hsl.s, l);
}

/** Chip fill + text from a stored hex (always-on, not gated on chromeStyle). */
export function colorChipStyle(
  hex: string,
  theme: "dark" | "light",
): { background: string; color: string } {
  const display = displayColor(hex, theme);
  if (theme === "dark" && getVivid()) {
    return {
      background: `color-mix(in oklab, ${display} 16%, #0B0B0C)`,
      color: display,
    };
  }
  return {
    background: `color-mix(in oklab, ${display} 18%, var(--app-card))`,
    color: display,
  };
}

/** Preset accent hexes (dark theme values; light uses deeper variants). */
export const PRESET_ACCENTS: Record<string, { dark: string; light: string }> = {
  slate: { dark: "#8fa3b8", light: "#4a647c" },
  teal: { dark: "#6fad9e", light: "#2f6f62" },
  indigo: { dark: "#7b8fc4", light: "#3f5080" },
  rose: { dark: "#c48a94", light: "#8f4d58" },
  amber: { dark: "#c4a86a", light: "#8a6b24" },
};

export function resolveAccentHex(
  theme: "dark" | "light",
  accent: string,
  customAccent: string | null | undefined,
): string {
  if (customAccent && parseHex(customAccent)) {
    const h = customAccent.trim();
    const raw = h.startsWith("#") ? h : `#${h}`;
    // Custom accents have no light/dark pair — clamp for the active theme.
    return displayColor(raw, theme);
  }
  const p = PRESET_ACCENTS[accent] ?? PRESET_ACCENTS.slate;
  return theme === "light" ? p.light : p.dark;
}

/**
 * Colorful hue for surface tint — never the clamped button accent.
 * Preset: dark (saturated) swatch. Custom: raw hex before displayColor.
 */
export function resolveTintSourceHex(
  accent: string,
  customAccent: string | null | undefined,
): string {
  if (customAccent && parseHex(customAccent)) {
    const h = customAccent.trim();
    return h.startsWith("#") ? h : `#${h}`;
  }
  const p = PRESET_ACCENTS[accent] ?? PRESET_ACCENTS.slate;
  return p.dark;
}

/**
 * Soft wash pigment for surfaces. Split from --app-accent contrast color.
 * Light: same H, S clamp(S*0.7, 22, 40), L 78.
 * Dark: desaturate 0.75 only.
 */
export function tintPigment(
  hex: string,
  theme: "dark" | "light",
): string {
  const hsl = hexToHsl(hex);
  if (!hsl) return hex;
  if (theme === "light") {
    const s = Math.max(22, Math.min(40, hsl.s * 0.7));
    return hslToHex(hsl.h, s, 78);
  }
  return desaturateHex(hex, 0.75);
}

/** While appearance sliders drag, shell must not re-apply stale store theme. */
let themeStreamDepth = 0;

export function beginThemeStream(): void {
  themeStreamDepth += 1;
  clearColorCache();
}

export function endThemeStream(): void {
  themeStreamDepth = Math.max(0, themeStreamDepth - 1);
}

export function isThemeStreaming(): boolean {
  return themeStreamDepth > 0;
}

/**
 * Apply accent + surface tint + brightness CSS variables on documentElement.
 * Tint strength 0–100; brightness 0–100 (50 = neutral).
 * --app-accent stays contrast-safe (displayColor). Surfaces mix tintPigment.
 */
export function applyThemeColors(opts: {
  theme: "dark" | "light";
  accent: string;
  customAccent: string | null | undefined;
  tintStrength: number;
  brightness?: number;
}): string {
  clearColorCache();
  const root = document.documentElement;
  const strength = Math.max(0, Math.min(100, opts.tintStrength)) / 100;
  const brightness = Math.max(0, Math.min(100, opts.brightness ?? 50));
  const brightT = (brightness - 50) / 50; // -1..1
  const studioAttr = root.dataset?.studio;
  const studio = studioAttr === "paper" || studioAttr === "ink" ? studioAttr : null;
  const customIsHex = !!(opts.customAccent && parseHex(opts.customAccent));
  const sandDefault = studio != null && opts.accent === "slate" && !customIsHex;
  const vividInk = studio === "ink" && getVivid();
  const accent = sandDefault
    ? vividInk
      ? "#6E8BFF"
      : "#C9A77A"
    : resolveAccentHex(opts.theme, opts.accent, opts.customAccent);
  const pigment = tintPigment(
    sandDefault
      ? vividInk
        ? "#6E8BFF"
        : "#C9A77A"
      : resolveTintSourceHex(opts.accent, opts.customAccent),
    studio === "paper" ? "light" : studio === "ink" ? "dark" : opts.theme,
  );

  if (sandDefault && vividInk) {
    // Leave accent to the stylesheet so Vivid tokens can ease; custom Colors still win.
    root.style.removeProperty("--app-accent");
    root.style.removeProperty("--app-accent-fg");
  } else {
    root.style.setProperty("--app-accent", accent);
    root.style.setProperty(
      "--app-accent-fg",
      sandDefault ? "#1B2320" : accentForeground(accent),
    );
  }

  const surfaceKeys = [
    "--app-bg",
    "--app-elevated",
    "--app-card",
    "--app-subtle",
    "--app-border",
    "--app-border-strong",
    "--app-muted",
  ] as const;

  const lift = (hex: string) => {
    if (Math.abs(brightT) < 0.001) return hex;
    return mixHex(
      hex,
      brightT > 0 ? "#ffffff" : "#000000",
      Math.abs(brightT) * 0.38,
    );
  };

  if (strength <= 0.001 && Math.abs(brightT) < 0.001) {
    for (const k of surfaceKeys) root.style.removeProperty(k);
    return accent;
  }

  const studioBases =
    studio === "paper"
      ? {
          bg: "#E9E7E2",
          elevated: "#F4F2ED",
          card: "#F4F2ED",
          subtle: "#E2DFD8",
          border: "#D2CFC6",
          borderStrong: "#C4C0B6",
          muted: "#7F867D",
          light: true,
        }
      : studio === "ink"
        ? {
            bg: "#1B2320",
            elevated: "#222B27",
            card: "#222B27",
            subtle: "#2A342F",
            border: "#2E3934",
            borderStrong: "#3A4741",
            muted: "#9AA39A",
            light: false,
          }
        : null;

  if (studioBases) {
    const s = studioBases.light ? strength : strength * 0.75;
    const wash = studioBases.light ? 0.22 : 0.14;
    root.style.setProperty("--app-bg", lift(mixHex(studioBases.bg, pigment, s * wash)));
    root.style.setProperty(
      "--app-elevated",
      lift(mixHex(studioBases.elevated, pigment, s * (wash + 0.04))),
    );
    root.style.setProperty(
      "--app-card",
      lift(mixHex(studioBases.card, pigment, s * wash)),
    );
    root.style.setProperty(
      "--app-subtle",
      lift(mixHex(studioBases.subtle, pigment, s * (wash + 0.08))),
    );
    root.style.setProperty(
      "--app-border",
      lift(mixHex(studioBases.border, pigment, s * 0.45)),
    );
    root.style.setProperty(
      "--app-border-strong",
      lift(mixHex(studioBases.borderStrong, pigment, s * 0.5)),
    );
    root.style.setProperty(
      "--app-muted",
      lift(mixHex(studioBases.muted, pigment, s * 0.2)),
    );
    return accent;
  }

  if (opts.theme === "light") {
    const s = strength;
    root.style.setProperty(
      "--app-bg",
      lift(mixHex("#f4f5f7", pigment, s * 0.24)),
    );
    root.style.setProperty(
      "--app-elevated",
      lift(mixHex("#ffffff", pigment, s * 0.11)),
    );
    root.style.setProperty(
      "--app-card",
      lift(mixHex("#ffffff", pigment, s * 0.09)),
    );
    root.style.setProperty(
      "--app-subtle",
      lift(mixHex("#ebecef", pigment, s * 0.28)),
    );
    root.style.setProperty(
      "--app-border",
      `color-mix(in oklab, ${pigment} ${Math.round(10 + s * 22)}%, transparent)`,
    );
    root.style.setProperty(
      "--app-border-strong",
      `color-mix(in oklab, ${pigment} ${Math.round(16 + s * 26)}%, transparent)`,
    );
    root.style.setProperty(
      "--app-muted",
      lift(mixHex("#5c6370", pigment, s * 0.22)),
    );
  } else {
    const s = strength * 0.75;
    root.style.setProperty(
      "--app-bg",
      lift(mixHex("#0b0c0e", pigment, s * 0.12)),
    );
    root.style.setProperty(
      "--app-elevated",
      lift(mixHex("#12141a", pigment, s * 0.16)),
    );
    root.style.setProperty(
      "--app-card",
      lift(mixHex("#151820", pigment, s * 0.14)),
    );
    root.style.setProperty(
      "--app-subtle",
      lift(mixHex("#1c1f28", pigment, s * 0.2)),
    );
    root.style.setProperty(
      "--app-border",
      `color-mix(in oklab, ${pigment} ${Math.round(10 + s * 16)}%, transparent)`,
    );
    root.style.setProperty(
      "--app-border-strong",
      `color-mix(in oklab, ${pigment} ${Math.round(16 + s * 20)}%, transparent)`,
    );
    root.style.setProperty(
      "--app-muted",
      lift(mixHex("#9399a8", pigment, s * 0.2)),
    );
  }

  return accent;
}

export function clearThemeSurfaceOverrides(): void {
  clearColorCache();
  const root = document.documentElement;
  for (const k of [
    "--app-bg",
    "--app-elevated",
    "--app-card",
    "--app-subtle",
    "--app-border",
    "--app-border-strong",
    "--app-muted",
  ]) {
    root.style.removeProperty(k);
  }
  root.style.removeProperty("--app-accent");
  root.style.removeProperty("--app-accent-fg");
}

export interface Hsl {
  h: number; // 0–360
  s: number; // 0–100
  l: number; // 0–100
}

export function hexToHsl(hex: string): Hsl | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s =
    d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      default:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let rp = 0,
    gp = 0,
    bp = 0;
  if (hh < 60) {
    rp = c;
    gp = x;
  } else if (hh < 120) {
    rp = x;
    gp = c;
  } else if (hh < 180) {
    gp = c;
    bp = x;
  } else if (hh < 240) {
    gp = x;
    bp = c;
  } else if (hh < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return toHex((rp + m) * 255, (gp + m) * 255, (bp + m) * 255);
}
