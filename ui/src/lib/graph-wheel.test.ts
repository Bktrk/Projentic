/**
 * Graph wheel-mode unit tests. Run with `npm test` from ui/.
 * No node:test types — keep this file in the app tsconfig.
 */
import {
  wheelMode,
  type WheelMode,
  type WheelModeEvent,
  type WheelModeState,
} from "./graph-wheel";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function ev(partial: Partial<WheelModeEvent> = {}): WheelModeEvent {
  return {
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    deltaX: 0,
    deltaY: 1,
    ...partial,
  };
}

function st(partial: Partial<WheelModeState> = {}): WheelModeState {
  return {
    ctrlHeld: false,
    altHeld: false,
    depthActive: true,
    marquee: false,
    ...partial,
  };
}

/** Inlined priority, including modifier cleanup before the mode flags. */
function legacyWheelMode(e: WheelModeEvent, s: WheelModeState): WheelMode {
  if (s.marquee) return "none";
  if (e.deltaY === 0 && e.deltaX === 0) return "none";

  const shift = e.shiftKey;
  let ctrlHeld = s.ctrlHeld;
  let altHeld = s.altHeld;
  if (shift) {
    ctrlHeld = false;
    altHeld = false;
  }
  if (!e.ctrlKey && !e.metaKey && ctrlHeld) ctrlHeld = false;

  const ctrlDown = ctrlHeld;
  const altDown = altHeld;
  const reachBackMod = s.depthActive && ctrlDown && !shift && !altDown;
  const reachAheadMod = s.depthActive && altDown && !shift && !ctrlDown;
  // Incoming latch, not post-Shift: Shift clears a real Ctrl hold while
  // ctrlKey stays set, and that must stay focusZ rather than a pinch.
  const pinchZoom = (e.ctrlKey || e.metaKey) && !s.ctrlHeld;

  if (reachBackMod) return "reachBack";
  if (reachAheadMod) return "reachAhead";
  if (pinchZoom) return "zoom";
  if (shift && s.depthActive) return "focusZ";
  return "zoom";
}

function expectMode(
  name: string,
  e: WheelModeEvent,
  s: WheelModeState,
  want: WheelMode,
) {
  const got = wheelMode(e, s);
  assert(got === want, `${name}: got ${got}, want ${want}`);
}

function testNamedCombos() {
  expectMode("marquee blocks reach-back", ev({ ctrlKey: true }), st({ marquee: true, ctrlHeld: true }), "none");
  expectMode("marquee blocks shift focusZ", ev({ shiftKey: true }), st({ marquee: true }), "none");
  expectMode("marquee blocks zoom", ev(), st({ marquee: true }), "none");
  expectMode("zero delta is none", ev({ deltaY: 0, deltaX: 0 }), st(), "none");
  expectMode("zero delta + mods is none", ev({ deltaY: 0, deltaX: 0, shiftKey: true, ctrlKey: true }), st({ ctrlHeld: true, altHeld: true }), "none");
  expectMode("deltaX-only plain zooms", ev({ deltaY: 0, deltaX: 40 }), st(), "zoom");
  expectMode("deltaX-only + shift → focusZ", ev({ deltaY: 0, deltaX: 40, shiftKey: true }), st(), "focusZ");
  expectMode("deltaX-only + shift, no depth → zoom", ev({ deltaY: 0, deltaX: 40, shiftKey: true }), st({ depthActive: false }), "zoom");

  expectMode("held ctrl + ctrlKey → reachBack", ev({ ctrlKey: true }), st({ ctrlHeld: true }), "reachBack");
  expectMode("held ctrl + metaKey → reachBack", ev({ metaKey: true }), st({ ctrlHeld: true }), "reachBack");
  expectMode("held ctrl, wheel reports ctrl up → unlatch, zoom", ev(), st({ ctrlHeld: true }), "zoom");
  expectMode("held ctrl + shift → focusZ, not reachBack", ev({ ctrlKey: true, shiftKey: true }), st({ ctrlHeld: true }), "focusZ");
  expectMode("held ctrl + shift, no depth → zoom", ev({ ctrlKey: true, shiftKey: true }), st({ ctrlHeld: true, depthActive: false }), "zoom");
  expectMode("held ctrl, no depth → zoom", ev({ ctrlKey: true }), st({ ctrlHeld: true, depthActive: false }), "zoom");
  expectMode("held ctrl + held alt + ctrlKey → neither reach, zoom", ev({ ctrlKey: true }), st({ ctrlHeld: true, altHeld: true }), "zoom");

  expectMode("pinch ctrlKey, not held → zoom", ev({ ctrlKey: true }), st(), "zoom");
  expectMode("pinch metaKey, not held → zoom", ev({ metaKey: true }), st(), "zoom");
  expectMode("pinch does not reachBack", ev({ ctrlKey: true }), st({ depthActive: true }), "zoom");
  expectMode("pinch + shift still zooms", ev({ ctrlKey: true, shiftKey: true }), st(), "zoom");

  expectMode("held alt → reachAhead", ev(), st({ altHeld: true }), "reachAhead");
  expectMode("held alt + shift → focusZ, not reachAhead", ev({ shiftKey: true }), st({ altHeld: true }), "focusZ");
  expectMode("held alt, no depth → zoom", ev(), st({ altHeld: true, depthActive: false }), "zoom");
  expectMode("held alt + held ctrl unlatched → reachAhead", ev(), st({ ctrlHeld: true, altHeld: true }), "reachAhead");
  expectMode("held alt + held ctrl + ctrlKey → zoom", ev({ ctrlKey: true }), st({ ctrlHeld: true, altHeld: true }), "zoom");

  expectMode("shift alone, depth on → focusZ", ev({ shiftKey: true }), st(), "focusZ");
  expectMode("shift, no depth → zoom", ev({ shiftKey: true }), st({ depthActive: false }), "zoom");
  expectMode("no depth, plain → zoom", ev(), st({ depthActive: false }), "zoom");
  expectMode("plain wheel with depth → zoom", ev(), st(), "zoom");
  expectMode("plain wheel up with depth → zoom", ev({ deltaY: -1 }), st(), "zoom");
}

