import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

let simTicks = 0;

/** Count one force-sim step. Cheap enough to call even when the overlay is hidden. */
export function noteGraphSimTick() {
  simTicks += 1;
}

type Stats = { fps: number; worstMs: number; ticks: number };

export function GraphFpsOverlay({ active }: { active: boolean }) {
  const [visible, setVisible] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let closed = false;
    let unlisten: UnlistenFn | undefined;
    void invoke<boolean>("fps_overlay_enabled")
      .then((on) => {
        if (!closed) setVisible(Boolean(on));
      })
      .catch(() => {});
    void listen<boolean>("fps-overlay", (event) => {
      setVisible(Boolean(event.payload));
    }).then((stop) => {
      if (closed) stop();
      else unlisten = stop;
    });
    return () => {
      closed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!visible || !active) {
      setStats(null);
      return;
    }
    let raf = 0;
    let frames = 0;
    let fpsWindowStart = 0;
    let last = 0;
    let lastPublish = 0;
    let ticksAtWindow = simTicks;
    const recent: { t: number; dt: number }[] = [];

    const loop = (now: number) => {
      if (last === 0) {
        last = now;
        fpsWindowStart = now;
        lastPublish = now;
        ticksAtWindow = simTicks;
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = now - last;
      last = now;
      frames += 1;
      recent.push({ t: now, dt });
      const cutoff = now - 1000;
      while (recent.length > 0 && recent[0].t < cutoff) recent.shift();

      if (now - lastPublish >= 500) {
        const fpsElapsed = now - fpsWindowStart;
        const fps = fpsElapsed > 0 ? (frames * 1000) / fpsElapsed : 0;
        let worstMs = 0;
        for (const sample of recent) {
          if (sample.dt > worstMs) worstMs = sample.dt;
        }
        const tickElapsed = fpsElapsed / 1000;
        const ticks =
          tickElapsed > 0 ? (simTicks - ticksAtWindow) / tickElapsed : 0;
        frames = 0;
        fpsWindowStart = now;
        ticksAtWindow = simTicks;
        lastPublish = now;
        setStats({ fps, worstMs, ticks });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [visible, active]);

  if (!visible || !active) return null;
  const fps = stats ? stats.fps.toFixed(0) : "—";
  const worst = stats ? stats.worstMs.toFixed(1) : "—";
  const ticks = stats ? stats.ticks.toFixed(0) : "—";
  return (
    <div
      className="pointer-events-none absolute bottom-2 left-2 z-30 font-mono text-[10px] leading-tight text-muted-foreground"
      aria-hidden
    >
      {fps} fps
      <br />
      {worst} ms
      <br />
      {ticks} tick/s
    </div>
  );
}
