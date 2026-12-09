import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProjectChoiceLabel } from "@/components/ui/project-choice";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const HOP_NONE = "none";

export type HopOption = { id: string; label: ReactNode };
export type HopSection = { label: string; options: HopOption[]; color?: string };

export function HopSelect({
  value,
  onChange,
  options,
  sections,
  placeholder,
  prevLabel,
  nextLabel,
}: {
  value: string;
  onChange: (id: string) => void;
  options?: HopOption[];
  /** When set, dropdown is grouped (e.g. by project). Hop L/R walks flat order. */
  sections?: HopSection[];
  placeholder?: string;
  prevLabel: string;
  nextLabel: string;
}) {
  const flat =
    sections && sections.length > 0
      ? sections.flatMap((s) => s.options)
      : (options ?? []);
  const showLabels = (sections?.length ?? 0) > 1;

  const hop = (dir: -1 | 1) => {
    if (!flat.length) return;
    const i = flat.findIndex((o) => o.id === value);
    const start = i < 0 ? 0 : i;
    const next = flat[(start + dir + flat.length) % flat.length];
    onChange(next.id);
  };

  return (
    <div className="flex min-w-0 items-center">
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="h-7 w-7 shrink-0"
        onClick={() => hop(-1)}
        aria-label={prevLabel}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger className="h-7 min-w-0 flex-1 text-[11px]">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {sections && sections.length > 0
            ? sections.map((s, i) => (
                <SelectGroup key={`${s.label || "sec"}-${i}`}>
                  {showLabels && s.label ? (
                    <SelectLabel>
                      {s.color ? (
                        <ProjectChoiceLabel name={s.label} color={s.color} />
                      ) : (
                        s.label
                      )}
                    </SelectLabel>
                  ) : null}
                  {s.options.map((o) => (
                    <SelectItem key={o.id} value={o.id} className="text-xs">
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))
            : flat.map((o) => (
                <SelectItem key={o.id} value={o.id} className="text-xs">
                  {o.label}
                </SelectItem>
              ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        className="h-7 w-7 shrink-0"
        onClick={() => hop(1)}
        aria-label={nextLabel}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}
