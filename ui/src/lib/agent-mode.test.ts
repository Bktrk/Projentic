/**
 * Effective send mode tests. Run with `npm test` from ui/.
 */
import { effectiveMode, sendAsLine } from "./agent-mode";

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

eq(sendAsLine("review", "project"), "Sends go out as review (project)", "project review label");
eq(sendAsLine("build", "project"), "Sends go out as build (project)", "project build label");
eq(sendAsLine(null, "project"), "Sends go out as review (project)", "unset project label");
eq(sendAsLine(undefined, "project"), "Sends go out as review (project)", "undefined project label");
eq(sendAsLine("review", "build"), "Sends go out as build", "override build label");
eq(sendAsLine("build", "review"), "Sends go out as review", "override review label");
eq(sendAsLine("review", "review"), "Sends go out as review", "override same as project");

console.log("agent-mode tests passed");
