import { easeToward, type GraphPt } from "./graph-ease";

/** Pointer travel (px) before a press on a bot card becomes a drag. */
export const DRAG_THRESHOLD_PX = 5;

export type Rect = { x: number; y: number; w: number; h: number };
/** A task under the pointer, with its on-screen box for the highlight. */
export type DropTarget = { taskId: string; rect: Rect };
export type DropResolver = (x: number, y: number) => DropTarget | null;
export type BotDrop = { botId: string; taskId: string };

export type BotDrag =
  | { phase: "idle" }
  | { phase: "pressed"; botId: string; origin: GraphPt; home: GraphPt; grab: GraphPt }
  | {
      phase: "dragging";
      botId: string;
      home: GraphPt;
      grab: GraphPt;
      pointer: GraphPt;
      ghost: GraphPt;
      over: DropTarget | null;
    }
  | { phase: "returning"; botId: string; home: GraphPt; ghost: GraphPt };

export const IDLE: BotDrag = { phase: "idle" };

/** Pointer went down on a bot card whose top-left is `home`. */
export function press(botId: string, pointer: GraphPt, home: GraphPt): BotDrag {
  return {
    phase: "pressed",
    botId,
    origin: { ...pointer },
    home: { ...home },
    grab: { x: pointer.x - home.x, y: pointer.y - home.y },
  };
}

export function move(s: BotDrag, pointer: GraphPt, over: DropTarget | null): BotDrag {
  if (s.phase === "pressed") {
    const moved = Math.hypot(pointer.x - s.origin.x, pointer.y - s.origin.y);
    if (moved < DRAG_THRESHOLD_PX) return s;
    return {
      phase: "dragging",
      botId: s.botId,
      home: s.home,
      grab: s.grab,
      pointer: { ...pointer },
      ghost: { ...s.home },
      over,
    };
  }
  if (s.phase === "dragging") return { ...s, pointer: { ...pointer }, over };
  return s;
}

/**
 * Pointer up. A press that never became a drag is a plain click (no drop, no
 * suppression). A drag on a task drops; a drag anywhere else eases back home.
 */
export function release(
  s: BotDrag,
  over: DropTarget | null,
): { state: BotDrag; drop: BotDrop | null; dragged: boolean } {
  if (s.phase === "pressed") return { state: IDLE, drop: null, dragged: false };
  if (s.phase !== "dragging") return { state: s, drop: null, dragged: false };
  if (over) return { state: IDLE, drop: { botId: s.botId, taskId: over.taskId }, dragged: true };
  return {
    state: { phase: "returning", botId: s.botId, home: s.home, ghost: s.ghost },
    drop: null,
    dragged: true,
  };
}

/** Esc, pointercancel or blur. */
export function cancel(s: BotDrag): BotDrag {
  if (s.phase === "dragging") {
    return { phase: "returning", botId: s.botId, home: s.home, ghost: s.ghost };
  }
  return s.phase === "pressed" ? IDLE : s;
}

/** Where the ghost is heading: under the pointer while dragging, home while returning. */
export function ghostTarget(s: BotDrag): GraphPt | null {
  if (s.phase === "dragging") return { x: s.pointer.x - s.grab.x, y: s.pointer.y - s.grab.y };
  if (s.phase === "returning") return s.home;
  return null;
}

/** One frame: ease the ghost toward its target (same easing as the graph drag). */
export function step(s: BotDrag, dt: number): BotDrag {
  const target = ghostTarget(s);
  if (!target || (s.phase !== "dragging" && s.phase !== "returning")) return s;
  const ghost = { ...s.ghost };
  const settled = easeToward(ghost, target, dt);
  if (s.phase === "returning" && settled) return IDLE;
  return { ...s, ghost };
}

export function isAnimating(s: BotDrag): boolean {
  return s.phase === "dragging" || s.phase === "returning";
}

/** First resolver that finds a task wins; the graph is asked before the DOM. */
export function resolveDropTarget(
  x: number,
  y: number,
  resolvers: readonly DropResolver[],
): DropTarget | null {
  for (const resolve of resolvers) {
    const hit = resolve(x, y);
    if (hit) return hit;
  }
  return null;
}

type TaskEl = {
  dataset: { taskId?: string };
  getBoundingClientRect(): { left: number; top: number; width: number; height: number };
};
type MaybeTaskEl = { closest(selector: string): TaskEl | null };

/** Resolver for DOM task cards (`data-task-id`), e.g. the Board. */
export function domTaskResolver(elementsAt: (x: number, y: number) => readonly MaybeTaskEl[]): DropResolver {
  return (x, y) => {
    for (const el of elementsAt(x, y)) {
      const card = el.closest("[data-task-id]");
      const taskId = card?.dataset.taskId;
      if (card && taskId) {
        const r = card.getBoundingClientRect();
        return { taskId, rect: { x: r.left, y: r.top, w: r.width, h: r.height } };
      }
    }
    return null;
  };
}
