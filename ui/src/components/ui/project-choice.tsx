import type { CSSProperties, ReactNode } from "react";
import { useStore } from "@/lib/store";
import { displayColor } from "@/lib/color";
import { getVivid, useVivid } from "@/lib/vivid";
import { ColorDot } from "@/components/ui/color-dot";
import { cn } from "@/lib/utils";

/** Same ease as the checklist menu and the outline folds. */
export const PROJECT_CHOICE_EASE =
  "transition-[background-color,border-color,color] duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]";

/** Theme-adjusted project color, readable as text on Ink and Paper. */
export function useProjectPaint(color: string | undefined): string | undefined {
  const theme = useStore((s) => s.settings.theme);
  useVivid();
  if (!color) return undefined;
  return displayColor(color, theme === "light" ? "light" : "dark");
}

export function projectChoiceStyle(painted: string | undefined): CSSProperties | undefined {
  if (!painted) return undefined;
  return { ["--project" as string]: painted };
}

/** Soft tint on hover and when `data-active="true"`. No colored border. */
export const projectChoiceClass = cn(
  "hover:bg-[color-mix(in_oklab,var(--project)_16%,transparent)]",
  "data-[active=true]:bg-[color-mix(in_oklab,var(--project)_24%,transparent)]",
  PROJECT_CHOICE_EASE,
);

/** Closed control: a light wash of the project color. The border stays neutral. */
export function projectChoiceFill(painted: string | undefined): CSSProperties | undefined {
  if (!painted) return undefined;
  const mix = getVivid()
    ? `color-mix(in oklab, ${painted} 16%, #0B0B0C)`
    : `color-mix(in oklab, ${painted} 12%, var(--app-card))`;
  return {
    background: mix,
    ["--project" as string]: painted,
  };
}

/** Section heading or search label: dot plus the project name in its color. */
export function ProjectChoiceLabel({
  name,
  color,
  className,
}: {
  name: string;
  color: string;
  className?: string;
}) {
  const painted = useProjectPaint(color);
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5",
        PROJECT_CHOICE_EASE,
        className,
      )}
      style={painted ? { color: painted } : undefined}
    >
      <ColorDot color={color} className="h-2 w-2" />
      <span className="min-w-0 truncate">{name}</span>
    </span>
  );
}

export function ProjectChoiceRow({
  name,
  color,
  active,
  hint,
  trailing,
  onClick,
  className,
  type = "button",
}: {
  name: string;
  color: string;
  active?: boolean;
  hint?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  className?: string;
  type?: "button" | "submit";
}) {
  const painted = useProjectPaint(color);
  return (
    <button
      type={type}
      data-active={active ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
        projectChoiceClass,
        className,
      )}
      style={projectChoiceStyle(painted)}
      onClick={onClick}
    >
      <ColorDot color={color} className="h-2.5 w-2.5" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {hint}
      {trailing}
    </button>
  );
}
