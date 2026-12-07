/**
 * Effective send mode tests. Run with `npm test` from ui/.
 */
import { effectiveMode } from "./agent-mode";

function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} vs ${String(b)}`);
}

eq(effectiveMode("build", "project"), "build", "project build");
eq(effectiveMode("review", "project"), "review", "project review");
eq(effectiveMode(undefined, "project"), "review", "unset defaults to review");
eq(effectiveMode(null, "project"), "review", "null defaults to review");
eq(effectiveMode("review", "build"), "build", "override build wins");
eq(effectiveMode("build", "review"), "review", "override review wins");
eq(effectiveMode(null, "build"), "build", "override over unset");

console.log("agent-mode tests passed");
