import { Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import type { ThemeMode } from "@/lib/types";
import { getVivid, setVivid, useVivid } from "@/lib/vivid";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const TONES: readonly { id: ThemeMode; label: string }[] = [
  { id: "dark", label: "Ink" },
  { id: "light", label: "Paper" },
];

/** Ink / Paper segments plus a square Vivid-dark cap on the right. */
export function ThemeSwitch({ className }: { className?: string }) {
  const theme = useStore((s) => s.settings.theme);
  const setTheme = useStore((s) => s.setTheme);
  const vivid = useVivid();
  const paper = theme === "light";
  const vividOn = vivid && !paper;

  return (
    <div
      className={cn(
        "flex h-[34px] items-stretch overflow-hidden rounded-md border border-border",
        className,
      )}
    >
      <div
        className="grid min-w-0 flex-1 grid-cols-2 p-0.5"
        role="group"
        aria-label="Page color"
      >
        {TONES.map(({ id, label }) => {
          const on = theme === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => setTheme(id)}
              className={cn(
                "h-7 rounded-[4px] text-xs transition-[background-color,color] duration-300 ease-out",
                on
                  ? "bg-primary font-medium text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex h-full w-8 shrink-0">
            <button
              type="button"
              aria-label="Vivid dark"
              aria-pressed={vividOn}
              title="Vivid dark"
              disabled={paper}
              aria-disabled={paper}
              onClick={() => setVivid(!getVivid())}
              className={cn(
                "flex h-full w-full items-center justify-center border-l border-border transition-[background-color,color,opacity] duration-200 ease-[cubic-bezier(0.22,0.61,0.36,1)]",
                paper
                  ? "cursor-not-allowed text-muted-foreground opacity-35"
                  : vividOn
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </button>
          </span>
        </TooltipTrigger>
        <TooltipContent>Vivid dark</TooltipContent>
      </Tooltip>
    </div>
  );
}
