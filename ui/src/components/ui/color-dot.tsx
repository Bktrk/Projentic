import { cn } from "@/lib/utils";
import { displayColor } from "@/lib/color";
import { useStore } from "@/lib/store";
import { useVivid } from "@/lib/vivid";

export function ColorDot({
  color,
  className,
  title,
}: {
  color: string;
  className?: string;
  title?: string;
}) {
  const theme = useStore((s) => s.settings.theme);
  useVivid();
  // Dots stay closer to stored hex but still white-balanced for light greens.
  const painted = displayColor(color, theme);
  return (
    <span
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", className)}
      style={{ background: painted }}
      title={title}
    />
  );
}
