import { Label } from "@/components/ui/label";
import { ThemeSwitch } from "@/components/ui/theme-switch";
import { ColorSettings } from "@/components/settings/color-settings";

/** Theme — stored on app settings (not the outline). Colors live in ColorSettings. */
export function AppearanceSettings() {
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
          <ThemeSwitch className="w-[13.5rem] shrink-0" />
        </div>
      </div>
      </section>
      <ColorSettings />
    </>
  );
}
