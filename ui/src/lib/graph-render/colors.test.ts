/**
 * Color-cache unit tests. Run with `npm test` from ui/.
 * Same runner as graph-physics.test.ts (node + jiti).
 *
 * `resolveColor` samples via a hidden probe + getComputedStyle. These tests
 * install a minimal document/getComputedStyle so the cache logic can run
 * without a browser.
 */
import {
  applyThemeColors,
  beginThemeStream,
  clearThemeSurfaceOverrides,
} from "../color";
import { clearColorCache, resolveColor, resolveTheme } from "./colors";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertEqual<T>(a: T, b: T, msg: string) {
  if (a !== b) fail(`${msg}: ${String(a)} vs ${String(b)}`);
}

let computeCalls = 0;
let lastColor = "";
const cssVars: Record<string, string> = {};

function resetFake() {
  computeCalls = 0;
  lastColor = "";
  for (const k of Object.keys(cssVars)) delete cssVars[k];
  clearColorCache();
}

function installFakeCssom() {
  const el = {
    isConnected: true,
    style: {
      cssText: "",
      get color() {
        return lastColor;
      },
      set color(v: string) {
        lastColor = v;
      },
    },
    setAttribute() {},
  };

  const documentElement = {
    style: {
      cssText: "",
      setProperty(name: string, value: string) {
        cssVars[name] = value;
      },
      removeProperty(name: string) {
        delete cssVars[name];
      },
    },
    appendChild() {
      return el;
    },
  };

  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => el,
    body: {
      appendChild() {
        return el;
      },
    },
    documentElement,
  };

  (globalThis as unknown as { getComputedStyle: unknown }).getComputedStyle =
    () => {
      computeCalls += 1;
      return {
        color: lastColor ? `rgb(${computeCalls}, 0, 0)` : "rgb(0, 0, 0)",
        getPropertyValue(name: string) {
          return cssVars[name] ?? "";
        },
      };
    };
}

installFakeCssom();

function testCachesPerString() {
  resetFake();
  const a = resolveColor("var(--app-accent)");
  const b = resolveColor("var(--app-accent)");
  assertEqual(a, "rgb(1, 0, 0)", "first sample");
  assertEqual(b, "rgb(1, 0, 0)", "cached sample");
  assertEqual(computeCalls, 1, "getComputedStyle once per string");
}

function testSeparateKeys() {
  resetFake();
  const a = resolveColor("var(--app-accent)");
  const b = resolveColor("var(--app-fg)");
  assertEqual(a, "rgb(1, 0, 0)", "accent");
  assertEqual(b, "rgb(2, 0, 0)", "fg");
  assertEqual(computeCalls, 2, "two strings, two samples");
  assertEqual(resolveColor("var(--app-accent)"), a, "accent still cached");
  assertEqual(computeCalls, 2, "third call hits cache");
}

function testClearForcesResample() {
  resetFake();
  assertEqual(resolveColor("#abc"), "rgb(1, 0, 0)", "first");
  clearColorCache();
  assertEqual(resolveColor("#abc"), "rgb(2, 0, 0)", "after clear");
  assertEqual(computeCalls, 2, "clearColorCache drops the entry");
}

function testThemeHooksClearCache() {
  resetFake();
  assertEqual(resolveColor("var(--app-accent)"), "rgb(1, 0, 0)", "first");
  beginThemeStream();
  assertEqual(
    resolveColor("var(--app-accent)"),
    "rgb(2, 0, 0)",
    "beginThemeStream clears",
  );
  clearThemeSurfaceOverrides();
  assertEqual(
    resolveColor("var(--app-accent)"),
    "rgb(3, 0, 0)",
    "clearThemeSurfaceOverrides clears",
  );
  applyThemeColors({
    theme: "dark",
    accent: "slate",
    customAccent: null,
    tintStrength: 0,
  });
  assertEqual(
    resolveColor("var(--app-accent)"),
    "rgb(4, 0, 0)",
    "applyThemeColors clears",
  );
}

function testResolveThemeGlassAndFont() {
  resetFake();
  cssVars["--app-glass"] = "37%";
  cssVars["--font-sans"] = "Inter, sans-serif";
  const theme = resolveTheme();
  assertEqual(theme.glass, "37%", "glass is the % var, not a color");
  assertEqual(theme.font, "Inter, sans-serif", "font family var");
  assert(!!theme.accent, "accent resolved");
  assert(!!theme.fg, "fg resolved");
  assert(!!theme.card, "card resolved");
  assert(!!theme.border, "border resolved");
}

const tests: [string, () => void][] = [
  ["resolveColor caches per string", testCachesPerString],
  ["resolveColor keeps separate cache entries", testSeparateKeys],
  ["clearColorCache forces the next sample", testClearForcesResample],
  ["theme hooks in color.ts clear the cache", testThemeHooksClearCache],
  ["resolveTheme reads glass and font as CSS variables", testResolveThemeGlassAndFont],
];

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`not ok  ${name}`);
    console.error(err);
  }
}
if (failed) throw new Error(`${failed} failed`);
console.log(`${tests.length} passed`);
