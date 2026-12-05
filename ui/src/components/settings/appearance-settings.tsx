import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import type { AccentPalette, ThemeMode } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  applyThemeColors,
  beginThemeStream,
  endThemeStream,
  hexToHsl,
  hslToHex,
  parseHex,
} from "@/lib/color";

const ACCENTS: { id: AccentPalette; label: string; swatch: string }[] = [
  { id: "slate", label: "Slate", swatch: "#8fa3b8" },
  { id: "teal", label: "Teal", swatch: "#6fad9e" },
  { id: "indigo", label: "Indigo", swatch: "#7b8fc4" },
  { id: "rose", label: "Rose", swatch: "#c48a94" },
  { id: "amber", label: "Amber", swatch: "#c4a86a" },
];

type Hsl = { h: number; s: number; l: number };

/** Theme + accent + tint — stored on app settings (not the outline). */
export function AppearanceSettings() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const setTheme = useStore((s) => s.setTheme);
  const setAccent = useStore((s) => s.setAccent);

  const [draftCustomAccent, setDraftCustomAccent] = useState(
    settings.customAccent ?? "",
  );
  const [draftTint, setDraftTint] = useState(settings.tintStrength ?? 28);
  const [draftBrightness, setDraftBrightness] = useState(
    settings.brightness ?? 50,
  );
  const [draftGlass, setDraftGlass] = useState(settings.glassOpacity ?? 40);
  const [draftHsl, setDraftHsl] = useState<Hsl>(() => {
    const raw = settings.customAccent ?? "#8fa3b8";
    const h = raw.startsWith("#") ? raw : `#${raw}`;
    return hexToHsl(h) ?? { h: 210, s: 20, l: 55 };
  });

  const lastPushedHex = useRef<string | null>(settings.customAccent);
  const lastPushedTint = useRef(settings.tintStrength ?? 28);
  const lastPushedBrightness = useRef(settings.brightness ?? 50);
  const lastPushedGlass = useRef(settings.glassOpacity ?? 40);
  const hslPointerDown = useRef(false);
  const tintPointerDown = useRef(false);
  const brightnessPointerDown = useRef(false);
  const glassPointerDown = useRef(false);
  const draftTintRef = useRef(draftTint);
  const draftBrightnessRef = useRef(draftBrightness);
  const draftGlassRef = useRef(draftGlass);
  const draftHslRef = useRef(draftHsl);
  const streamingRef = useRef(false);
  draftTintRef.current = draftTint;
  draftBrightnessRef.current = draftBrightness;
  draftGlassRef.current = draftGlass;
  draftHslRef.current = draftHsl;

  const startStream = () => {
    if (!streamingRef.current) {
      streamingRef.current = true;
      beginThemeStream();
    }
  };

  const stopStream = () => {
    if (streamingRef.current) {
      streamingRef.current = false;
      endThemeStream();
    }
  };

  useEffect(() => {
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount only
  }, []);

  /** Live preview only — CSS vars, no store / persist. */
  useEffect(() => {
    const custom =
      draftCustomAccent &&
      parseHex(
        draftCustomAccent.startsWith("#")
          ? draftCustomAccent
          : `#${draftCustomAccent}`,
      )
        ? draftCustomAccent.startsWith("#")
          ? draftCustomAccent
          : `#${draftCustomAccent}`
        : settings.customAccent;
    applyThemeColors({
      theme: settings.theme,
      accent: settings.accent,
      customAccent: custom,
      tintStrength: draftTint,
      brightness: draftBrightness,
    });
    const glass = Math.max(5, Math.min(100, Math.round(draftGlass)));
    const root = document.documentElement;
    root.style.setProperty("--app-glass", `${glass}%`);
    root.style.setProperty(
      "--app-glass-border",
      `${Math.max(18, Math.round(glass * 0.7))}%`,
    );
    root.style.setProperty(
      "--app-glass-soft",
      `${Math.max(20, Math.round(glass * 0.85))}%`,
    );
  }, [
    draftTint,
    draftBrightness,
    draftGlass,
    draftCustomAccent,
    draftHsl,
    settings.theme,
    settings.accent,
    settings.customAccent,
  ]);

  useEffect(() => {
    if (hslPointerDown.current) return;
    if (settings.customAccent === lastPushedHex.current) {
      if (settings.customAccent == null) {
        setDraftCustomAccent("");
      }
      return;
    }
    lastPushedHex.current = settings.customAccent;
    if (!settings.customAccent) {
      setDraftCustomAccent("");
      return;
    }
    const h = settings.customAccent.startsWith("#")
      ? settings.customAccent
      : `#${settings.customAccent}`;
    setDraftCustomAccent(h);
    const hsl = hexToHsl(h);
    if (hsl) setDraftHsl(hsl);
  }, [settings.customAccent]);

  useEffect(() => {
    if (tintPointerDown.current) return;
    const v = settings.tintStrength ?? 28;
    if (v === lastPushedTint.current) return;
    lastPushedTint.current = v;
    setDraftTint(v);
  }, [settings.tintStrength]);

  useEffect(() => {
    if (brightnessPointerDown.current) return;
    const v = settings.brightness ?? 50;
    if (v === lastPushedBrightness.current) return;
    lastPushedBrightness.current = v;
    setDraftBrightness(v);
  }, [settings.brightness]);

  useEffect(() => {
    if (glassPointerDown.current) return;
    const v = settings.glassOpacity ?? 40;
    if (v === lastPushedGlass.current) return;
    lastPushedGlass.current = v;
    setDraftGlass(v);
  }, [settings.glassOpacity]);

  const commitCustomAccent = (raw: string) => {
    const v = raw.trim();
    if (!v) {
      lastPushedHex.current = null;
      updateSettings({ customAccent: null });
      setDraftCustomAccent("");
      return;
    }
    const normalized = (v.startsWith("#") ? v : `#${v}`).toLowerCase();
    if (!parseHex(normalized)) return;
    lastPushedHex.current = normalized;
    setDraftCustomAccent(normalized);
    const hsl = hexToHsl(normalized);
    if (hsl) setDraftHsl(hsl);
    updateSettings({ customAccent: normalized });
  };

  const commitTint = (value?: number) => {
    const n = Math.max(
      0,
      Math.min(100, Math.round(value ?? draftTintRef.current)),
    );
    lastPushedTint.current = n;
    setDraftTint(n);
    updateSettings({ tintStrength: n });
  };

  const commitBrightness = (value?: number) => {
    const n = Math.max(
      0,
      Math.min(100, Math.round(value ?? draftBrightnessRef.current)),
    );
    lastPushedBrightness.current = n;
    setDraftBrightness(n);
    updateSettings({ brightness: n });
  };

  const commitGlass = (value?: number) => {
    const n = Math.max(
      5,
      Math.min(100, Math.round(value ?? draftGlassRef.current)),
    );
    lastPushedGlass.current = n;
    setDraftGlass(n);
    updateSettings({ glassOpacity: n });
  };

  const commitHslAccent = () => {
    const hsl = draftHslRef.current;
    const hex = hslToHex(hsl.h, hsl.s, hsl.l);
    lastPushedHex.current = hex;
    setDraftCustomAccent(hex);
    updateSettings({ customAccent: hex });
  };

  const draftHslHex = hslToHex(draftHsl.h, draftHsl.s, draftHsl.l);

  const setHslChannel = (key: keyof Hsl, value: number) => {
    const next = { ...draftHslRef.current, [key]: value };
    draftHslRef.current = next;
    setDraftHsl(next);
    setDraftCustomAccent(hslToHex(next.h, next.s, next.l));
  };

  /** Commit on release even if the pointer leaves the thumb (incl. Lightness). */
  const bindStreamPointer = (
    kind: "hsl" | "tint" | "brightness" | "glass",
    onCommit: () => void,
  ) => {
    const flag =
      kind === "hsl"
        ? hslPointerDown
        : kind === "tint"
          ? tintPointerDown
          : kind === "brightness"
            ? brightnessPointerDown
            : glassPointerDown;

    const end = () => {
      if (!flag.current) return;
      flag.current = false;
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      stopStream();
      onCommit();
    };

    return {
      onPointerDown: (e: React.PointerEvent<HTMLInputElement>) => {
        flag.current = true;
        startStream();
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
      },
    };
  };

  const hslStream = bindStreamPointer("hsl", commitHslAccent);
  const tintStream = bindStreamPointer("tint", () => commitTint());
  const brightnessStream = bindStreamPointer("brightness", () =>
    commitBrightness(),
  );
  const glassStream = bindStreamPointer("glass", () => commitGlass());

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold tracking-tight">Appearance</h2>
      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm text-foreground">Brightness</Label>
              <p className="text-xs text-muted-foreground">
                Dim or lift surfaces — works with light and dark
              </p>
            </div>
            <span className="tabular text-xs font-medium text-muted-foreground">
              {draftBrightness}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={draftBrightness}
            {...brightnessStream}
            onChange={(e) => setDraftBrightness(Number(e.target.value))}
            className="tint-slider w-full cursor-pointer"
            aria-label="Brightness"
            draggable={false}
            style={{ touchAction: "none" }}
          />
          <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
            <span>Dim</span>
            <button
              type="button"
              className="hover:text-foreground"
              onClick={() => {
                brightnessPointerDown.current = false;
                stopStream();
                commitBrightness(50);
              }}
            >
              Default
            </button>
            <span>Bright</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <Label className="text-sm text-foreground">Theme</Label>
            <p className="text-xs text-muted-foreground">
              Light or dark — saved with the app
            </p>
          </div>
          <Select
            value={settings.theme}
            onValueChange={(v) => setTheme(v as ThemeMode)}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dark">Dark</SelectItem>
              <SelectItem value="light">Light</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <Label className="text-sm text-foreground">Chrome</Label>
            <p className="text-xs text-muted-foreground">
              Classic flat look, or quiet sheet (type + soft shadow)
            </p>
          </div>
          <Select
            value={settings.chromeStyle ?? "sheet"}
            onValueChange={(v) =>
              updateSettings({
                chromeStyle: v === "classic" ? "classic" : "sheet",
              })
            }
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sheet">Sheet</SelectItem>
              <SelectItem value="classic">Classic</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-sm text-foreground">Main color</Label>
          <p className="mb-2 text-xs text-muted-foreground">
            Drives buttons, focus rings, and a soft tint on surfaces
            (especially the light theme).
          </p>
          <div className="flex flex-wrap gap-2">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setAccent(a.id);
                  lastPushedHex.current = null;
                  hslPointerDown.current = false;
                  stopStream();
                  updateSettings({ customAccent: null });
                  setDraftCustomAccent("");
                }}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                  settings.accent === a.id && !settings.customAccent
                    ? "border-primary bg-secondary"
                    : "border-border hover:bg-secondary/60",
                )}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full"
                  style={{ backgroundColor: a.swatch }}
                />
                {a.label}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-3 rounded-lg border border-border bg-background/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs text-muted-foreground">
                Custom (HSL)
              </Label>
              <div className="flex items-center gap-2">
                <span
                  className="h-6 w-6 rounded-md border border-border"
                  style={{ backgroundColor: draftHslHex }}
                  title={draftHslHex}
                />
                <span className="font-mono text-[10px] tabular text-muted-foreground">
                  {draftHslHex}
                </span>
                {settings.customAccent && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      lastPushedHex.current = null;
                      hslPointerDown.current = false;
                      stopStream();
                      updateSettings({ customAccent: null });
                      setDraftCustomAccent("");
                    }}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>

            {(
              [
                {
                  key: "h" as const,
                  label: "Hue",
                  min: 0,
                  max: 360,
                  bg: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
                },
                {
                  key: "s" as const,
                  label: "Saturation",
                  min: 0,
                  max: 100,
                  bg: `linear-gradient(to right, ${hslToHex(draftHsl.h, 0, draftHsl.l)}, ${hslToHex(draftHsl.h, 100, draftHsl.l)})`,
                },
                {
                  key: "l" as const,
                  label: "Lightness",
                  min: 0,
                  max: 100,
                  bg: `linear-gradient(to right, #000, ${hslToHex(draftHsl.h, draftHsl.s, 50)}, #fff)`,
                },
              ] as const
            ).map((ch) => (
              <div key={ch.key} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">{ch.label}</span>
                  <span className="tabular font-medium">
                    {draftHsl[ch.key]}
                    {ch.key === "h" ? "°" : "%"}
                  </span>
                </div>
                <div
                  className="hsl-slider-track relative flex h-5 items-center"
                  style={{ touchAction: "none" }}
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 h-2 rounded-full"
                    style={{ background: ch.bg }}
                  />
                  <input
                    type="range"
                    min={ch.min}
                    max={ch.max}
                    step={1}
                    value={draftHsl[ch.key]}
                    {...hslStream}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      hslStream.onPointerDown(e);
                    }}
                    onChange={(e) =>
                      setHslChannel(ch.key, Number(e.target.value))
                    }
                    className="hsl-slider relative z-[1] w-full cursor-pointer"
                    aria-label={ch.label}
                    draggable={false}
                  />
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Label className="text-[10px] text-muted-foreground">Hex</Label>
              <Input
                value={draftCustomAccent}
                onChange={(e) => {
                  setDraftCustomAccent(e.target.value);
                  const raw = e.target.value.trim();
                  const h = raw.startsWith("#") ? raw : `#${raw}`;
                  const hsl = hexToHsl(h);
                  if (hsl) setDraftHsl(hsl);
                }}
                onBlur={(e) => {
                  commitCustomAccent(e.target.value);
                  const raw = e.target.value.trim();
                  const h = raw.startsWith("#") ? raw : `#${raw}`;
                  const hsl = hexToHsl(h);
                  if (hsl) setDraftHsl(hsl);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitCustomAccent((e.target as HTMLInputElement).value);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                placeholder="#8fa3b8"
                className="h-8 w-28 font-mono text-xs"
              />
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm text-foreground">Glass opacity</Label>
              <p className="text-xs text-muted-foreground">
                Floating panels and overlays (min 5%)
              </p>
            </div>
            <span className="tabular text-xs font-medium text-muted-foreground">
              {draftGlass}%
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            step={1}
            value={draftGlass}
            {...glassStream}
            onChange={(e) => setDraftGlass(Number(e.target.value))}
            className="tint-slider w-full cursor-pointer"
            aria-label="Glass opacity"
            draggable={false}
            style={{ touchAction: "none" }}
          />
          <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
            <span>More fade</span>
            <button
              type="button"
              className="hover:text-foreground"
              onClick={() => {
                glassPointerDown.current = false;
                stopStream();
                commitGlass(40);
              }}
            >
              Default
            </button>
            <span>More solid</span>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div>
              <Label className="text-sm text-foreground">Surface tint</Label>
              <p className="text-xs text-muted-foreground">
                How much the main color washes into backgrounds
              </p>
            </div>
            <span className="tabular text-xs font-medium text-muted-foreground">
              {draftTint}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={draftTint}
            {...tintStream}
            onChange={(e) => setDraftTint(Number(e.target.value))}
            className="tint-slider w-full cursor-pointer"
            aria-label="Surface tint strength"
            draggable={false}
            style={{ touchAction: "none" }}
          />
          <div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground">
            <span>Neutral</span>
            <button
              type="button"
              className="hover:text-foreground"
              onClick={() => {
                tintPointerDown.current = false;
                stopStream();
                commitTint(28);
              }}
            >
              Default
            </button>
            <span>Strong tint</span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {(
              [
                ["Bg", "var(--app-bg)"],
                ["Card", "var(--app-card)"],
                ["Subtle", "var(--app-subtle)"],
                ["Accent", "var(--app-accent)"],
              ] as const
            ).map(([label, color]) => (
              <div key={label} className="space-y-1">
                <div
                  className="h-8 rounded-md border border-border"
                  style={{ background: color }}
                />
                <p className="text-center text-[10px] text-muted-foreground">
                  {label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
