import { memo, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  Dices,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  normalizeJostleParams,
  type ForceGrowDir,
  type JostleParams,
} from "@/lib/graph-forces";
import { Button } from "@/components/ui/button";
import { GraphFloatingPanel } from "@/components/views/graph-floating-panel";

const DIRS: {
  dir: ForceGrowDir;
  icon: typeof ArrowLeft;
  label: string;
}[] = [
  { dir: "left", icon: ArrowLeft, label: "Left" },
  { dir: "up", icon: ArrowUp, label: "Up" },
  { dir: "down", icon: ArrowDown, label: "Down" },
  { dir: "right", icon: ArrowRight, label: "Right" },
  { dir: "free", icon: CircleDot, label: "Scatter" },
];

type Props = {
  paramsRef: { current: JostleParams };
  onJostle: () => void;
};

export const GraphJostlePanel = memo(function GraphJostlePanel({
  paramsRef,
  onJostle,
}: Props) {
  const stored = useStore((s) => s.settings.graphJostle);
  const updateSettings = useStore((s) => s.updateSettings);
  const [params, setParams] = useState<JostleParams>(() =>
    normalizeJostleParams(stored ?? paramsRef.current),
  );

  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const next = normalizeJostleParams(stored);
    paramsRef.current = next;
    setParams(next);
  }, [stored, paramsRef]);

  useEffect(() => {
    return () => {
      if (persistTimer.current) clearTimeout(persistTimer.current);
    };
  }, []);

  const setKick = (kick: number) => {
    const next = { ...paramsRef.current, kick };
    paramsRef.current = next;
    setParams(next);
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      updateSettings({ graphJostle: next });
    }, 160);
  };

  const setDir = (dir: ForceGrowDir) => {
    const next = { ...paramsRef.current, dir };
    paramsRef.current = next;
    setParams(next);
    updateSettings({ graphJostle: next });
  };

  return (
    <GraphFloatingPanel
      title="Jostle"
      initialPos={{ left: 210, top: 12 }}
      headerRight={
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-[10px] text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          onClick={onJostle}
          title="Kick the busiest nodes (about 1 per 10)"
        >
          <Dices className="h-3 w-3" />
          Kick
        </Button>
      }
    >
      <div className="mb-2">
        <span className="mb-1 block text-[10px] text-muted-foreground">Dir</span>
        <div className="flex items-center gap-0.5">
          {DIRS.map((g) => (
            <Button
              key={g.dir}
              size="icon-sm"
              variant={params.dir === g.dir ? "secondary" : "ghost"}
              className="h-7 w-7 text-foreground/80 hover:bg-foreground/10 hover:text-foreground"
              title={`Jostle ${g.label.toLowerCase()}`}
              aria-label={`Jostle ${g.label}`}
              onClick={() => setDir(g.dir)}
            >
              <g.icon className="h-3.5 w-3.5" />
            </Button>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-0.5" title="How hard the kick is">
        <span className="flex items-center justify-between text-[10px]">
          <span className="text-muted-foreground">Kick</span>
          <span className="tabular-nums text-muted-foreground">{params.kick}</span>
        </span>
        <input
          type="range"
          min={0}
          max={500}
          step={1}
          value={params.kick}
          aria-label="Kick"
          onPointerDown={(e) => {
                e.stopPropagation();
              }}
          onChange={(e) => setKick(Number(e.target.value))}
          className="tint-slider h-6 w-full cursor-pointer touch-auto"
        />
      </label>
    </GraphFloatingPanel>
  );
});
