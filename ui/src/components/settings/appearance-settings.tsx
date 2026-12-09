import { useStore } from "@/lib/store";
import type { ThemeMode } from "@/lib/types";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ColorSettings } from "@/components/settings/color-settings";

/** Theme — stored on app settings (not the outline). Colors live in ColorSettings. */
export function AppearanceSettings() {
  const theme = useStore((s) => s.settings.theme);
  const setTheme = useStore((s) => s.setTheme);

  return (
    <>
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-tight">Appearance</h2>
      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label className="text-sm text-foreground">Theme</Label>
            <p className="text-xs text-muted-foreground">
              Ink or paper
            </p>
          </div>
          <Select
            value={theme}
            onValueChange={(v) => setTheme(v as ThemeMode)}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dark">Ink</SelectItem>
              <SelectItem value="light">Paper</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      </section>
      <ColorSettings />
    </>
  );
}
