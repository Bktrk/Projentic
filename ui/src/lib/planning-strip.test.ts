import { canonicalNavView, mergeNavOrder } from "./types";
import {
  clampStripOffset,
  planningPanelIndex,
  stripCenterOffset,
  stripFocusIndex,
  stripLayout,
  stripMaxOffset,
  stripWheelDelta,
  studioEase,
} from "./planning-strip";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

const width = 1000;
const layout = stripLayout(width);
assert(layout.panelWidth < width, "a panel is narrower than the clip");
assert(layout.panelWidth >= width * 0.55 && layout.panelWidth <= width * 0.65, "panel is about sixty percent");
assert(layout.lead + layout.stride < width, "the next panel peeks at rest");
assert(layout.lead >= 0, "the first panel stays inside the clip");
assert(stripMaxOffset(width) === layout.max, "max matches the layout");
assert(stripMaxOffset(0) === 0, "empty clip does not travel");
assert(clampStripOffset(-400, layout.max) === 0, "hard pan cannot pass the first panel");
assert(clampStripOffset(9000, layout.max) === layout.max, "hard pan stops on the last panel");
assert(clampStripOffset(Number.NaN, layout.max) === 0, "bad offset rests at the start");
assert(stripCenterOffset(0, width) === 0, "first panel rests at the start");
assert(stripCenterOffset(1, width) === layout.stride, "middle panel centers on its stride");
assert(stripCenterOffset(2, width) === layout.max, "last panel centers at the end");
assert(stripFocusIndex(0, width) === 0, "start shows the board");
assert(stripFocusIndex(layout.stride, width) === 1, "centered checklists are in view");
assert(stripFocusIndex(layout.max, width) === 2, "end shows the calendar");
assert(stripFocusIndex(layout.stride / 2, width) === 0, "tie stays with the panel already in view");

assert(planningPanelIndex("?view=planning") === 0, "planning opens on the board");
assert(planningPanelIndex("?view=board") === 0, "board names the first panel");
assert(planningPanelIndex("?view=checklists") === 1, "checklists names the middle panel");
assert(planningPanelIndex("?view=calendar") === 2, "calendar names the last panel");

assert(stripWheelDelta({ deltaX: 12, deltaY: 2, deltaMode: 0, shiftKey: false }) === 12, "sideways wheel pans");
assert(stripWheelDelta({ deltaX: 1, deltaY: 40, deltaMode: 0, shiftKey: false }) === null, "vertical wheel scrolls the panel");
assert(stripWheelDelta({ deltaX: 0, deltaY: 3, deltaMode: 1, shiftKey: true }) === 96, "shift wheel pans");

assert(studioEase(0) === 0 && studioEase(1) === 1, "ease holds the ends");
assert(studioEase(0.4) > 0.4 && studioEase(0.4) < 1, "ease leaves the start quicker than a line");

assert(canonicalNavView("kanban") === "planning", "board folds into planning");
assert(canonicalNavView("checklists") === "planning", "checklists fold into planning");
assert(canonicalNavView("calendar") === "planning", "calendar folds into planning");
assert(canonicalNavView("graph") === "graph", "other views stay put");
const order = mergeNavOrder(["list", "kanban", "graph", "deps", "checklists", "calendar", "notes"]);
assert(order[0] === "list" && order[1] === "planning" && order[2] === "graph", "planning takes the board's place");
assert(!order.includes("kanban") && !order.includes("checklists") && !order.includes("calendar"), "old pages leave the sidebar");
assert(order.filter((id) => id === "planning").length === 1, "planning is listed once");

console.log("planning-strip tests passed");
