import { useEffect, useMemo, useRef, useState } from "react";
import { hexToHsl, hslToHex, parseHex } from "@/lib/color";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Hsl = { h: number; s: number; l: number };

function normalizeHex(hex: string): string {
  const p = parseHex(hex);
  if (!p) return "#8fa3b8";
  const [r, g, b] = p;
  return (
    "#" +
    [r, g, b]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

/**
 * Compact HSL 3-bar color picker (same idea as Settings main color).
 * Click swatch → popover with Hue / Saturation / Lightness.
 * Drags only update local draft; onChange commits on pointerup.
 */
export function HslColorControl({
  value,
  onChange,
  title = "Color",
  className,
}: {
  value: string;
  onChange: (hex: string) => void;
  title?: string;
  className?: string;
}) {
  const hex = normalizeHex(value || "#8fa3b8");
  const initial = hexToHsl(hex) ?? { h: 210, s: 25, l: 55 };
  const [open, setOpen] = useState(false);
  const [hsl, setHsl] = useState<Hsl>(initial);
  const hslRef = useRef(hsl);
  const dragging = useRef(false);
  hslRef.current = hsl;

  useEffect(() => {
    if (open && !dragging.current) {
      const next = hexToHsl(normalizeHex(value)) ?? { h: 210, s: 25, l: 55 };
      setHsl(next);
    }
  }, [open, value]);

  const liveHex = useMemo(
    () => hslToHex(hsl.h, hsl.s, hsl.l),
    [hsl.h, hsl.s, hsl.l],
  );

  const commit = () => {
    onChange(hslToHex(hslRef.current.h, hslRef.current.s, hslRef.current.l));
  };

  const setChannel = (key: keyof Hsl, value: number) => {
    const next = { ...hslRef.current, [key]: value };
    hslRef.current = next;
    setHsl(next);
  };

  const onBarPointerDown = (e: React.PointerEvent<HTMLInputElement>) => {
    dragging.current = true;
    const end = () => {
      if (!dragging.current) return;
      dragging.current = false;
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      commit();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const bars: Array<{
    key: keyof Hsl;
    label: string;
    min: number;
    max: number;
    bg: string;
  }> = [
    {
      key: "h",
      label: "Hue",
      min: 0,
      max: 360,
      bg: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
    },
    {
      key: "s",
      label: "Sat",
      min: 0,
      max: 100,
      bg: `linear-gradient(to right, ${hslToHex(hsl.h, 0, hsl.l)}, ${hslToHex(hsl.h, 100, hsl.l)})`,
    },
    {
      key: "l",
      label: "Light",
      min: 0,
      max: 100,
      bg: `linear-gradient(to right, #000, ${hslToHex(hsl.h, hsl.s, 50)}, #fff)`,
    },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={title}
          aria-label={title}
          className={cn(
            "h-7 w-8 shrink-0 cursor-pointer rounded border border-border p-0.5",
            className,
          )}
          style={{ background: hex }}
        />
      </PopoverTrigger>
      <PopoverContent
        className="w-56 space-y-2 p-3"
        align="start"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            Color (HSL)
          </span>
          <span
            className="h-5 w-5 rounded border border-border"
            style={{ background: liveHex }}
          />
          <span className="font-mono text-[10px] tabular text-muted-foreground">
            {liveHex}
          </span>
        </div>
        {bars.map((bar) => (
          <label key={bar.key} className="block space-y-1">
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{bar.label}</span>
              <span className="tabular">{Math.round(hsl[bar.key])}</span>
            </div>
            <input
              type="range"
              min={bar.min}
              max={bar.max}
              value={hsl[bar.key]}
              onPointerDown={onBarPointerDown}
              onChange={(e) => setChannel(bar.key, Number(e.target.value))}
              className="hsl-mini-slider h-2 w-full cursor-pointer appearance-none rounded-full"
              style={{ background: bar.bg }}
            />
          </label>
        ))}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-7 w-full text-xs"
          onClick={() => {
            commit();
            setOpen(false);
          }}
        >
          Done
        </Button>
      </PopoverContent>
    </Popover>
  );
}