function testAltKeyDoesNotAffectMode() {
  const bases: { e: Partial<WheelModeEvent>; s: Partial<WheelModeState> }[] = [
    { e: {}, s: { altHeld: true } },
    { e: {}, s: { altHeld: true, ctrlHeld: true } },
    { e: { ctrlKey: true }, s: { altHeld: true, ctrlHeld: true } },
    { e: { shiftKey: true }, s: { altHeld: true } },
    { e: {}, s: {} },
    { e: { ctrlKey: true }, s: { ctrlHeld: true } },
  ];
  for (const { e, s } of bases) {
    const base = ev(e);
    const without = wheelMode(Object.assign({}, base, { altKey: false }), st(s));
    const withAlt = wheelMode(Object.assign({}, base, { altKey: true }), st(s));
    assert(
      without === withAlt,
      `e.altKey must not change mode (Windows): ${JSON.stringify({ e, s })} → ${without} vs ${withAlt}`,
    );
  }
  expectMode(
    "Windows: held alt + altKey false still reachAhead",
    ev(),
    st({ altHeld: true }),
    "reachAhead",
  );
}

function testEveryComboMatchesLegacy() {
  const bools = [false, true];
  const deltas: Pick<WheelModeEvent, "deltaX" | "deltaY">[] = [
    { deltaX: 0, deltaY: 0 },
    { deltaX: 0, deltaY: 1 },
    { deltaX: 1, deltaY: 0 },
    { deltaX: 0, deltaY: -3 },
    { deltaX: -8, deltaY: 12 },
  ];
  let n = 0;
  for (const marquee of bools) {
    for (const depthActive of bools) {
      for (const shiftKey of bools) {
        for (const ctrlKey of bools) {
          for (const metaKey of bools) {
            for (const altKey of bools) {
              for (const ctrlHeld of bools) {
                for (const altHeld of bools) {
                  for (const d of deltas) {
                    n += 1;
                    const e = Object.assign(
                      ev({ shiftKey, ctrlKey, metaKey, ...d }),
                      { altKey },
                    );
                    const s = st({ ctrlHeld, altHeld, depthActive, marquee });
                    const got = wheelMode(e, s);
                    const want = legacyWheelMode(e, s);
                    assert(
                      got === want,
                      `combo ${n} altKey=${altKey} ${JSON.stringify({ e, s })}: ${got} vs ${want}`,
                    );
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  assert(n === 1280, `expected 1280 combos, ran ${n}`);
}

const tests: [string, () => void][] = [
  ["named modifier combos", testNamedCombos],
  ["e.altKey never changes the mode (Windows)", testAltKeyDoesNotAffectMode],
  ["every combo matches the inlined priority", testEveryComboMatchesLegacy],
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
