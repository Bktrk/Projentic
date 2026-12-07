/**
 * Graph pointer-down helpers. Run with `npm test` from ui/.
 */
import { pointerStartsMarquee } from "./graph-pointer";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function testPlainClickIsNotMarquee() {
  assert(!pointerStartsMarquee({ shiftKey: false }), "plain click");
  assert(!pointerStartsMarquee({ shiftKey: false }, false), "plain, not held");
}

function testShiftStartsMarquee() {
  assert(pointerStartsMarquee({ shiftKey: true }), "shiftKey");
  assert(pointerStartsMarquee({ shiftKey: false }, true), "shift held latch");
  assert(pointerStartsMarquee({ shiftKey: true }, true), "both");
}

const tests: [string, () => void][] = [
  ["plain click does not start a marquee", testPlainClickIsNotMarquee],
  ["shift or held shift starts a marquee", testShiftStartsMarquee],
];

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(err);
  }
}
if (failed) throw new Error(`${failed} failed`);
console.log(`${tests.length} passed`);
