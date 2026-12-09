import { memo, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDot,
  RotateCcw,
} from "lucide-react";
import { useStore } from "@/lib/store";
import type { GraphGrowDir } from "@/lib/types";
import {
  DEFAULT_FORCE_PARAMS,
  FORCE_MULT_MAX,
  FORCE_MULT_MIN,
  forcesAreDefault,
  normalizeForceParams,
  type ForceParams,
} from "@/lib/graph-forces";
import {
  DEFAULT_GROUP_PHYSICS,
  DEFAULT_GROUP_PULL,
  normalizeGroupPull,
} from "@/lib/graph-group-physics";
import {
  getHeatLook,
  setHeatLook,
  type HeatLook,
} from "@/lib/graph-render/draw-dot-grid";
import { getCardFadeMin, setCardFadeMin } from "@/lib/graph-render/draw-nodes";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GraphFloatingPanel } from "@/components/views/graph-floating-panel";

const SLIDERS: {
  key: keyof ForceParams;
  label: string;
  hint: string;
  min: number;
  max: number;
}[] = [
  { key: "push", label: "Push", hint: "Nodes shove each other apart", min: 0, max: 100 },
  { key: "pull", label: "Pull", hint: "Edges pull connected nodes together", min: 0, max: 100 },
  { key: "spacing", label: "Gap", hint: "Target distance along a link", min: 0, max: 100 },
  { key: "center", label: "Center", hint: "Drift toward the middle", min: 0, max: 100 },
  { key: "flow", label: "Flow", hint: "How strongly the graph grows in the chosen direction", min: 0, max: 100 },
  {
    key: "mult",
    label: "Mult",
    hint: "Multiplies all force strengths (1×–10×)",
    min: FORCE_MULT_MIN,
    max: FORCE_MULT_MAX,
  },
];

const GROW: {
  dir: GraphGrowDir;
  icon: typeof ArrowLeft;
  label: string;
}[] = [
  { dir: "left", icon: ArrowLeft, label: "Left" },
  { dir: "up", icon: ArrowUp, label: "Up" },
  { dir: "down", icon: ArrowDown, label: "Down" },
  { dir: "right", icon: ArrowRight, label: "Right" },
  { dir: "free", icon: CircleDot, label: "Free" },
];

const LOOK_SLIDERS: {
  key: keyof HeatLook;
  label: string;
  hint: string;
}[] = [
  { key: "brightness", label: "Brightness", hint: "How bright the heat dots are" },
  { key: "saturation", label: "Saturation", hint: "How colorful the heat dots are" },
  { key: "intensity", label: "Intensity", hint: "How strong the heat glow is" },
];

type Props = {
  paramsRef: { current: ForceParams };
  groupPhysicsRef: { current: boolean };
  groupPullRef: { current: number };
  onWake: () => void;
  /** Visual-only; does not wake physics. */
  onLookChange: () => void;
};

