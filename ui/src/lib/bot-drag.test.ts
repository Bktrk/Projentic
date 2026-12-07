/**
 * Bot-card drag state machine + drop target tests. Run with `npm test` from ui/.
 */
import {
  DRAG_THRESHOLD_PX,
  IDLE,
  cancel,
  domTaskResolver,
  ghostTarget,
  isAnimating,
  move,
  press,
  release,
  resolveDropTarget,
  step,
  type BotDrag,
  type DropTarget,
} from "./bot-drag";

function eq<T>(a: T, b: T, msg: string) {
  const l = JSON.stringify(a);
  const r = JSON.stringify(b);
  if (l !== r) throw new Error(`${msg}\n  got:  ${l}\n  want: ${r}`);
}
function ok(c: unknown, msg: string) {
  if (!c) throw new Error(msg);
}
function dragging(s: BotDrag) {
  if (s.phase !== "dragging") throw new Error(`expected dragging, got ${s.phase}`);
  return s;
}

const home = { x: 100, y: 50 };
const target: DropTarget = { taskId: "t_a", rect: { x: 10, y: 20, w: 150, h: 48 } };

// press records the grab offset inside the card
const pressed = press("c_1", { x: 120, y: 60 }, home);
eq(pressed.phase, "pressed", "press");
eq(pressed.phase === "pressed" && pressed.grab, { x: 20, y: 10 }, "grab offset");

// under the threshold it stays a press, and releasing it is a plain click
const jitter = move(pressed, { x: 120 + DRAG_THRESHOLD_PX - 1, y: 60 }, target);
eq(jitter, pressed, "jitter is not a drag");
eq(release(jitter, target), { state: IDLE, drop: null, dragged: false }, "click, no drop");

// past the threshold it drags; the ghost starts at the card and has not jumped to the pointer
const d1 = dragging(move(pressed, { x: 300, y: 200 }, null));
eq(d1.ghost, home, "ghost starts on the card");
eq(ghostTarget(d1), { x: 280, y: 190 }, "ghost heads to pointer minus grab");
eq(d1.over, null, "nothing under pointer");

// easing: each frame moves a fraction toward the target, never all the way
const f1 = dragging(step(d1, 1 / 60));
const dx0 = 280 - home.x;
const dx1 = 280 - f1.ghost.x;
ok(f1.ghost.x > home.x && dx1 > 0 && dx1 < dx0, "one frame eases part of the way");
ok(f1.ghost.x !== 280, "no jump to the pointer");
eq(d1.ghost, home, "step does not mutate the previous state");
let f = f1;
for (let i = 0; i < 600; i++) f = dragging(step(f, 1 / 60));
ok(Math.hypot(f.ghost.x - 280, f.ghost.y - 190) < 0.5, "settles under the pointer");
// a long hitch is clamped by the caller (graphEaseDt); a big dt still lands at most on the target
const big = dragging(step(d1, 5));
ok(big.ghost.x <= 280 + 1e-6 && big.ghost.x > home.x, "big dt does not overshoot");

// highlight follows the task under the pointer
const over = dragging(move(d1, { x: 40, y: 30 }, target));
eq(over.over, target, "over a task");
eq(dragging(move(over, { x: 900, y: 900 }, null)).over, null, "left the task");

// drop on a task opens the popup payload and clears the drag
const dropped = release(over, target);
eq(dropped.drop, { botId: "c_1", taskId: "t_a" }, "drop payload");
eq(dropped.state, IDLE, "drop clears the ghost");
eq(dropped.dragged, true, "a drag swallows the click");

// drop anywhere else cancels with an eased return to the card
const missed = release(f1, null);
eq(missed.drop, null, "no drop");
eq(missed.dragged, true, "still a drag");
eq(missed.state.phase, "returning", "returns");
ok(isAnimating(missed.state), "returning animates");
eq(ghostTarget(missed.state), home, "returns to the card");
let r = missed.state;
const before = r.phase === "returning" ? r.ghost.x : 0;
r = step(r, 1 / 60);
ok(r.phase === "returning" && r.ghost.x !== home.x && r.ghost.x !== before, "return is eased, not a jump");
for (let i = 0; i < 600 && r.phase !== "idle"; i++) r = step(r, 1 / 60);
eq(r, IDLE, "returning ends idle once home");

// Esc / pointercancel mid drag returns; during a press it just ends
eq(cancel(d1).phase, "returning", "cancel while dragging returns");
eq(cancel(pressed), IDLE, "cancel while pressed");
eq(cancel(IDLE), IDLE, "cancel while idle");
eq(move(IDLE, { x: 1, y: 1 }, target), IDLE, "idle ignores moves");
eq(move(missed.state, { x: 1, y: 1 }, target), missed.state, "returning ignores moves");
eq(release(IDLE, target).drop, null, "idle release is nothing");
eq(step(IDLE, 1 / 60), IDLE, "idle step is nothing");

// resolvers: graph first, then DOM
const graph = (x: number) => (x < 100 ? { taskId: "t_graph", rect: { x: 0, y: 0, w: 1, h: 1 } } : null);
const dom = domTaskResolver((x, y) => [
  { closest: () => null },
  {
    closest: (sel: string) =>
      sel === "[data-task-id]" && y > 500
        ? {
            dataset: { taskId: "t_card" },
            getBoundingClientRect: () => ({ left: 5, top: 510, width: 120, height: 40 }),
          }
        : null,
  },
]);
eq(resolveDropTarget(10, 10, [graph, dom])?.taskId, "t_graph", "graph wins");
eq(resolveDropTarget(300, 600, [graph, dom]), { taskId: "t_card", rect: { x: 5, y: 510, w: 120, h: 40 } }, "board card");
eq(resolveDropTarget(300, 300, [graph, dom]), null, "empty space");

console.log("bot-drag tests passed");
