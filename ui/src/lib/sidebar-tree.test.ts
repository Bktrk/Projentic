import { displayColor, hexToHsl } from "./color";
import { projectColor } from "./types";
import {
  buildGraphSidebarTree,
  groupShadeById,
  parseStoredExpanded,
  projectsInSidebarOrder,
  sidebarTreeActiveId,
  toggleExpanded,
} from "./sidebar-tree";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

function hueDist(a: string, b: string): number {
  const ha = hexToHsl(a)?.h;
  const hb = hexToHsl(b)?.h;
  if (ha == null || hb == null) return 999;
  let d = Math.abs(ha - hb) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

const projects = [
  { id: "p2", name: "Beta", order: 2 },
  { id: "p1", name: "Alpha", order: 1 },
  { id: "p3", name: "In folder", order: 1, layerFolderId: "f1" },
  { id: "p4", name: "Orphan folder", order: 0, layerFolderId: "missing" },
];
const folders = [{ id: "f1", order: 0 }];

const ordered = projectsInSidebarOrder(projects, folders).map((p) => p.id);
assert(
  ordered.join(",") === "p3,p4,p1,p2",
  `folder block then roots by order, orphans as roots; got ${ordered.join(",")}`,
);

const groups = [
  { id: "g2", name: "Later", projectId: "p1", parentId: null, order: 2 },
  { id: "g1", name: "First", projectId: "p1", parentId: null, order: 1 },
  { id: "g1a", name: "Child", projectId: "p1", parentId: "g1", order: 1 },
  { id: "g1b", name: "Child B", projectId: "p1", parentId: "g1", order: 2 },
  { id: "other", name: "Other project", projectId: "p2", parentId: null, order: 1 },
  { id: "ghost", name: "Orphan parent", projectId: "p1", parentId: "nope", order: 0 },
];

const tree = buildGraphSidebarTree(projects, groups, folders);
const ids = tree.map((n) => n.id);
assert(ids.join(",") === "p3,p4,p1,p2", "tree follows project order");
assert(tree[0].children.length === 0 && tree[1].children.length === 0, "projects without groups have no children");

const alpha = tree.find((n) => n.id === "p1")!;
assert(
  alpha.children.map((c) => c.id).join(",") === "ghost,g1,g2",
  `project groups are ordered, missing parent is a root; got ${alpha.children.map((c) => c.id).join(",")}`,
);
assert(alpha.children[1].label === "First" && alpha.children[1].kind === "group", "group node shape");
assert(
  alpha.children[1].children.map((c) => c.id).join(",") === "g1a,g1b",
  "nested groups sit under their parent, by order",
);
assert(tree.find((n) => n.id === "p2")!.children.map((c) => c.id).join(",") === "other", "groups stay in their project");

const alphaHex = alpha.color!;
const rootShades = alpha.children.map((c) => c.color);
assert(
  rootShades.every((c) => typeof c === "string" && c !== alphaHex),
  "each group row is a shade of the project color",
);
assert(new Set(rootShades).size === rootShades.length, "sibling groups get distinct shades");
for (const c of rootShades) {
  assert(hueDist(alphaHex, c!) <= 40, `shade stays near the project hue; ${c} vs ${alphaHex}`);
  const ink = displayColor(c!, "dark");
  const paper = displayColor(c!, "light");
  const inkL = hexToHsl(ink)?.l ?? -1;
  const paperL = hexToHsl(paper)?.l ?? -1;
  assert(inkL >= 55 && inkL <= 65, `ink shade stays readable; L ${inkL}`);
  assert(paperL >= 36 && paperL <= 42, `paper shade stays readable; L ${paperL}`);
}
assert(
  new Set(rootShades.map((c) => displayColor(c!, "dark"))).size === rootShades.length,
  "sibling shades stay distinct on Ink",
);
assert(
  new Set(rootShades.map((c) => displayColor(c!, "light"))).size === rootShades.length,
  "sibling shades stay distinct on Paper",
);
const nested = alpha.children[1].children;
assert(new Set(nested.map((c) => c.color)).size === 2, "nested siblings differ");
assert(
  nested.every((c) => c.color !== alpha.children[1].color),
  "a child shade differs from its parent group",
);
assert(groupShadeById(projects, groups, folders).get("g1") === alpha.children[1].color, "graph focus uses the sidebar shade");

const cyclic = [
  { id: "a", name: "A", projectId: "p1", parentId: "b", order: 1 },
  { id: "b", name: "B", projectId: "p1", parentId: "a", order: 1 },
];
const cycled = buildGraphSidebarTree([{ id: "p1", name: "P", order: 0 }], cyclic);
assert(cycled[0].children.length === 0 || cycled[0].children.every((n) => n.id === "a" || n.id === "b"), "cycle does not hang");
const seen = new Set<string>();
const walk = (nodes: typeof cycled) => {
  for (const n of nodes) {
    assert(!seen.has(n.id), "cycle walk does not repeat a node");
    seen.add(n.id);
    walk(n.children as typeof cycled);
  }
};
walk(cycled);

const painted = buildGraphSidebarTree(
  [
    { id: "p1", name: "Alpha", order: 1, color: "#e05c5c" },
    { id: "p2", name: "Beta", order: 2 },
    { id: "p3", name: "In folder", order: 0, layerFolderId: "f1" },
  ],
  [{ id: "g1", name: "First", projectId: "p1", parentId: null, order: 1 }],
  [{ id: "f1", order: 0, color: "#3d7ee6" }],
);
assert(painted.find((n) => n.id === "p1")!.color === "#e05c5c", "stored project color is on the project row");
assert(
  painted.find((n) => n.id === "p2")!.color === projectColor({ id: "p2" }),
  "a project with no stored color uses the same fallback as the graph",
);
assert(
  painted.find((n) => n.id === "p3")!.color === projectColor({ id: "p3", layerFolderId: "f1" }, [{ id: "f1", color: "#3d7ee6" }]),
  "a folder member uses the folder color, same as the graph frame",
);
const gShade = painted.find((n) => n.id === "p1")!.children[0].color;
assert(typeof gShade === "string" && gShade !== "#e05c5c", "group row carries a shade of the project color");
assert(hueDist(gShade!, "#e05c5c") <= 20, "one group sits one step from the project hue");

assert(toggleExpanded([], "graph").join(",") === "graph", "toggle adds");
assert(toggleExpanded(["graph", "p1"], "graph").join(",") === "p1", "toggle removes and keeps others");
assert(toggleExpanded(["p1"], "graph").join(",") === "p1,graph", "toggle appends");

assert(parseStoredExpanded(null).length === 0, "nothing stored is empty");
assert(parseStoredExpanded("nope").length === 0, "junk is empty");
assert(parseStoredExpanded("123").length === 0, "non-array is empty");
assert(parseStoredExpanded('["graph","p1"]').join(",") === "graph,p1", "stored ids are kept");
assert(parseStoredExpanded('["graph",1,null,"","graph","p1"]').join(",") === "graph,p1", "non-strings, blanks, and dupes are dropped");

assert(sidebarTreeActiveId({ viewIsGraph: false, projectId: "p1", groupId: "g1" }) === null, "other views have no tree highlight");
assert(sidebarTreeActiveId({ viewIsGraph: true, projectId: "p1", groupId: null }) === "p1", "project graph highlights the project");
assert(sidebarTreeActiveId({ viewIsGraph: true, projectId: "p1", groupId: "g1" }) === "g1", "group graph highlights the group");
assert(sidebarTreeActiveId({ viewIsGraph: true, projectId: null, groupId: null }) === null, "no selection, no highlight");

console.log("sidebar-tree tests passed");
