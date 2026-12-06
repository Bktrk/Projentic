/**
 * middleEllipsis unit tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 */
import { middleEllipsis } from "./middle-ellipsis";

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

const tests = [
  testFitsUnchanged,
  testZeroOrNegativeWidth,
  testOnlyEllipsisFits,
  testMiddleSplitSixtyForty,
  testWiderBudgetKeepsMoreOfBothEnds,
  testPrefersMoreCharacters,
  testCodePointsNotSurrogates,
  testWideGlyphsUseMeasure,
];

for (const t of tests) t();
console.log(`ok  ${tests.length} middle-ellipsis tests`);
