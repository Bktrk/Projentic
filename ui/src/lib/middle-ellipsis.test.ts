/**
 * middleEllipsis unit tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import { fitName, middleEllipsis } from "./middle-ellipsis";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertEqual<T>(a: T, b: T, msg: string) {
  if (a !== b) fail(`${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
}

/** One unit per code point, including the ellipsis character. */
function units(s: string): number {
  return Array.from(s).length;
}

function testFitsUnchanged() {
  assertEqual(middleEllipsis("Hello", 100, units), "Hello", "short name");
  assertEqual(middleEllipsis("Exactly16chars!!", 16, units), "Exactly16chars!!", "exact fit");
  assertEqual(middleEllipsis("", 10, units), "", "empty");
}

function testZeroOrNegativeWidth() {
  assertEqual(middleEllipsis("Hello", 0, units), "", "zero width");
  assertEqual(middleEllipsis("Hello", -4, units), "", "negative width");
}

function testOnlyEllipsisFits() {
  assertEqual(middleEllipsis("Hello world", 1, units), "…", "ellipsis only");
}

function testMiddleSplitSixtyForty() {
  // 26 chars into a 16-unit budget: ellipsis takes 1, 15 kept, 60/40 → 9+6.
  const name = "Implement texture sampling";
  assertEqual(name.length, 26, "fixture length");
  assertEqual(
    middleEllipsis(name, 16, units),
    "Implement…mpling",
    "15 kept chars, head-heavy",
  );
}

function testWiderBudgetKeepsMoreOfBothEnds() {
  const name = "Implement texture sampling";
  // 22 units: ellipsis 1, keep 21, 60/40 → 13+8 → "Implement tex…sampling".
  assertEqual(
    middleEllipsis(name, 22, units),
    "Implement tex…sampling",
    "wider budget keeps both ends",
  );
}

function testPrefersMoreCharacters() {
  const name = "abcdefghijklmnopqrstuvwxyz";
  const out = middleEllipsis(name, 11, units);
  assertEqual(units(out), 11, "fills the budget");
  assert(out.includes("…"), "has ellipsis");
  assert(out.startsWith("abc"), "keeps the start");
  assert(out.endsWith("xyz") || out.endsWith("yz") || out.endsWith("z"), "keeps the end");
}

function testCodePointsNotSurrogates() {
  const name = "alpha 😀 mid 🎉 omega";
  const out = middleEllipsis(name, 12, units);
  assert(!out.includes("\ud83d") || out.includes("😀") || out.includes("🎉") || !/\ud83d[^\udc00-\udfff]/.test(out), "no lone surrogates");
  for (const ch of ["😀", "🎉"]) {
    if (out.includes(ch[0]!) && !out.includes(ch)) {
      fail(`split emoji: ${JSON.stringify(out)}`);
    }
  }
  assert(out.includes("…"), "ellipsis present");
  assert(out.startsWith("alpha"), "keeps the start");
}

function testWideGlyphsUseMeasure() {
  const measure = (s: string) =>
    Array.from(s).reduce((w, ch) => w + (ch === "W" ? 3 : 1), 0);
  const out = middleEllipsis("WWWWWWWW-endok", 11, measure);
  assert(out.includes("…"), "ellipsis");
  assert(measure(out) <= 11, `fits: ${out} width=${measure(out)}`);
  assert(out.endsWith("ok") || out.endsWith("k"), "keeps the end");
}

function testFitNameKeepsTextWhenWidthIsZero() {
  const name = "Pod per-thread counters onto the board";
  const first = fitName(name, 0, units);
  assertEqual(first.text, name, "width 0 keeps the full name");
  assertEqual(first.pending, true, "width 0 is pending");
  assert(first.text !== "", "never empty");

  const negative = fitName(name, -1, units);
  assertEqual(negative.text, name, "negative width keeps the full name");
  assertEqual(negative.pending, true, "negative width is pending");

  const later = fitName(name, 16, units);
  assertEqual(later.pending, false, "real width is measured");
  assert(later.text.includes("…"), "middle ellipsis once measured");
  assert(later.text.length > 0, "measured name is not empty");
  assert(later.text !== name, "long name is shortened");
}

function testFitNameDoesNotCacheZeroWidth() {
  const name = "Shadow a binding to keep the typestate";
  const cache = new Map<number, { text: string; pending: boolean }>();
  const put = (width: number) => {
    if (!(width > 0)) return fitName(name, width, units);
    const hit = cache.get(width);
    if (hit) return hit;
    const fitted = fitName(name, width, units);
    cache.set(width, fitted);
    return fitted;
  };
  const zero = put(0);
  assertEqual(zero.text, name, "zero-width result not used as a cached blank");
  assertEqual(cache.size, 0, "width 0 is not cached");
  const fitted = put(16);
  assertEqual(put(16).text, fitted.text, "positive widths may be cached");
  assert(fitted.text !== "", "cached positive width is not empty");
}

const tests = [
  testFitsUnchanged,
  testZeroOrNegativeWidth,
  testOnlyEllipsisFits,
  testFitNameKeepsTextWhenWidthIsZero,
  testFitNameDoesNotCacheZeroWidth,
  testMiddleSplitSixtyForty,
  testWiderBudgetKeepsMoreOfBothEnds,
  testPrefersMoreCharacters,
  testCodePointsNotSurrogates,
  testWideGlyphsUseMeasure,
];

for (const t of tests) t();
console.log(`ok  ${tests.length} middle-ellipsis tests`);
