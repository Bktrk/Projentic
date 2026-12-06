/**
 * Scene-building helpers for cross-project links.
 * Run with `npm test` from ui/.
 */
import {
  isCrossProjectEdge,
  outsideLinkCounts,
  sceneEdgeVisible,
} from "./scene-links";

function fail(msg: string): never {
  throw new Error(msg);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) fail(msg);
}

function assertEqual<T>(a: T, b: T, msg: string) {
  if (a !== b) fail(`${msg}: ${String(a)} vs ${String(b)}`);
}

const projectOf = new Map<string, string>([
  ["a", "p1"],
  ["b", "p1"],
  ["c", "p2"],
  ["d", "p2"],
]);

const edges = [
  { from: "a", to: "b" }, // same p1
  { from: "a", to: "c" }, // a → p2
  { from: "c", to: "d" }, // same p2
  { from: "d", to: "b" }, // d → p1
];

function testOutsideLinkCounts() {
  const counts = outsideLinkCounts(edges, projectOf);
  assertEqual(counts.get("a"), 1, "a has one outside (to c)");
  assertEqual(counts.get("b"), 1, "b has one outside (from d)");
  assertEqual(counts.get("c"), 1, "c has one outside (from a)");
  assertEqual(counts.get("d"), 1, "d has one outside (to b)");
  assertEqual(counts.has("missing"), false, "unknown ids omitted");
}

function testSameProjectNotCounted() {
  const counts = outsideLinkCounts(
    [{ from: "a", to: "b" }, { from: "c", to: "d" }],
    projectOf,
  );
  assertEqual(counts.size, 0, "no outside links");
}

function testCrossDetection() {
  assert(isCrossProjectEdge("a", "c", projectOf), "a-c cross");
  assert(!isCrossProjectEdge("a", "b", projectOf), "a-b same");
  assert(!isCrossProjectEdge("a", "c", null), "no project map");
}

function testCrossEdgesHiddenByDefault() {
  const empty = new Set<string>();
  assert(
    sceneEdgeVisible("a", "b", projectOf, empty, null, true),
    "same-project always shown",
  );
  assert(
    !sceneEdgeVisible("a", "c", projectOf, empty, null, true),
    "cross hidden when nothing selected",
  );
}

function testCrossEdgesOnlyForSelectedNode() {
  const selected = new Set(["a"]);
  assert(
    sceneEdgeVisible("a", "c", projectOf, selected, null, true),
    "selected node's cross edge shown",
  );
  assert(
    sceneEdgeVisible("a", "b", projectOf, selected, null, true),
    "selected node's same-project still shown",
  );
  assert(
    !sceneEdgeVisible("d", "b", projectOf, selected, null, true),
    "other node's cross edge stays hidden",
  );
  assert(
    sceneEdgeVisible("c", "d", projectOf, selected, null, true),
    "unrelated same-project still shown",
  );
}

function testCrossEdgesForFindHighlight() {
  const empty = new Set<string>();
  assert(
    sceneEdgeVisible("a", "c", projectOf, empty, "c", true),
    "find highlight shows that node's cross edges",
  );
  assert(
    !sceneEdgeVisible("d", "b", projectOf, empty, "c", true),
    "other cross edges stay hidden",
  );
}

function testSingleProjectKeepsAllEdges() {
  const empty = new Set<string>();
  assert(
    sceneEdgeVisible("a", "c", projectOf, empty, null, false),
    "ego / single-project does not hide cross edges",
  );
}

function testSceneBuildFiltersLikeCanvas() {
  const selected = new Set(["a"]);
  const drawn: string[] = [];
  for (const e of edges) {
    if (
      sceneEdgeVisible(e.from, e.to, projectOf, selected, null, true)
    ) {
      drawn.push(`${e.from}>${e.to}`);
    }
  }
  assertEqual(
    drawn.join(","),
    "a>b,a>c,c>d",
    "scene keeps same-project plus only a's cross edge",
  );
}

const tests: [string, () => void][] = [
  ["outsideLinks count from cross-project ends", testOutsideLinkCounts],
  ["same-project edges do not increment outsideLinks", testSameProjectNotCounted],
  ["isCrossProjectEdge", testCrossDetection],
  ["cross edges hidden when nothing is selected", testCrossEdgesHiddenByDefault],
  ["cross edges appear only for the selected node", testCrossEdgesOnlyForSelectedNode],
  ["find highlight shows that node's cross edges", testCrossEdgesForFindHighlight],
  ["single-project view does not hide edges", testSingleProjectKeepsAllEdges],
  ["scene edge list for a selected node", testSceneBuildFiltersLikeCanvas],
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