/** Isolated from the graph render loop so slider drags keep pointer capture. */
export const GraphForcePanel = memo(function GraphForcePanel({
  paramsRef,
  groupPhysicsRef,
  groupPullRef,
  onWake,
  onLookChange,
}: Props) {
  const stored = useStore((s) => s.settings.graphForces);
  const grow = useStore((s) => s.settings.graphGrow ?? "right");
  const lockOnMove = useStore((s) => s.settings.graphLockOnMove ?? false);
  const groupPhysics = useStore(
    (s) => s.settings.graphGroupPhysics ?? DEFAULT_GROUP_PHYSICS,
  );
  const storedPull = useStore((s) => s.settings.graphGroupPull);
  const updateSettings = useStore((s) => s.updateSettings);
  const [params, setParams] = useState<ForceParams>(() =>
    normalizeForceParams(stored ?? paramsRef.current),
  );
  const [groupPull, setGroupPull] = useState(() =>
    normalizeGroupPull(storedPull ?? groupPullRef.current ?? DEFAULT_GROUP_PULL),
  );
  const [heat, setHeat] = useState<HeatLook>(() => getHeatLook());
  const [cardFade, setCardFade] = useState(() => getCardFadeMin());

  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pullTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const next = normalizeForceParams(stored);
    paramsRef.current = next;
    setParams(next);
  }, [stored, paramsRef]);

  useEffect(() => {
    const next = normalizeGroupPull(storedPull ?? DEFAULT_GROUP_PULL);
    groupPullRef.current = next;
    setGroupPull(next);
  }, [storedPull, groupPullRef]);

  useEffect(() => {
    groupPhysicsRef.current = groupPhysics;
  }, [groupPhysics, groupPhysicsRef]);

  useEffect(() => {
    return () => {
      if (persistTimer.current) clearTimeout(persistTimer.current);
      if (pullTimer.current) clearTimeout(pullTimer.current);
    };
  }, []);

  const setForce = (key: keyof ForceParams, value: number) => {
    const next = { ...paramsRef.current, [key]: value };
    paramsRef.current = next;
    setParams(next);
    onWake();
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      updateSettings({ graphForces: next });
    }, 160);
  };

  return (
    <GraphFloatingPanel
      title="Forces"
      initialPos={{ left: 12, top: 56 }}
      headerRight={
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-[10px] text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
          onClick={() => {
            paramsRef.current = DEFAULT_FORCE_PARAMS;
            setParams(DEFAULT_FORCE_PARAMS);
            updateSettings({ graphForces: DEFAULT_FORCE_PARAMS });
            onWake();
          }}
          disabled={forcesAreDefault(params)}
          title="Restore default force strengths"
        >
          <RotateCcw className="h-3 w-3" />
          Default
        </Button>
      }
    >
      <div className="mb-2">
        <span className="mb-1 block text-[10px] text-muted-foreground">Grow</span>
        <div className="flex items-center gap-0.5">
          {GROW.map((g) => (
            <Button
              key={g.dir}
              size="icon-sm"
              variant={grow === g.dir ? "secondary" : "ghost"}
              className="h-7 w-7 text-foreground/80 hover:bg-foreground/10 hover:text-foreground"
              title={`Grow ${g.label.toLowerCase()}`}
              aria-label={`Grow ${g.label}`}
              onClick={() => updateSettings({ graphGrow: g.dir })}
            >
              <g.icon className="h-3.5 w-3.5" />
            </Button>
          ))}
        </div>
      </div>
      <label className="mb-2 flex cursor-pointer items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground">Lock on move</span>
        <Switch
          checked={lockOnMove}
          onCheckedChange={(v) => updateSettings({ graphLockOnMove: v })}
          aria-label="Lock position on move"
        />
      </label>
      <label className="mb-2 flex cursor-pointer items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground">Process physics</span>
        <Switch
          checked={groupPhysics}
          onCheckedChange={(v) => {
            groupPhysicsRef.current = v;
            updateSettings({ graphGroupPhysics: v });
            onWake();
          }}
          aria-label="Process physics"
        />
      </label>
      {groupPhysics && (
        <label
          className="mb-2 flex flex-col gap-0.5"
          title="Pull nodes toward their family center"
        >
          <span className="flex items-center justify-between text-[10px]">
            <span className="text-muted-foreground">Process pull</span>
            <span className="tabular-nums text-muted-foreground">{groupPull}</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={groupPull}
            aria-label="Process pull"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onChange={(e) => {
              const value = Number(e.target.value);
              groupPullRef.current = value;
              setGroupPull(value);
              onWake();
              if (pullTimer.current) clearTimeout(pullTimer.current);
              pullTimer.current = setTimeout(() => {
                updateSettings({ graphGroupPull: value });
              }, 160);
            }}
            className="tint-slider h-6 w-full cursor-pointer touch-auto"
          />
        </label>
      )}
      <div className="flex flex-col gap-1.5">
        {SLIDERS.map((s) => (
          <label key={s.key} className="flex flex-col gap-0.5" title={s.hint}>
            <span className="flex items-center justify-between text-[10px]">
              <span className="text-muted-foreground">{s.label}</span>
              <span className="tabular-nums text-muted-foreground">
                {s.key === "mult" ? `${params.mult}×` : params[s.key]}
              </span>
            </span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={1}
              value={params[s.key]}
              aria-label={s.label}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onChange={(e) => setForce(s.key, Number(e.target.value))}
              className="tint-slider h-6 w-full cursor-pointer touch-auto"
            />
          </label>
        ))}
      </div>
      <div className="mt-2 border-t border-border pt-2">
        <span className="mb-1 block text-[10px] text-muted-foreground">Dots</span>
        <div className="flex flex-col gap-1.5">
          {LOOK_SLIDERS.map((s) => (
            <label key={s.key} className="flex flex-col gap-0.5" title={s.hint}>
              <span className="flex items-center justify-between text-[10px]">
                <span className="text-muted-foreground">{s.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {heat[s.key].toFixed(2)}
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={heat[s.key]}
                aria-label={s.label}
                onPointerDown={(e) => {
                  e.stopPropagation();
                }}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setHeatLook({ [s.key]: value });
                  setHeat(getHeatLook());
                  onLookChange();
                }}
                className="tint-slider h-6 w-full cursor-pointer touch-auto"
              />
            </label>
          ))}
          <label
            className="flex flex-col gap-0.5"
            title="How see-through cards get when you zoom out"
          >
            <span className="flex items-center justify-between text-[10px]">
              <span className="text-muted-foreground">Card fade</span>
              <span className="tabular-nums text-muted-foreground">
                {cardFade.toFixed(2)}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={cardFade}
              aria-label="Card fade"
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onChange={(e) => {
                const value = Number(e.target.value);
                setCardFadeMin(value);
                setCardFade(getCardFadeMin());
                onLookChange();
              }}
              className="tint-slider h-6 w-full cursor-pointer touch-auto"
            />
          </label>
        </div>
      </div>
    </GraphFloatingPanel>
  );
});
