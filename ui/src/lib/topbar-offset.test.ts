import { topbarActionsOffsetPx } from "./topbar-offset";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

assert(topbarActionsOffsetPx(false, 352) === 0, "closed panel does not offset");
assert(topbarActionsOffsetPx(false, 0) === 0, "closed and zero is zero");
assert(topbarActionsOffsetPx(true, 352) === 352, "open panel offsets by its width");
assert(topbarActionsOffsetPx(true, 352.4) === 352, "width is rounded");
assert(topbarActionsOffsetPx(true, 352.6) === 353, "width rounds nearest");
assert(topbarActionsOffsetPx(true, 0) === 0, "open but unsized is zero");
assert(topbarActionsOffsetPx(true, -10) === 0, "negative width is zero");
assert(topbarActionsOffsetPx(true, Number.NaN) === 0, "NaN width is zero");

console.log("topbar-offset tests passed");
