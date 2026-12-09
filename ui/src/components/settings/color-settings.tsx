import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { applyThemeColors } from "@/lib/color";
import { useVivid } from "@/lib/vivid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  applyThemeColorOverrides,
  getThemeColors,
  normalizeThemeHex,
  resetAllThemeColors,
  resetThemeColor,
  setThemeColor,
  studioFromTheme,
  themeColorIsDefault,
  themeHasColorEdits,
  THEME_COLOR_SWATCHES,
  type ThemeColorKey,
  type ThemeColorMap,
  type ThemeStudio,
} from "@/mocks/theme-colors";

function paintBaseTheme(studio: ThemeStudio) {
  applyThemeColors({
    theme: studio === "paper" ? "light" : "dark",
    accent: "slate",
    customAccent: null,
    tintStrength: 0,
    brightness: 50,
  });
  applyThemeColorOverrides(studio);
}

function pickerValue(hex: string): string {
  return (normalizeThemeHex(hex) ?? "#000000").toLowerCase();
}

export function ColorSettings() {
  const theme = useStore((s) => s.settings.theme);
  const studio = studioFromTheme(theme);
  const vivid = useVivid();
  const [colors, setColors] = useState<ThemeColorMap>(() => getThemeColors(studio));
  const [drafts, setDrafts] = useState<ThemeColorMap>(() => getThemeColors(studio));

  useEffect(() => {
    const next = getThemeColors(studio);
    setColors(next);
    setDrafts(next);
    applyThemeColorOverrides(studio);
  }, [studio, vivid]);

  const hasEdits = useMemo(
    () => themeHasColorEdits(studio) || THEME_COLOR_SWATCHES.some(
      (s) => !themeColorIsDefault(studio, s.key, colors[s.key]),
    ),
    [studio, colors],
  );

  const commit = (key: ThemeColorKey, raw: string) => {
    const hex = setThemeColor(studio, key, raw);
    if (!hex) return false;
    if (themeColorIsDefault(studio, key, hex)) {
      paintBaseTheme(studio);
    }
    const next = getThemeColors(studio);
    setColors(next);
    setDrafts((prev) => ({ ...prev, [key]: hex }));
    return true;
  };

  const resetOne = (key: ThemeColorKey) => {
    resetThemeColor(studio, key);
    paintBaseTheme(studio);
    const next = getThemeColors(studio);
    setColors(next);
    setDrafts(next);
  };

  const resetAll = () => {
    resetAllThemeColors(studio);
    paintBaseTheme(studio);
    const next = getThemeColors(studio);
    setColors(next);
    setDrafts(next);
  };

  return (
    <section className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">Colors</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Background, panels, and text for the current theme. Changes show as
            you edit.
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 px-2 text-xs"
          disabled={!hasEdits}
          onClick={resetAll}
        >
          Reset all
        </Button>
      </div>
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        {THEME_COLOR_SWATCHES.map((swatch) => {
          const value = colors[swatch.key];
          const draft = drafts[swatch.key];
          const isDefault = themeColorIsDefault(studio, swatch.key, value);
          return (
            <div
              key={swatch.key}
              className="flex flex-wrap items-center gap-2"
            >
              <Label className="w-24 shrink-0 text-sm text-foreground">
                {swatch.label}
              </Label>
              <label className="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-md border border-border">
                <span
                  className="absolute inset-0"
                  style={{
                    backgroundColor: pickerValue(value),
                    transition:
                      "background-color 200ms cubic-bezier(0.22, 0.61, 0.36, 1)",
                  }}
                />
                <input
                  type="color"
                  value={pickerValue(value)}
                  onChange={(e) => commit(swatch.key, e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label={swatch.label}
                />
              </label>
              <Input
                value={draft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDrafts((prev) => ({ ...prev, [swatch.key]: raw }));
                  commit(swatch.key, raw);
                }}
                onBlur={() => {
                  setDrafts((prev) => ({
                    ...prev,
                    [swatch.key]: colors[swatch.key],
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commit(swatch.key, (e.target as HTMLInputElement).value);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                spellCheck={false}
                className="h-8 w-28 font-mono text-xs uppercase"
                aria-label={`${swatch.label} hex`}
              />
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                disabled={isDefault}
                onClick={() => resetOne(swatch.key)}
              >
                Reset to default
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
