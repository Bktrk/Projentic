import { create } from "zustand";
import {
  IDLE,
  cancel,
  domTaskResolver,
  move,
  press,
  release,
  resolveDropTarget,
  step,
  type BotDrag,
  type BotDrop,
  type DropResolver,
} from "./bot-drag";

const resolvers = new Set<DropResolver>();

/** The graph registers its node hit-test here; returns an unregister. */
export function registerDropResolver(fn: DropResolver): () => void {
  resolvers.add(fn);
  return () => {
    resolvers.delete(fn);
  };
}

const domResolver = domTaskResolver((x, y) =>
  typeof document === "undefined" ? [] : document.elementsFromPoint(x, y),
);
const resolveAt = (x: number, y: number) => resolveDropTarget(x, y, [...resolvers, domResolver]);

type BotDragStore = {
  drag: BotDrag;
  /** Width of the card being dragged, for the ghost. */
  cardWidth: number;
  /** Set when a drag ended on a task; the popup reads it. */
  drop: BotDrop | null;
  begin: (botId: string, pointer: { x: number; y: number }, card: DOMRect) => void;
  pointerMove: (x: number, y: number) => void;
  pointerUp: (x: number, y: number) => boolean;
  cancel: () => void;
  tick: (dt: number) => void;
  clearDrop: () => void;
};

export const useBotDrag = create<BotDragStore>((set, get) => ({
  drag: IDLE,
  cardWidth: 0,
  drop: null,
  begin: (botId, pointer, card) =>
    set({ drag: press(botId, pointer, { x: card.left, y: card.top }), cardWidth: card.width }),
  pointerMove: (x, y) => {
    const { drag } = get();
    if (drag.phase !== "pressed" && drag.phase !== "dragging") return;
    set({ drag: move(drag, { x, y }, resolveAt(x, y)) });
  },
  /** True when this was a real drag, so the caller can swallow the click that follows. */
  pointerUp: (x, y) => {
    const { drag } = get();
    const r = release(drag, drag.phase === "dragging" ? resolveAt(x, y) : null);
    set({ drag: r.state, ...(r.drop ? { drop: r.drop } : {}) });
    return r.dragged;
  },
  cancel: () => set({ drag: cancel(get().drag) }),
  tick: (dt) => set({ drag: step(get().drag, dt) }),
  clearDrop: () => set({ drop: null }),
}));
