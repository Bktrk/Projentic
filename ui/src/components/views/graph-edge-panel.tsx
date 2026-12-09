import { memo, useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { Switch } from "@/components/ui/switch";
import { GraphFloatingPanel } from "@/components/views/graph-floating-panel";

type EdgeStyle = { width: number; fade: number; groupColor: boolean };

type Props = {
  onEdgeStyle: (next: EdgeStyle) => void;
};

/** Isolated so slider drags keep pointer capture while the graph ticks. */
export const GraphEdgePanel = memo(function GraphEdgePanel({
  onEdgeStyle,
}: Props) {
  const storedWidth = useStore((s) => s.settings.graphEdgeWidth ?? 36);
  const storedFade = useStore((s) => s.settings.graphEdgeFade ?? 72);
  const storedGroup = useStore((s) => s.settings.graphEdgeGroupColor ?? false);
  const updateSettings = useStore((s) => s.updateSettings);
  const [edgeWidth, setEdgeWidth] = useState(storedWidth);
  const [edgeFade, setEdgeFade] = useState(storedFade);
  const [groupColor, setGroupColor] = useState(storedGroup);
  const edgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setEdgeWidth(storedWidth);
    setEdgeFade(storedFade);
    setGroupColor(storedGroup);
    onEdgeStyle({
      width: storedWidth,
      fade: storedFade,
      groupColor: storedGroup,
    });
  }, [storedWidth, storedFade, storedGroup, onEdgeStyle]);

  useEffect(() => {
    return () => {
      if (edgeTimer.current) clearTimeout(edgeTimer.current);
    };
  }, []);

  const setEdge = (partial: Partial<EdgeStyle>) => {
    const next: EdgeStyle = {
      width: partial.width ?? edgeWidth,
      fade: partial.fade ?? edgeFade,
      groupColor: partial.groupColor ?? groupColor,
    };
    if (partial.width != null) setEdgeWidth(partial.width);
    if (partial.fade != null) setEdgeFade(partial.fade);
    if (partial.groupColor != null) setGroupColor(partial.groupColor);
    onEdgeStyle(next);
    if (edgeTimer.current) clearTimeout(edgeTimer.current);
    edgeTimer.current = setTimeout(() => {
      updateSettings({
        graphEdgeWidth: next.width,
        graphEdgeFade: next.fade,
        graphEdgeGroupColor: next.groupColor,
      });
    }, 160);
  };

  return (
    <GraphFloatingPanel title="Edges" initialPos={{ left: 408, top: 56 }}>
      <label className="mb-2 flex cursor-pointer items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground">Process color</span>
        <Switch
          checked={groupColor}
          onCheckedChange={(v) => setEdge({ groupColor: v })}
          aria-label="Color edges by sender process"
        />
      </label>
      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-0.5" title="Line thickness">
          <span className="flex items-center justify-between text-[10px]">
            <span className="text-muted-foreground">Thick</span>
            <span className="tabular-nums text-muted-foreground">{edgeWidth}</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={edgeWidth}
            aria-label="Edge thickness"
            onPointerDown={(e) => {
                e.stopPropagation();
              }}
            onChange={(e) => setEdge({ width: Number(e.target.value) })}
            className="tint-slider h-6 w-full cursor-pointer touch-auto"
          />
        </label>
        <label
          className="flex flex-col gap-0.5"
          title="Where the out-color finishes along the line"
        >
          <span className="flex items-center justify-between text-[10px]">
            <span className="text-muted-foreground">Fade end</span>
            <span className="tabular-nums text-muted-foreground">{edgeFade}</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={edgeFade}
            aria-label="Gradient fade end"
            onPointerDown={(e) => {
                e.stopPropagation();
              }}
            onChange={(e) => setEdge({ fade: Number(e.target.value) })}
            className="tint-slider h-6 w-full cursor-pointer touch-auto"
          />
        </label>
      </div>
    </GraphFloatingPanel>
  );
});
