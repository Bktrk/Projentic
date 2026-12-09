import { useMemo, useRef, useState, useEffect, useCallback, useLayoutEffect, useId, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { untracked } from "@/lib/history";
import { registerDropResolver } from "@/lib/bot-drag-store";
import { useLayerTasks, useLayerGroups, useOnLayerProjects } from "@/lib/selectors";
import type { Task, TaskGroup } from "@/lib/types";
import { groupColor, projectColor } from "@/lib/types";
import { displayColor } from "@/lib/color";
import { getVivid } from "@/lib/vivid";
import { groupShadeById } from "@/lib/sidebar-tree";
import {
  graphFadedIds,
  layoutPredIds,
  computeCardLayers,
  maxCardLayer,
  graphDepthOpacity,
  DEPTH_REACH_BACK,
  DEPTH_REACH_AHEAD,
  DEPTH_REACH_SET_MAX,
} from "@/lib/deps";
import { layoutAllNodes, layoutAllNodesByProject, type ProjectRegion } from "@/lib/graph-layout";
import {
  DEFAULT_FORCE_PARAMS,
  DEFAULT_JOSTLE_PARAMS,
  FORCE_DRAG_TICKS,
  FORCE_SLEEP_ENERGY,
  FORCE_SLEEP_FRAMES,
  buildPriorityPull,
  createForceScratch,
  normalizeForceParams,
  normalizeJostleParams,
  reorientLayout,
  runQuietTicksByPads,
  runQuietTicksGrouped,
  snapshotBodies,
  stepForcesByPads,
  stepGroupPhysics,
  jostleBodiesByPads,
  wakeForceScratch,
  type ForceBody,
  type ForceEdge,
  type ForceGrowDir,
  type ForceParams,
  type JostleParams,
} from "@/lib/graph-forces";
import {
  blobFromMembers,
  DEFAULT_GROUP_PHYSICS,
  DEFAULT_GROUP_PULL,
  GROUP_BLOB_PAD,
  normalizeGroupPull,
} from "@/lib/graph-group-physics";
import { FloatPresence } from "@/components/views/graph-floating-panel";
import { GraphForcePanel } from "@/components/views/graph-force-panel";
import { GraphJostlePanel } from "@/components/views/graph-jostle-panel";
import { GraphEdgePanel } from "@/components/views/graph-edge-panel";
import {
  GraphGroupLegend,
  buildLegendRows,
} from "@/components/views/graph-group-legend";
import { GraphFpsOverlay, noteGraphSimTick } from "@/components/views/graph-fps-overlay";
import {
  flattenGroupTree,
  groupChildren,
  groupPath,
  groupSubtreeIds,
} from "@/lib/group-tree";
import { wheelHeldAfter, wheelMode } from "@/lib/graph-wheel";
import { pointerStartsMarquee } from "@/lib/graph-pointer";
import {
  SCENE_HIDE_BEZIER_X1,
  SCENE_HIDE_BEZIER_X2,
  SCENE_HIDE_BEZIER_Y1,
  SCENE_HIDE_BEZIER_Y2,
  SCENE_HIDE_MS,
  easeToward,
  graphEaseDt,
  panZoomAboutPoint,
} from "@/lib/graph-ease";
import {
  boxesInOrder,
  columnPackTargets,
  commitProjectPack,
  createPackState,
  createSeparationScratch,
  easeFrame,
  resetPackState,
  seedDriftByProject,
  separateProjects,
  stepProjectPack,
  syncBodies,
  updateFrameTargets,
  type EasedFrame,
  type PackState,
} from "@/lib/graph-frames";
import {
  FOCUS_FIT_PAD,
  drawnNodePos,
  processHopBounds,
  idsDrawnCenter,
  depthCardOffset,
  type FocusFitMeta,
  type FocusFitPt,
} from "@/lib/graph-focus-fit";
import {
  NODE_H,
  NODE_W,
  depthTransform,
  depthVisualRect,
  rectEdge,
  rectsOverlap,
  screenNodeRect,
} from "@/lib/graph-render/graph-geometry";
import {
  createCanvasRenderer,
  type CanvasGraphRenderer,
} from "@/lib/graph-render/canvas-renderer";
import { LABEL_MAX_WIDTH } from "@/lib/graph-render/draw-nodes";
import {
  GRAPH_GRID_BASE,
  GRAPH_GRID_MIN,
} from "@/lib/graph-render/draw-dot-grid";
import { measureWithFont, middleEllipsis } from "@/lib/middle-ellipsis";
import {
  buildDependentWeights,
  computePriority,
  maxPriority,
} from "@/lib/priority";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import { HopPager } from "@/components/ui/hop-pager";
import {
  clearColorCache,
  resolveColor,
  resolveTheme,
  subscribeSettledThemeColors,
} from "@/lib/graph-render/colors";
import type {
  GraphScene,
  SceneEdge,
  SceneNode,
  SceneRegion,
} from "@/lib/graph-render/types";
import {
  outsideLinkCounts,
  sceneEdgeVisible,
} from "@/lib/graph-render/scene-links";
import {
  getGraphFocus,
  graphFocusTarget,
  setGraphFocus,
  setGraphGroupFocus,
  useGraphFocus,
  useGraphGroupFocus,
} from "@/components/views/graph-focus";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  Dices,
  Eye,
  EyeOff,
  RefreshCw,
  SlidersHorizontal,
  Minus,
  ZoomIn,
  ZoomOut,
  Search,
} from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListTodo } from "lucide-react";

const CX = 400;
const CY = 300;
const SCALE_MIN = 0.25;
const SCALE_MAX = 2.4;

/** Imperative pan/zoom write for the CSS dot grid. Not React state — same path as the camera. */
function writeGraphDotGrid(
  el: HTMLElement | null,
  panX: number,
  panY: number,
  scale: number,
) {
  if (!el) return;
  const k = scale || 1;
  let spacing = GRAPH_GRID_BASE * k;
  while (spacing < GRAPH_GRID_MIN) spacing *= 2;
  const span = GRAPH_GRID_MIN;
  const alpha = spacing >= span * 2 ? 1 : Math.max(0, (spacing - span) / span);
  el.style.setProperty("--graph-grid-x", `${panX}px`);
  el.style.setProperty("--graph-grid-y", `${panY}px`);
  el.style.setProperty("--graph-grid-size", `${spacing}px`);
  el.style.setProperty("--graph-grid-alpha", String(alpha));
}

/** Sidebar project focus: fade the other boxes and ease the camera. Off the React frame path. */
const FOCUS_FADE_MS = 300;
const HOVER_FADE_MS = 180;
const HOVER_DELAY_MS = 150;
const HOVER_NAME_CHARS = 40;
const HOVER_DESC_CHARS = 120;

/** One line, clipped with an ellipsis. Never returns the uncut string when it is longer. */
function clipHoverText(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  return `${chars.slice(0, Math.max(0, max - 1)).join("").trimEnd()}…`;
}
const FOCUS_FADE_CSS = `opacity ${FOCUS_FADE_MS}ms cubic-bezier(0.33, 1, 0.68, 1)`;
const HIDE_SYSTEMS_CSS = `opacity ${SCENE_HIDE_MS}ms cubic-bezier(${SCENE_HIDE_BEZIER_X1}, ${SCENE_HIDE_BEZIER_Y1}, ${SCENE_HIDE_BEZIER_X2}, ${SCENE_HIDE_BEZIER_Y2})`;

function easeOutCubic(t: number) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function fitCameraToBounds(
  b: { minX: number; minY: number; maxX: number; maxY: number },
  w: number,
  h: number,
) {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const midX = (b.minX + b.maxX) / 2;
  const midY = (b.minY + b.maxY) / 2;
  const k = Math.min(
    SCALE_MAX,
    Math.max(SCALE_MIN, Math.min((w * 0.92) / bw, (h * 0.92) / bh)),
  );
  return { x: w / 2 - midX * k, y: h / 2 - midY * k, k };
}
/** Skip a node DOM write when position moved by this many px or less. */
const PAINT_POS_EPS = 0.01;
/** Keep the camera-moving flag this long after wheel / slider / pan / pinch ends. */
const CAMERA_MOVE_TAIL_MS = 150;
/** Swap to plain edges (and skip sim ticks) during camera moves only above this. */
const CAMERA_PLAIN_EDGES_MIN = 300;
/** Wheel zoom: scale *= exp(-normalizedDeltaPx * k). ~10% per 100px mouse notch. */
const ZOOM_WHEEL_K = 0.001;
/** Lerp toward the wheel zoom target each camera rAF frame. */
const ZOOM_EASE = 0.32;

/**
 * Convert wheel delta to pixels (deltaMode 0=px, 1=lines, 2=pages).
 * `deltaY || deltaX`: Shift+wheel is often deltaX-only on Linux/Windows,
 * and that path still zooms when depth is off.
 */
function wheelDeltaPx(e: { deltaX: number; deltaY: number; deltaMode: number }): number {
  const raw = e.deltaY || e.deltaX;
  if (e.deltaMode === 1) return raw * 16;
  if (e.deltaMode === 2) return raw * 800;
  return raw;
}

function killSelection() {
  const sel = window.getSelection?.();
  if (sel && sel.rangeCount) sel.removeAllRanges();
}

type DrawNode = {
  id: string;
  x: number;
  y: number;
  task: Task | null;
  group: TaskGroup | null;
  kind: "task" | "center" | "subgroup";
  label: string;
  badgeColor: string | null;
  /** Project tint for card background */
  projectTint: string | null;
  pinned: boolean;
};

type Edge = {
  from: string;
  to: string;
  kind?: "dep" | "utilize" | "mayUtilize";
};

function dedupe(nodes: DrawNode[]): DrawNode[] {
  const seen = new Set<string>();
  const out: DrawNode[] = [];
  for (const n of nodes) {
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    out.push(n);
  }
  return out;
}

/** Snap force / pin coords to ints (settle collapse). */
function snapInt(n: number) {
  return Math.round(n);
}


type PaintNode = {
  el: SVGGElement;
  id: string;
  lastX: number;
  lastY: number;
  lastTy: number;
  lastSc: number;
};

type PaintEdge = {
  line: SVGLineElement;
  grad: SVGLinearGradientElement | null;
  from: string;
  to: string;
};

type PaintRegion = {
  projectId: string;
  /** Blob `<path>` (group physics) or wrap `<rect>`. */
  frame: SVGPathElement | SVGRectElement;
  dot: SVGCircleElement | null;
  label: SVGTextElement | null;
};

type PaintCache = {
  svg: SVGSVGElement | null;
  nodes: PaintNode[];
  edges: PaintEdge[];
  regions: PaintRegion[];
};

function rebuildPaintCache(svg: SVGSVGElement | null): PaintCache {
  const cache: PaintCache = { svg, nodes: [], edges: [], regions: [] };
  if (!svg) return cache;
  const nodeGs = svg.querySelectorAll<SVGGElement>("g[data-nid]");
  for (let i = 0; i < nodeGs.length; i++) {
    const el = nodeGs[i];
    const id = el.dataset.nid;
    if (id) {
      cache.nodes.push({
        el,
        id,
        lastX: NaN,
        lastY: NaN,
        lastTy: NaN,
        lastSc: NaN,
      });
    }
  }
  const lines = svg.querySelectorAll<SVGLineElement>("line[data-from]");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const from = line.dataset.from;
    const to = line.dataset.to;
    if (!from || !to) continue;
    const gid = line.dataset.gid;
    const grad = gid
      ? (svg.querySelector(`#${CSS.escape(gid)}`) as SVGLinearGradientElement | null)
      : null;
    cache.edges.push({ line, grad, from, to });
  }
  const frames = svg.querySelectorAll<SVGPathElement | SVGRectElement>(
    "[data-region-frame]",
  );
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const projectId = frame.dataset.regionFrame;
    if (!projectId) continue;
    const g = frame.parentElement;
    cache.regions.push({
      projectId,
      frame,
      dot: g?.querySelector<SVGCircleElement>("[data-region-dot]") ?? null,
      label: g?.querySelector<SVGTextElement>("[data-region-label]") ?? null,
    });
  }
  return cache;
}

function paintForceSvg(
  cache: PaintCache,
  bodies: Map<string, ForceBody>,
  depthOf?: (id: string) => { scale: number; ty: number },
  blobs?: {
    projectOf: Map<string, string>;
    hw: number;
    hh: number;
    pad: number;
  } | null,
  rects?: SvgRectFrames | null,
): boolean {
  const moved = new Set<string>();
  const nodes = cache.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const item = nodes[i];
    const b = bodies.get(item.id);
    if (!b) continue;
    const depth = depthOf?.(item.id);
    const ty = depth?.ty ?? 0;
    const sc = depth?.scale ?? 1;
    if (
      Math.abs(item.lastX - b.x) <= PAINT_POS_EPS &&
      Math.abs(item.lastY - b.y) <= PAINT_POS_EPS &&
      item.lastTy === ty &&
      item.lastSc === sc
    ) {
      continue;
    }
    moved.add(item.id);
    item.lastX = b.x;
    item.lastY = b.y;
    item.lastTy = ty;
    item.lastSc = sc;
    if (sc !== 1) {
      item.el.setAttribute(
        "transform",
        `translate(${b.x - NODE_W / 2} ${b.y - NODE_H / 2 + ty}) scale(${sc})`,
      );
    } else {
      item.el.setAttribute(
        "transform",
        `translate(${b.x - NODE_W / 2} ${b.y - NODE_H / 2 + ty})`,
      );
    }
  }
  const edges = cache.edges;
  for (let i = 0; i < edges.length; i++) {
    const item = edges[i];
    if (!moved.has(item.from) && !moved.has(item.to)) continue;
    const a = bodies.get(item.from);
    const b = bodies.get(item.to);
    if (!a || !b) continue;
    const va = depthVisualRect(a.x, a.y, depthOf?.(item.from));
    const vb = depthVisualRect(b.x, b.y, depthOf?.(item.to));
    const start = rectEdge(
      { x: vb.cx, y: vb.cy },
      { x: va.cx, y: va.cy },
      va.hw,
      va.hh,
    );
    const end = rectEdge(
      { x: va.cx, y: va.cy },
      { x: vb.cx, y: vb.cy },
      vb.hw,
      vb.hh,
    );
    item.line.setAttribute("x1", String(start.x));
    item.line.setAttribute("y1", String(start.y));
    item.line.setAttribute("x2", String(end.x));
    item.line.setAttribute("y2", String(end.y));
    if (item.grad) {
      item.grad.setAttribute("x1", String(start.x));
      item.grad.setAttribute("y1", String(start.y));
      item.grad.setAttribute("x2", String(end.x));
      item.grad.setAttribute("y2", String(end.y));
    }
  }
  const framesMoving = rects ? paintSvgRectFrames(cache, bodies, rects) : false;
  if (!blobs || !cache.regions.length || moved.size === 0) return framesMoving;
  const byProject = new Map<string, { x: number; y: number }[]>();
  for (const b of bodies.values()) {
    const pid = blobs.projectOf.get(b.id);
    if (!pid) continue;
    let pts = byProject.get(pid);
    if (!pts) {
      pts = [];
      byProject.set(pid, pts);
    }
    pts.push(b);
  }
  for (let i = 0; i < cache.regions.length; i++) {
    const r = cache.regions[i];
    const members = byProject.get(r.projectId);
    if (!members?.length) {
      r.frame.setAttribute("d", "");
      continue;
    }
    const blob = blobFromMembers(members, blobs.hw, blobs.hh, blobs.pad);
    if (!blob) {
      r.frame.setAttribute("d", "");
      continue;
    }
    r.frame.setAttribute("d", blob.d);
    if (r.dot) {
      r.dot.setAttribute("cx", String(blob.minX + 14));
      r.dot.setAttribute("cy", String(blob.minY + 16));
    }
    if (r.label) {
      r.label.setAttribute("x", String(blob.minX + 24));
      r.label.setAttribute("y", String(blob.minY + 20));
    }
  }
  return framesMoving;
}

/** Eased wrap frames for the SVG fallback (mirrors the canvas renderer). */
type SvgRectFrames = {
  projectOf: Map<string, string>;
  frames: Map<string, EasedFrame>;
  seen: Set<string>;
  /** rAF/perf time of the last paint that was still easing; 0 when idle. */
  last: number;
  now: number;
};

/** Wrap each `<rect>` frame around its members (grow now, ease shrink). True while any still moves. */
function paintSvgRectFrames(
  cache: PaintCache,
  bodies: Map<string, ForceBody>,
  st: SvgRectFrames,
): boolean {
  if (!cache.regions.length) return false;
  updateFrameTargets(bodies, st.projectOf, NODE_W / 2, NODE_H / 2, st.frames, st.seen);
  const dt = graphEaseDt(st.now, st.last);
  let moving = false;
  for (let i = 0; i < cache.regions.length; i++) {
    const r = cache.regions[i];
    if (r.frame.tagName.toLowerCase() !== "rect") continue;
    const f = st.frames.get(r.projectId);
    if (!f) continue;
    if (!easeFrame(f, dt)) moving = true;
    const c = f.cur;
    r.frame.setAttribute("x", String(c.minX));
    r.frame.setAttribute("y", String(c.minY));
    r.frame.setAttribute("width", String(c.maxX - c.minX));
    r.frame.setAttribute("height", String(c.maxY - c.minY));
    if (r.dot) {
      r.dot.setAttribute("cx", String(c.minX + 14));
      r.dot.setAttribute("cy", String(c.minY + 16));
    }
    if (r.label) {
      r.label.setAttribute("x", String(c.minX + 24));
      r.label.setAttribute("y", String(c.minY + 20));
    }
  }
  st.last = moving ? st.now : 0;
  return moving;
}

/** Swap edge stroke/markers without remounting (React remounts lag on wheel notches). */
function setPaintEdgesPlain(cache: PaintCache, plain: boolean) {
  const edges = cache.edges;
  for (let i = 0; i < edges.length; i++) {
    const line = edges[i].line;
    if (plain) {
      line.setAttribute(
        "stroke",
        line.dataset.plainStroke || "var(--app-accent)",
      );
      line.removeAttribute("marker-end");
    } else {
      const stroke = line.dataset.fullStroke;
      const marker = line.dataset.fullMarker;
      if (stroke) line.setAttribute("stroke", stroke);
      if (marker) line.setAttribute("marker-end", marker);
    }
  }
}

/** Fit the camera to the packed column, not the gapped layout the nodes still occupy. */
function packedFitNodes(
  nodes: DrawNode[],
  projects: { id: string }[],
): { x: number; y: number }[] {
  if (projects.length < 2) return nodes;
  const projectOf = new Map<string, string>();
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const pid = n.task?.projectId ?? n.group?.projectId;
    if (pid) projectOf.set(n.id, pid);
  }
  const order = projects.map((p) => p.id);
  const boxes = boxesInOrder(nodes, projectOf, order, NODE_W / 2, NODE_H / 2);
  if (boxes.length < 2) return nodes;
  const shifts = columnPackTargets(boxes, boxes[0].minX, boxes[0].minY);
  return nodes.map((n) => {
    const s = shifts.get(projectOf.get(n.id) ?? "");
    return { x: n.x + (s?.x ?? 0), y: n.y + (s?.y ?? 0) };
  });
}

function nodesWorldBounds(nodes: { x: number; y: number }[], pad: number) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x - NODE_W / 2);
    minY = Math.min(minY, n.y - NODE_H / 2);
    maxX = Math.max(maxX, n.x + NODE_W / 2);
    maxY = Math.max(maxY, n.y + NODE_H / 2);
  }
  if (!Number.isFinite(minX)) {
    return { minX: CX - pad, minY: CY - pad, maxX: CX + pad, maxY: CY + pad };
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function seedEgo(
  center: Task,
  deps: Task[],
  dependents: Task[],
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  out.set(center.id, { x: CX, y: CY });
  const col = 220;
  deps.forEach((t, i) => {
    const n = deps.length;
    out.set(t.id, {
      x: CX - col,
      y: CY + (i - (n - 1) / 2) * 70,
    });
  });
  dependents.forEach((t, i) => {
    const n = dependents.length;
    out.set(t.id, {
      x: CX + col,
      y: CY + (i - (n - 1) / 2) * 70,
    });
  });
  return out;
}

const REGION_FRAME_PAD = 48;
const REGION_LABEL_H = 24;

function computeRegionsFromPositions(
  positions: Map<string, { x: number; y: number }>,
  taskProjectMap: Map<string, string>,
  projects: { id: string }[],
): ProjectRegion[] {
  const byProject = new Map<string, { x: number; y: number }[]>();
  for (const [id, p] of positions) {
    const pid = taskProjectMap.get(id);
    if (!pid) continue;
    if (!byProject.has(pid)) byProject.set(pid, []);
    byProject.get(pid)!.push(p);
  }
  const regions: ProjectRegion[] = [];
  for (const p of projects) {
    const pts = byProject.get(p.id);
    if (!pts?.length) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of pts) {
      minX = Math.min(minX, pt.x - NODE_W / 2);
      maxX = Math.max(maxX, pt.x + NODE_W / 2);
      minY = Math.min(minY, pt.y - NODE_H / 2);
      maxY = Math.max(maxY, pt.y + NODE_H / 2);
    }
    regions.push({
      projectId: p.id,
      minX: minX - REGION_FRAME_PAD,
      minY: minY - REGION_FRAME_PAD - REGION_LABEL_H,
      maxX: maxX + REGION_FRAME_PAD,
      maxY: maxY + REGION_FRAME_PAD,
    });
  }
  return regions;
}

const RENDERER_STORAGE_KEY = "projentic.renderer";
const PIN_UNLOCK_TITLE = "Unlock — let forces move this node";
const GLASS_CARD_FILL =
  "color-mix(in oklab, var(--app-card, #151820) var(--app-glass, 40%), transparent)";
const VIVID_CARD = "var(--app-card, #161618)";
const VIVID_TINT_BASE = "#0B0B0C";

/** Paper cards stay opaque. Mixing with transparent black turns cream into gray. */
const PAPER_CARD = "#F4F2ED";
const PAPER_REGION = "rgba(231, 225, 212, 0.28)";
const PAPER_RULE = "#D2CFC6";
const PAPER_INK = "#1F2420";
const PAPER_EDGE = "#8A6840";

function graphCardFill(paper: boolean, vivid = false): string {
  if (paper) return PAPER_CARD;
  if (vivid) return VIVID_CARD;
  return GLASS_CARD_FILL;
}

/** Soft wash of a group's sidebar shade on the nodes the group focus leaves lit. */
function groupFocusCardFill(
  shade: string,
  paper: boolean,
  faded: boolean,
  cardFill: string,
  vivid = false,
): string {
  if (vivid && !paper) {
    const mix = faded ? "14%" : "16%";
    return `color-mix(in oklab, ${shade} ${mix}, ${VIVID_TINT_BASE})`;
  }
  const mix = paper ? (faded ? "10%" : "16%") : faded ? "14%" : "24%";
  return `color-mix(in oklab, ${shade} ${mix}, ${cardFill})`;
}

function projectCardTintFill(
  tint: string,
  faded: boolean,
  paper: boolean,
  vivid: boolean,
  cardFill: string,
): string {
  if (paper) return cardFill;
  if (vivid) {
    const mix = faded ? "14%" : "16%";
    return `color-mix(in oklab, ${tint} ${mix}, ${VIVID_TINT_BASE})`;
  }
  const mix = faded ? "12%" : "22%";
  return `color-mix(in oklab, ${tint} ${mix}, ${cardFill})`;
}

function graphRegionFill(paper: boolean, vivid = false): string {
  if (paper) return PAPER_REGION;
  if (vivid) return "color-mix(in oklab, var(--app-card, #161618) 72%, transparent)";
  return GLASS_CARD_FILL;
}

function readUseSvgRenderer(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(RENDERER_STORAGE_KEY) === "svg";
  } catch {
    return false;
  }
}

function fitGraphLabel(label: string, weight: number, fontFamily: string): string {
  return middleEllipsis(
    label,
    LABEL_MAX_WIDTH,
    measureWithFont(`${weight} 12px ${fontFamily}`),
  );
}

type SceneBuildInput = {
  visibleNodes: DrawNode[];
  /** Same-project plus cross-project, already group-visibility filtered. */
  allVisibleEdges: Edge[];
  nodeById: Map<string, DrawNode>;
  fadedIds: Set<string>;
  selectedSet: Set<string>;
  hasSel: boolean;
  findId: string | null;
  depthActive: boolean;
  depthOpacityOf: (task: Task | null | undefined) => number;
  cardLayers: Map<string, number>;
  graphViewLayer: number;
  edgeStyle: { width: number; fade: number; groupColor: boolean };
  layeredAllMode: boolean;
  groupPhysics: boolean;
  projectRegions: ProjectRegion[];
  layerProjects: { id: string; name: string }[];
  tintByProjectId: Map<string, string>;
  taskProjectMap: Map<string, string>;
  /** Light studio sheet. Fills stay opaque so they don't gray out. */
  paper: boolean;
  /** Ink + Vivid dark: near-black cards, saturated tints over black. */
  vivid: boolean;
  /** Project box the camera is focused on. Null shows every box. */
  focusProjectId: string | null;
  /** Task group whose nodes stay lit. Null shows every group (subject to project focus). */
  focusGroupId: string | null;
  /** Display-ready shade of the focused group. Null leaves card fills alone. */
  focusGroupShade: string | null;
  groupSubtree: Set<string> | null;
  /** Current animated veil for a project (1 when unset). Read from a ref, not React state. */
  veilOf: (projectId: string | null) => number;
  /** Current animated veil for a node. Group focus varies inside one project. */
  nodeOpacityOf: (id: string, projectId: string | null) => number;
};

function buildCanvasScene(input: SceneBuildInput): GraphScene {
  const outside =
    input.layeredAllMode
      ? outsideLinkCounts(input.allVisibleEdges, input.taskProjectMap)
      : null;
  const nodes: SceneNode[] = [];
  for (const n of input.visibleNodes) {
    const isCenter = n.kind === "center";
    const isSub = n.kind === "subgroup";
    const depthOp = input.depthOpacityOf(n.task);
    const cardLayer =
      input.depthActive && n.task
        ? (input.cardLayers.get(n.task.id) ?? 0)
        : 0;
    const depth = input.depthActive
      ? depthTransform(cardLayer)
      : { scale: 1, ty: 0 };
    const faded = !!(n.task && input.fadedIds.has(n.task.id));
    const done = n.task?.status === "completed";
    const nodeSel = !!(n.task && input.selectedSet.has(n.task.id));
    const onFocusFloor =
      input.depthActive && !!n.task && cardLayer === input.graphViewLayer;
    const nodeOpacity = onFocusFloor
      ? 1
      : Math.min(faded ? 0.72 : 1, depthOp);
    const pid = n.task?.projectId ?? n.group?.projectId ?? null;
    const gid = n.task?.groupId ?? n.group?.id ?? "";
    const veil = input.nodeOpacityOf(n.id, pid);
    const inGroupFocus =
      !input.focusGroupId || input.groupSubtree?.has(gid) === true;
    const cardFill = graphCardFill(input.paper, input.vivid);
    const shadeOn =
      !!input.focusGroupId &&
      !!input.focusGroupShade &&
      input.groupSubtree?.has(gid) === true;
    const fillCss = shadeOn
      ? groupFocusCardFill(
          input.focusGroupShade!,
          input.paper,
          faded,
          cardFill,
          input.vivid,
        )
      : !input.paper && n.projectTint
        ? projectCardTintFill(
            n.projectTint,
            faded,
            input.paper,
            input.vivid,
            cardFill,
          )
        : cardFill;
    const strokeCss = input.paper
      ? nodeSel || input.findId === n.id
        ? PAPER_EDGE
        : PAPER_RULE
      : nodeSel || input.findId === n.id
        ? "var(--app-accent)"
        : onFocusFloor
          ? "color-mix(in oklab, var(--app-accent) 40%, var(--app-border, #2a2e38))"
          : isSub
            ? (n.badgeColor ?? "var(--app-accent)")
            : isCenter
              ? "color-mix(in oklab, var(--app-accent) 55%, transparent)"
              : "var(--app-border, #2a2e38)";
    const strokeWidth =
      nodeSel || input.findId === n.id
        ? 1.8
        : isCenter || isSub
          ? 1.8
          : onFocusFloor
            ? 1.4
            : 1.25;
    const labelCss = input.paper
      ? done
        ? "#8A8680"
        : PAPER_INK
      : faded
        ? "color-mix(in oklab, var(--app-fg, #e8eaed) 52%, transparent)"
        : done
          ? "color-mix(in oklab, var(--app-fg, #e8eaed) 28%, transparent)"
          : "var(--app-fg, #e8eaed)";
    nodes.push({
      id: n.id,
      kind: n.kind,
      label: n.label,
      badgeColor: n.badgeColor,
      projectTint: n.projectTint,
      pinned: n.pinned,
      done,
      faded,
      selected: nodeSel,
      found: input.findId === n.id,
      layer: cardLayer,
      depthOp,
      depthScale: depth.scale,
      depthTy: depth.ty,
      clickable:
        inGroupFocus &&
        (input.focusProjectId == null || !pid || pid === input.focusProjectId) &&
        (!input.depthActive || depthOp >= 0.15),
      fill: resolveColor(fillCss),
      strokeColor: resolveColor(strokeCss),
      strokeWidth,
      rectOpacity: nodeOpacity,
      groupOpacity: veil,
      badgeFill: n.badgeColor ?? "#6b7280",
      labelFill: resolveColor(labelCss),
      labelSize: 12,
      labelWeight: isSub ? 600 : 500,
      labelStrike: done,
      pinFill: resolveColor("var(--app-accent)"),
      pinHitFill: resolveColor(
        "color-mix(in oklab, var(--app-card, #151820) 1%, transparent)",
      ),
      outsideLinks: outside?.get(n.id) ?? 0,
    });
  }

  const edges: SceneEdge[] = [];
  for (const e of input.allVisibleEdges) {
    if (
      !sceneEdgeVisible(
        e.from,
        e.to,
        input.taskProjectMap,
        input.selectedSet,
        input.findId,
        input.layeredAllMode,
      )
    ) {
      continue;
    }
    const a = input.nodeById.get(e.from);
    const b = input.nodeById.get(e.to);
    if (!a || !b) continue;
    const depthA = input.depthOpacityOf(a.task);
    const depthB = input.depthOpacityOf(b.task);
    if (input.depthActive && (depthA <= 0 || depthB <= 0)) continue;
    const depthOp = Math.min(depthA, depthB);
    const edgeFaded =
      !!(a.task && input.fadedIds.has(a.task.id)) ||
      !!(b.task && input.fadedIds.has(b.task.id));
    const leaving = input.hasSel && input.selectedSet.has(e.from);
    const arriving = input.hasSel && input.selectedSet.has(e.to);
    const baseColor =
      input.edgeStyle.groupColor && a.badgeColor
        ? a.badgeColor
        : input.paper
          ? PAPER_EDGE
          : "var(--app-accent)";
    const outShadeCss = input.paper
      ? baseColor
      : `color-mix(in oklab, ${baseColor} 55%, white)`;
    const inShadeCss = baseColor;
    const fadeEnd = Math.max(0, Math.min(100, input.edgeStyle.fade));
    const baseW = 0.7 + (input.edgeStyle.width / 100) * 3.6;
    const width =
      e.kind === "mayUtilize"
        ? baseW * 0.7
        : e.kind === "utilize"
          ? baseW * 0.85
          : baseW;
    const otherStrokeCss = input.paper
      ? "#C4B49A"
      : "color-mix(in oklab, var(--app-accent) 28%, transparent)";
    const solidStrokeCss = input.hasSel
      ? leaving
        ? outShadeCss
        : arriving
          ? inShadeCss
          : otherStrokeCss
      : baseColor;
    const inShade = resolveColor(inShadeCss);
    const outShade = resolveColor(outShadeCss);
    const mode = input.hasSel
      ? leaving
        ? "leaving"
        : arriving
          ? "arriving"
          : "other"
      : "plain";
    const opacity = Math.min(
      depthOp,
      edgeFaded
        ? 0.28
        : input.hasSel && !leaving && !arriving
          ? 0.35
          : e.kind === "mayUtilize"
            ? 0.7
            : e.kind === "utilize"
              ? 0.85
              : 0.95,
    );
    const edgeVeil = Math.min(
      input.nodeOpacityOf(e.from, input.taskProjectMap.get(e.from) ?? null),
      input.nodeOpacityOf(e.to, input.taskProjectMap.get(e.to) ?? null),
    );
    edges.push({
      from: e.from,
      to: e.to,
      kind: e.kind,
      baseColor: resolveColor(baseColor),
      inShade,
      outShade,
      fadeEnd,
      width,
      mode,
      faded: edgeFaded,
      depthOp,
      opacity,
      groupOpacity: edgeVeil,
      dash: e.kind === "mayUtilize" ? [7, 5] : null,
      arrowFill: resolveColor(
        input.hasSel ? (leaving ? outShadeCss : inShadeCss) : outShadeCss,
      ),
      solidStroke: resolveColor(solidStrokeCss),
    });
  }

  const regions: SceneRegion[] = [];
  if (input.layeredAllMode) {
    for (const r of input.projectRegions) {
      const project = input.layerProjects.find((p) => p.id === r.projectId);
      const tint = input.tintByProjectId.get(r.projectId);
      const strokeCss = tint ?? "var(--app-border, #2a2e38)";
      const memberIds: string[] = [];
      for (const [id, pid] of input.taskProjectMap) {
        if (pid === r.projectId) memberIds.push(id);
      }
      const rec: SceneRegion & { memberIds?: string[] } = {
        projectId: r.projectId,
        minX: r.minX,
        minY: r.minY,
        maxX: r.maxX,
        maxY: r.maxY,
        tint: tint ?? null,
        name: project?.name ?? "System",
        shape: input.groupPhysics ? "blob" : "rect",
        fill: resolveColor(graphRegionFill(input.paper, input.vivid)),
        stroke: resolveColor(input.paper ? PAPER_RULE : strokeCss),
        strokeWidth: input.paper ? 1 : 1.5,
        opacity: input.paper ? 1 : 0.85,
        groupOpacity: input.veilOf(r.projectId),
        rx: 12,
        dotFill: resolveColor(tint ?? "var(--app-accent)"),
        labelFill: resolveColor(
          input.paper
            ? PAPER_INK
            : "color-mix(in oklab, var(--app-fg, #e8eaed) 72%, transparent)",
        ),
        labelSize: 11,
        labelWeight: 600,
        memberIds,
      };
      regions.push(rec);
    }
  }

  return { nodes, edges, regions };
}

function positionsForPaint(
  bodies: Map<string, ForceBody>,
  nodes: DrawNode[],
): Map<string, ForceBody> {
  if (bodies.size > 0) return bodies;
  const m = new Map<string, ForceBody>();
  for (const n of nodes) {
    m.set(n.id, { id: n.id, x: n.x, y: n.y, vx: 0, vy: 0 });
  }
  return m;
}

export function GraphView({ active = true }: { active?: boolean }) {
  const paintId = useId().replace(/:/g, "");
  const focusedProjectId = useGraphFocus();
  const focusedGroupId = useGraphGroupFocus();
  const projectId = useStore((s) => s.activeProjectId);
  const layerProjects = useOnLayerProjects();
  const allProjects = useStore((s) => s.projects);
  const layerFolders = useStore((s) => s.layerFolders ?? []);
  const allTasks = useLayerTasks();
  const groups = useLayerGroups();
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const groupSubtree = useMemo(
    () => (focusedGroupId ? groupSubtreeIds(groups, focusedGroupId) : null),
    [groups, focusedGroupId],
  );
  const groupSubtreeRef = useRef<Set<string> | null>(null);
  groupSubtreeRef.current = groupSubtree;
  const focusedGroupProjectId = focusedGroupId
    ? (groups.find((g) => g.id === focusedGroupId)?.projectId ?? null)
    : null;
  const selectTask = useStore((s) => s.selectTask);
  const selectTasks = useStore((s) => s.selectTasks);
  const toggleTaskSelection = useStore((s) => s.toggleTaskSelection);
  const clearTaskSelection = useStore((s) => s.clearTaskSelection);
  const selectedId = useStore((s) => s.selectedTaskId);
  const selectedTaskIds = useStore((s) => s.selectedTaskIds);
  const selectedSet = useMemo(() => new Set(selectedTaskIds), [selectedTaskIds]);
  const hasSel = selectedSet.size > 0;
  const setTaskGraphPos = useStore((s) => s.setTaskGraphPos);
  const setGroupGraphPos = useStore((s) => s.setGroupGraphPos);
  const updateTask = useStore((s) => s.updateTask);
  const updateGroup = useStore((s) => s.updateGroup);
  const scopeGroupId = useStore((s) => s.graphScopeGroupId);
  const egoTaskId = useStore((s) => s.graphEgoTaskId);
  const setEgoTaskId = useStore((s) => s.setGraphEgoTaskId);
  const openEditOutline = useStore((s) => s.openEditOutline);
  const graphLayout = useStore((s) => s.settings.graphLayout ?? "force");
  const graphGrow = useStore((s) => s.settings.graphGrow ?? "right");
  const lockOnMove = useStore((s) => s.settings.graphLockOnMove ?? false);
  const groupPhysics = useStore(
    (s) => s.settings.graphGroupPhysics ?? DEFAULT_GROUP_PHYSICS,
  );
  const graphViewLayer = useStore((s) => s.settings.graphViewLayer ?? 0);
  const graphDepthReachBack = useStore(
    (s) => s.settings.graphDepthReachBack ?? DEPTH_REACH_BACK,
  );
  const graphDepthReachAhead = useStore(
    (s) => s.settings.graphDepthReachAhead ?? DEPTH_REACH_AHEAD,
  );
  const updateSettings = useStore((s) => s.updateSettings);
  const isForce = graphLayout === "force";
  const growRef = useRef<ForceGrowDir>(graphGrow);
  growRef.current = graphGrow;
  const lockOnMoveRef = useRef(lockOnMove);
  lockOnMoveRef.current = lockOnMove;
  const groupPhysicsRef = useRef(groupPhysics);
  groupPhysicsRef.current = groupPhysics;
  const groupPullRef = useRef(
    normalizeGroupPull(
      useStore.getState().settings.graphGroupPull ?? DEFAULT_GROUP_PULL,
    ),
  );
  const [pinRev, setPinRev] = useState(0);
  const [reachTip, setReachTip] = useState<ReactNode>(null);
  const reachTipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashReachTip = (
    backDesired: number,
    backMax: number,
    aheadDesired: number,
    aheadMax: number,
  ) => {
    const backCut = Math.max(0, backDesired - backMax);
    const aheadCut = Math.max(0, aheadDesired - aheadMax);
    setReachTip(
      <>
        ↑<span className="font-bold">{backDesired}</span>
        {backCut > 0 && <span className="text-red-500">−{backCut}</span>}
        {"  "}
        ↓<span className="font-bold">{aheadDesired}</span>
        {aheadCut > 0 && <span className="text-red-500">−{aheadCut}</span>}
      </>,
    );
    if (reachTipTimer.current) clearTimeout(reachTipTimer.current);
    reachTipTimer.current = setTimeout(() => setReachTip(null), 900);
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const [useSvgRenderer] = useState(readUseSvgRenderer);
  const graphFontFamily = useSvgRenderer ? resolveTheme().font : "";

  const rendererRef = useRef<CanvasGraphRenderer | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const edgeCountRef = useRef(0);
  const containerRectRef = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const refreshContainerRect = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    containerRectRef.current = {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    };
  }, []);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const panRef = useRef({ x: 0, y: 0 });
  const focusedProjectIdRef = useRef<string | null>(focusedProjectId);
  focusedProjectIdRef.current = focusedProjectId;
  const focusedGroupIdRef = useRef<string | null>(focusedGroupId);
  focusedGroupIdRef.current = focusedGroupId;
  /** Animated per-project veil. The rAF writes this; React only sees the target. */
  const focusOpacityRef = useRef(new Map<string, number>());
  /** Animated per-node veil while a task group is focused. */
  const nodeFocusOpacityRef = useRef(new Map<string, number>());
  const hideHoverRef = useRef<() => void>(() => {});
  const syncHoverRef = useRef<() => void>(() => {});
  const focusEaseRef = useRef<{
    raf: number;
    token: object;
    groupId: string | null;
    projectId: string | null;
    camera: boolean;
    t0: number;
    started: number;
    dur: number;
    camFrom: { x: number; y: number; k: number };
    camTo: { x: number; y: number; k: number };
    veil: { id: string; from: number; to: number }[];
    nodeVeil: { id: string; from: number; to: number }[];
    /** Process hop: drawn nodes the camera keeps centered while they settle. */
    followIds: string[] | null;
    /** Painted-card offset for each follow id (depth layers). */
    followOffsets: { x: number; y: number }[] | null;
    /** Fade and zoom finished; only the follow is still running. */
    settled: boolean;
    /** Follow frames in a row where the camera did not need to move. */
    still: number;
  } | null>(null);
  const startGraphFocusEaseRef = useRef<
    (groupId: string | null, projectId: string | null) => object
  >(() => ({}));
  /** Camera-only ease for the hopper (no React setState in rAF). */
  const hopperCamRef = useRef<{
    raf: number;
    t0: number;
    started: number;
    dur: number;
    from: { x: number; y: number; k: number };
    to: { x: number; y: number; k: number };
  } | null>(null);
  const releaseFocusCameraRef = useRef(() => {});
  const canvasSceneRef = useRef<GraphScene | null>(null);
  const focusFadeCss = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "none"
      : FOCUS_FADE_CSS,
  );
  const panTargetRef = useRef<{ x: number; y: number } | null>(null);
  const panReleasedRef = useRef(false);
  const panEaseLastTRef = useRef(0);
  const panEaseRafRef = useRef(0);
  const scaleRef = useRef(1);
  const cameraGRef = useRef<SVGGElement | null>(null);
  const graphGridRef = useRef<HTMLDivElement | null>(null);
  const zoomSliderRef = useRef<HTMLInputElement | null>(null);
  const cameraRafRef = useRef(0);
  const zoomTargetRef = useRef<number | null>(null);
  const zoomAnchorRef = useRef<{ x: number; y: number } | null>(null);
  /**
   * Shared "camera is moving" flag — ref only (no React setState).
   * Wheel zoom, zoom slider/buttons, pan, and pinch set it for the gesture
   * plus CAMERA_MOVE_TAIL_MS after it ends. On graphs with more than
   * CAMERA_PLAIN_EDGES_MIN edges, the force loop skips tick+paint while it
   * is set (then resumes from the same bodies) and edges drop to plain
   * solid strokes (no gradients or arrow markers). Small graphs keep the
   * sim ticking — the camera is only a <g> transform, so pausing would
   * freeze then jump after pan/zoom.
   */
  const cameraGesturingRef = useRef(false);
  const gestureEndTimerRef = useRef(0);
  const beginCameraGesture = useCallback(() => {
    hideHoverRef.current();
    if (cameraGesturingRef.current) return;
    refreshContainerRect();
    cameraGesturingRef.current = true;
    const n = useSvgRenderer
      ? paintCacheRef.current.edges.length
      : edgeCountRef.current;
    if (useSvgRenderer && n > CAMERA_PLAIN_EDGES_MIN) {
      setPaintEdgesPlain(paintCacheRef.current, true);
    }
  }, [refreshContainerRect, useSvgRenderer]);
  const endCameraGestureSoon = useCallback((ms = CAMERA_MOVE_TAIL_MS) => {
    if (gestureEndTimerRef.current) clearTimeout(gestureEndTimerRef.current);
    gestureEndTimerRef.current = window.setTimeout(() => {
      gestureEndTimerRef.current = 0;
      cameraGesturingRef.current = false;
      if (useSvgRenderer) setPaintEdgesPlain(paintCacheRef.current, false);
    }, ms);
  }, [useSvgRenderer]);
  /** Discrete zoom (wheel / slider / buttons): hold the flag through the move plus tail. */
  const markCameraMoving = useCallback(() => {
    beginCameraGesture();
    endCameraGestureSoon();
  }, [beginCameraGesture, endCameraGestureSoon]);
  const writeCameraDom = useCallback(() => {
    const p = panRef.current;
    const sc = scaleRef.current;
    if (useSvgRenderer) {
      const g = cameraGRef.current;
      // Attribute transform stays correct on WebKitGTK; will-change is on the <g>.
      if (g) g.setAttribute("transform", `translate(${p.x} ${p.y}) scale(${sc})`);
    } else {
      rendererRef.current?.setCamera({ x: p.x, y: p.y, k: sc });
    }
    writeGraphDotGrid(graphGridRef.current, p.x, p.y, sc);
    syncHoverRef.current();
    const sl = zoomSliderRef.current;
    if (sl) sl.value = String(sc);
  }, [useSvgRenderer]);
  const onLookChange = useCallback(() => {
    writeCameraDom();
    rendererRef.current?.invalidate();
  }, [writeCameraDom]);
  /** Zoom-about-point on the displayed pan and the pan ease target so they do not fight. */
  const applyZoomAboutToPan = useCallback(
    (origin: { x: number; y: number }, prev: number, next: number) => {
      if (Math.abs(next - prev) <= 1e-12) return;
      panRef.current = panZoomAboutPoint(panRef.current, origin, prev, next);
      const pt = panTargetRef.current;
      if (pt) {
        const n = panZoomAboutPoint(pt, origin, prev, next);
        pt.x = n.x;
        pt.y = n.y;
      }
    },
    [],
  );
  /** Step displayed scale toward the wheel target, keeping the cursor world-point fixed. */
  const applyZoomTowardTarget = useCallback((instant: boolean) => {
    const target = zoomTargetRef.current;
    if (target == null) return;
    const prev = scaleRef.current || 1;
    const eased = instant ? target : prev + (target - prev) * ZOOM_EASE;
    const arrived = instant || Math.abs(target - eased) < 1e-4;
    const s = arrived ? target : eased;
    const origin = zoomAnchorRef.current;
    if (origin) applyZoomAboutToPan(origin, prev, s);
    scaleRef.current = s;
    if (arrived) {
      zoomTargetRef.current = null;
      zoomAnchorRef.current = null;
    }
  }, [applyZoomAboutToPan]);
  /** Immediate camera write (layout / fit / gesture end). */
  const flushCamera = useCallback(() => {
    if (cameraRafRef.current) {
      cancelAnimationFrame(cameraRafRef.current);
      cameraRafRef.current = 0;
    }
    applyZoomTowardTarget(true);
    writeCameraDom();
  }, [applyZoomTowardTarget, writeCameraDom]);
  /** rAF-coalesced camera write; keeps easing wheel zoom across a few frames. */
  const applyCamera = useCallback(() => {
    if (cameraRafRef.current) return;
    const tick = () => {
      applyZoomTowardTarget(false);
      writeCameraDom();
      if (zoomTargetRef.current != null) {
        cameraRafRef.current = requestAnimationFrame(tick);
      } else {
        cameraRafRef.current = 0;
      }
    };
    cameraRafRef.current = requestAnimationFrame(tick);
  }, [applyZoomTowardTarget, writeCameraDom]);
  const finishReleasedPanRef = useRef<() => void>(() => {});
  finishReleasedPanRef.current = () => {
    panTargetRef.current = null;
    panReleasedRef.current = false;
    panEaseLastTRef.current = 0;
    if (panEaseRafRef.current) {
      cancelAnimationFrame(panEaseRafRef.current);
      panEaseRafRef.current = 0;
    }
    flushCamera();
    if (cameraGesturingRef.current) endCameraGestureSoon();
  };
  const ensurePanEaseRaf = useCallback(() => {
    if (panEaseRafRef.current) return;
    const tick = (now: number) => {
      const target = panTargetRef.current;
      if (!target) {
        panEaseRafRef.current = 0;
        return;
      }
      const dt = graphEaseDt(now, panEaseLastTRef.current);
      panEaseLastTRef.current = now;
      const settled = easeToward(panRef.current, target, dt);
      applyCamera();
      if (settled) {
        if (panReleasedRef.current) {
          finishReleasedPanRef.current();
          return;
        }
        panEaseRafRef.current = 0;
        panEaseLastTRef.current = 0;
        return;
      }
      panEaseRafRef.current = requestAnimationFrame(tick);
    };
    panEaseRafRef.current = requestAnimationFrame(tick);
  }, [applyCamera]);
  useEffect(
    () => () => {
      if (cameraRafRef.current) cancelAnimationFrame(cameraRafRef.current);
      if (panEaseRafRef.current) cancelAnimationFrame(panEaseRafRef.current);
      if (dragEaseRafRef.current) cancelAnimationFrame(dragEaseRafRef.current);
      if (svgFrameRafRef.current) cancelAnimationFrame(svgFrameRafRef.current);
      if (hopperCamRef.current?.raf) cancelAnimationFrame(hopperCamRef.current.raf);
      if (gestureEndTimerRef.current) clearTimeout(gestureEndTimerRef.current);
    },
    [],
  );
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    dist: number;
    scale: number;
    panX: number;
    panY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const dragPan = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
    lastX: number;
    lastY: number;
  } | null>(null);
  const dragNode = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    startShiftX: number;
    startShiftY: number;
    moved: boolean;
    wasPinned: boolean;
    targetX: number;
    targetY: number;
    released: boolean;
  } | null>(null);
  const dragEaseLastTRef = useRef(0);
  const dragEaseRafRef = useRef(0);
  const simRafRef = useRef(0);
  const marqueeRef = useRef<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    base: string[];
    hit: Set<string>;
    seedId: string | null;
    moved: boolean;
  } | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const selectedIdsRef = useRef(selectedTaskIds);
  selectedIdsRef.current = selectedTaskIds;
  const [livePos, setLivePos] = useState<Map<string, { x: number; y: number }>>(
    new Map(),
  );
  const settledKey = useRef("");
  const [layoutTick, setLayoutTick] = useState(0);
  const [altHeld, setAltHeld] = useState(false);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [shiftHeld, setShiftHeld] = useState(false);
  // Sync refs for wheel routing — e.altKey can stick on Windows after Alt+scroll.
  const altHeldRef = useRef(false);
  const ctrlHeldRef = useRef(false);
  const shiftHeldRef = useRef(false);
  const [allNodesPos, setAllNodesPos] = useState<
    Map<string, { x: number; y: number }>
  >(() => new Map());
  const [allLayoutGen, setAllLayoutGen] = useState(0);
  const bodiesRef = useRef(new Map<string, ForceBody>());
  const pinnedRef = useRef(new Set<string>());
  const scratchRef = useRef(createForceScratch());
  const svgRef = useRef<SVGSVGElement | null>(null);
  const sepScratchRef = useRef(createSeparationScratch());
  const packRef = useRef<PackState>(createPackState());
  const visualRef = useRef(new Map<string, ForceBody>());
  const packProjectOfRef = useRef(new Map<string, string>());
  const packOrderRef = useRef<string[]>([]);
  const syncPackProjectOf = () => {
    const m = packProjectOfRef.current;
    m.clear();
    for (const [id, pid] of taskProjectMapRef.current) m.set(id, pid);
    const subs = sceneSubgroupsRef.current;
    for (let i = 0; i < subs.length; i++) {
      m.set(`g:${subs[i].id}`, subs[i].projectId);
    }
    const projects = layerProjectsRef.current;
    const order = packOrderRef.current;
    order.length = 0;
    for (let i = 0; i < projects.length; i++) order.push(projects[i].id);
  };
  const shiftOf = (id: string) => {
    if (!layeredAllModeRef.current) return { x: 0, y: 0 };
    const pid = packProjectOfRef.current.get(id);
    const s = pid ? packRef.current.shifts.get(pid) : undefined;
    return s ? { x: s.x, y: s.y } : { x: 0, y: 0 };
  };
  const paintPositions = () => {
    const bodies = bodiesRef.current;
    if (!layeredAllModeRef.current) return bodies;
    syncPackProjectOf();
    const shifts = packRef.current.shifts;
    if (shifts.size === 0) return bodies;
    const out = visualRef.current;
    const projectOf = packProjectOfRef.current;
    for (const id of out.keys()) if (!bodies.has(id)) out.delete(id);
    for (const b of bodies.values()) {
      const s = shifts.get(projectOf.get(b.id) ?? "");
      const x = b.x + (s?.x ?? 0);
      const y = b.y + (s?.y ?? 0);
      const prev = out.get(b.id);
      if (prev) {
        prev.x = x;
        prev.y = y;
      } else {
        out.set(b.id, { id: b.id, x, y, vx: 0, vy: 0 });
      }
    }
    return out;
  };
  const packApiRef = useRef({ syncPackProjectOf, shiftOf, paintPositions });
  packApiRef.current = { syncPackProjectOf, shiftOf, paintPositions };
  const svgFramesRef = useRef<SvgRectFrames>({
    projectOf: new Map(),
    frames: new Map(),
    seen: new Set(),
    last: 0,
    now: 0,
  });
  const svgFrameRafRef = useRef(0);
  const paintCacheRef = useRef<PaintCache>({
    svg: null,
    nodes: [],
    edges: [],
    regions: [],
  });
  const edgeSigRef = useRef("");
  const simRunningRef = useRef(false);
  const quietFrames = useRef(0);
  const forceParamsRef = useRef<ForceParams>(
    normalizeForceParams(useStore.getState().settings.graphForces),
  );
  const jostleParamsRef = useRef<JostleParams>(
    normalizeJostleParams(useStore.getState().settings.graphJostle),
  );
  const [showForces, setShowForces] = useState(false);
  const [showJostle, setShowJostle] = useState(false);
  const [showEdges, setShowEdges] = useState(false);
  const [hiddenGroupIds, setHiddenGroupIds] = useState(() => new Set<string>());
  const [simRunning, setSimRunning] = useState(false);
  const [edgeStyle, setEdgeStyle] = useState(() => {
    const s = useStore.getState().settings;
    return {
      width: s.graphEdgeWidth ?? 36,
      fade: s.graphEdgeFade ?? 72,
      groupColor: s.graphEdgeGroupColor ?? false,
    };
  });
  const onEdgeStyle = useCallback(
    (next: { width: number; fade: number; groupColor: boolean }) =>
      setEdgeStyle(next),
    [],
  );
  const [findQ, setFindQ] = useState("");
  const [hideAllSystems, setHideAllSystems] = useState(false);
  const hideAllSystemsRef = useRef(hideAllSystems);
  hideAllSystemsRef.current = hideAllSystems;
  const [findOpen, setFindOpen] = useState(false);
  const [findHi, setFindHi] = useState(0);
  const [findId, setFindId] = useState<string | null>(null);
  const findWrapRef = useRef<HTMLDivElement>(null);
  const [algoPos, setAlgoPos] = useState<Map<string, { x: number; y: number }>>(
    () => new Map(),
  );
  const algoPosRef = useRef(algoPos);
  algoPosRef.current = algoPos;

  useEffect(() => {
    return useStore.subscribe((s) => {
      forceParamsRef.current = normalizeForceParams(s.settings.graphForces);
      jostleParamsRef.current = normalizeJostleParams(s.settings.graphJostle);
      groupPhysicsRef.current = s.settings.graphGroupPhysics ?? DEFAULT_GROUP_PHYSICS;
      groupPullRef.current = normalizeGroupPull(
        s.settings.graphGroupPull ?? DEFAULT_GROUP_PULL,
      );
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    const el = containerRef.current;
    // Never fall back to document — that kills Relationships tab grip-drag
    // while Graph stays mounted (hidden) after first visit.
    if (!el) return;
    const block = (ev: Event) => ev.preventDefault();
    el.addEventListener("selectstart", block);
    el.addEventListener("dragstart", block);
    return () => {
      el.removeEventListener("selectstart", block);
      el.removeEventListener("dragstart", block);
    };
  }, [projectId, active]);

  useEffect(() => {
    if (!active) return;
    const isAlt = (e: KeyboardEvent) =>
      e.key === "Alt" || e.code === "AltLeft" || e.code === "AltRight";
    const isCtrl = (e: KeyboardEvent) =>
      e.key === "Control" ||
      e.key === "Meta" ||
      e.code === "ControlLeft" ||
      e.code === "ControlRight" ||
      e.code === "MetaLeft" ||
      e.code === "MetaRight";
    const isShift = (e: KeyboardEvent) =>
      e.key === "Shift" || e.code === "ShiftLeft" || e.code === "ShiftRight";

    const clearMods = () => {
      altHeldRef.current = false;
      ctrlHeldRef.current = false;
      shiftHeldRef.current = false;
      setAltHeld(false);
      setCtrlHeld(false);
      setShiftHeld(false);
    };

    const down = (e: KeyboardEvent) => {
      // Arm only on the modifier key itself (never e.altKey on other keys).
      // preventDefault on bare Alt stops Windows menu-bar focus steal, which
      // otherwise drops Alt keyup and leaves reach-ahead latched like a toggle.
      // Ctrl has no menu steal — same arm/clear path otherwise.
      if (isAlt(e)) {
        if (!e.repeat) e.preventDefault();
        altHeldRef.current = true;
        setAltHeld(true);
      }
      if (isCtrl(e)) {
        ctrlHeldRef.current = true;
        setCtrlHeld(true);
      }
      if (isShift(e)) {
        shiftHeldRef.current = true;
        setShiftHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (isAlt(e)) {
        altHeldRef.current = false;
        setAltHeld(false);
      }
      if (isCtrl(e)) {
        ctrlHeldRef.current = false;
        setCtrlHeld(false);
      }
      if (isShift(e)) {
        shiftHeldRef.current = false;
        setShiftHeld(false);
      }
    };
    // Capture so we still see keyup if focus flickers; blur/visibility clear both.
    // Shift+wheel cancelling both latches, and unlatching Ctrl when the wheel
    // reports it up, are wheel signals — applied in onWheel via wheelHeldAfter
    // only when the latch actually changes (never on a normal zoom tick).
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", clearMods);
    document.addEventListener("visibilitychange", clearMods);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", clearMods);
      document.removeEventListener("visibilitychange", clearMods);
    };
  }, [active]);

  const rootSections = useMemo(() => {
    const showLabels = layerProjects.length > 1;
    return layerProjects
      .map((p) => ({
        project: p,
        label: showLabels ? p.name : "",
        roots: groupChildren(groups, null, p.id),
      }))
      .filter((s) => s.roots.length > 0);
  }, [layerProjects, groups]);

  const rootGroups = useMemo(
    () => rootSections.flatMap((s) => s.roots),
    [rootSections],
  );

  const activeGroupId = useMemo(() => {
    if (egoTaskId) return null;
    if (scopeGroupId && groups.some((g) => g.id === scopeGroupId)) {
      return scopeGroupId;
    }
    return rootGroups[0]?.id ?? groups[0]?.id ?? null;
  }, [scopeGroupId, groups, egoTaskId, rootGroups]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) ?? null,
    [groups, activeGroupId],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      refreshContainerRect();
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w < 2 || h < 2) return;
      setSize({ w, h });
    });
    ro.observe(el);
    refreshContainerRect();
    if (el.clientWidth >= 2 && el.clientHeight >= 2) {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    }
    return () => ro.disconnect();
  }, [refreshContainerRect]);

  // Re-measure when the graph tab becomes visible (layout may have shifted).
  useEffect(() => {
    if (!active) return;
    refreshContainerRect();
    const el = containerRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w < 2 || h < 2) return;
    setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
  }, [active, refreshContainerRect]);

  const egoCenter = useMemo(
    () => (egoTaskId ? allTasks.find((t) => t.id === egoTaskId) ?? null : null),
    [egoTaskId, allTasks],
  );

  const egoDeps = useMemo(() => {
    if (!egoCenter) return [] as Task[];
    const ids = layoutPredIds(egoCenter);
    return ids
      .map((id) => allTasks.find((t) => t.id === id))
      .filter((t): t is Task => !!t);
  }, [egoCenter, allTasks]);

  const egoDependents = useMemo(() => {
    if (!egoCenter) return [] as Task[];
    const seen = new Set<string>();
    const out: Task[] = [];
    for (const t of allTasks) {
      if (t.id === egoCenter.id) continue;
      const hard = t.dependsOnIds.includes(egoCenter.id);
      const utilize = !hard && (t.utilizeIds ?? []).includes(egoCenter.id);
      const soft =
        !hard && !utilize && (t.mayUtilizeIds ?? []).includes(egoCenter.id);
      if (!hard && !utilize && !soft) continue;
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      out.push(t);
    }
    return out;
  }, [egoCenter, allTasks]);

  const layerTasks = useMemo(() => {
    if (!activeGroupId) return [] as Task[];
    return allTasks.filter((t) => t.groupId === activeGroupId);
  }, [allTasks, activeGroupId]);

  const layerSubgroups = useMemo(() => {
    if (!activeGroupId) return [] as TaskGroup[];
    const pid =
      groups.find((g) => g.id === activeGroupId)?.projectId ?? projectId;
    if (!pid) return [] as TaskGroup[];
    return groupChildren(groups, activeGroupId, pid);
  }, [groups, activeGroupId, projectId]);

  // Task-group layer mode is gone. A saved graphShowAll of false still draws every node.
  const allMode = !egoTaskId;
  const layeredAllMode = allMode && layerProjects.length >= 2;
  const depthActive = allMode && !egoTaskId;
  const sceneTasks = allMode ? allTasks : layerTasks;
  const sceneSubgroups = allMode ? ([] as TaskGroup[]) : layerSubgroups;
  const useTaskPins = allMode || !activeGroup?.parentId;
  const useTaskPinsRef = useRef(useTaskPins);
  useTaskPinsRef.current = useTaskPins;
  const sceneSpace = `${allMode ? "all" : "layer"}:${egoTaskId ?? activeGroupId ?? ""}`;
  const sceneSpaceRef = useRef(sceneSpace);

  const taskProjectMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of sceneTasks) m.set(t.id, t.projectId);
    return m;
  }, [sceneTasks]);
  const taskProjectMapRef = useRef(taskProjectMap);
  taskProjectMapRef.current = taskProjectMap;
  const layeredAllModeRef = useRef(layeredAllMode);
  layeredAllModeRef.current = layeredAllMode;
  const layerProjectsRef = useRef(layerProjects);
  layerProjectsRef.current = layerProjects;
  const projectRegionsRef = useRef<ProjectRegion[]>([]);
  const [projectRegions, setProjectRegions] = useState<ProjectRegion[]>([]);

  const sceneNodeIds = useMemo(() => {
    if (egoCenter) {
      const ids = [egoCenter.id];
      for (const t of [...egoDeps, ...egoDependents]) {
        if (t.id !== egoCenter.id) ids.push(t.id);
      }
      return ids;
    }
    return [
      ...sceneTasks.map((t) => t.id),
      ...sceneSubgroups.map((g) => `g:${g.id}`),
    ];
  }, [egoCenter, egoDeps, egoDependents, sceneTasks, sceneSubgroups]);

  const nodeIdSig = sceneNodeIds.join(",");

  const forceEdgesAll = useMemo<ForceEdge[]>(() => {
    if (egoCenter) {
      const es: ForceEdge[] = [];
      const hardFrom = new Set(egoCenter.dependsOnIds ?? []);
      const utilFrom = new Set(egoCenter.utilizeIds ?? []);
      for (const d of egoDeps) {
        const kind = hardFrom.has(d.id)
          ? "dep"
          : utilFrom.has(d.id)
            ? "utilize"
            : "mayUtilize";
        es.push({ from: d.id, to: egoCenter.id, kind });
      }
      for (const d of egoDependents) {
        const kind = d.dependsOnIds.includes(egoCenter.id)
          ? "dep"
          : (d.utilizeIds ?? []).includes(egoCenter.id)
            ? "utilize"
            : "mayUtilize";
        es.push({ from: egoCenter.id, to: d.id, kind });
      }
      return es;
    }
    const visible = new Set(sceneTasks.map((t) => t.id));
    const subgroupIds = new Set(sceneSubgroups.map((g) => g.id));
    const nodeId = (id: string) =>
      visible.has(id) ? id : subgroupIds.has(id) ? `g:${id}` : null;
    const es: ForceEdge[] = [];
    for (const t of sceneTasks) {
      for (const dep of t.dependsOnIds) {
        const from = nodeId(dep);
        if (from) es.push({ from, to: t.id, kind: "dep" });
      }
      for (const id of t.utilizeIds ?? []) {
        if (visible.has(id) && !(t.dependsOnIds ?? []).includes(id)) {
          es.push({ from: id, to: t.id, kind: "utilize" });
        }
      }
      for (const id of t.mayUtilizeIds ?? []) {
        if (
          visible.has(id) &&
          !(t.dependsOnIds ?? []).includes(id) &&
          !(t.utilizeIds ?? []).includes(id)
        ) {
          es.push({ from: id, to: t.id, kind: "mayUtilize" });
        }
      }
    }
    for (const g of sceneSubgroups) {
      const to = `g:${g.id}`;
      for (const dep of g.dependsOnIds ?? []) {
        const from = nodeId(dep);
        if (from) es.push({ from, to, kind: "dep" });
      }
    }
    return es;
  }, [egoCenter, egoDeps, egoDependents, sceneTasks, sceneSubgroups]);

  const forceEdges = useMemo<ForceEdge[]>(() => {
    if (!layeredAllMode) return forceEdgesAll;
    const pidOf = (id: string) => {
      if (id.startsWith("g:")) {
        const g = sceneSubgroups.find((x) => `g:${x.id}` === id);
        return g?.projectId;
      }
      return sceneTasks.find((t) => t.id === id)?.projectId;
    };
    return forceEdgesAll.filter((e) => {
      const pf = pidOf(e.from);
      const pt = pidOf(e.to);
      return pf && pt && pf === pt;
    });
  }, [forceEdgesAll, layeredAllMode, sceneTasks, sceneSubgroups]);

  const edgeSig = useMemo(
    () => forceEdges.map((e) => `${e.from}>${e.to}:${e.kind ?? ""}`).join(","),
    [forceEdges],
  );
  const edgeSigAll = useMemo(
    () => forceEdgesAll.map((e) => `${e.from}>${e.to}:${e.kind ?? ""}`).join(","),
    [forceEdgesAll],
  );
  const forceEdgesRef = useRef(forceEdges);
  forceEdgesRef.current = forceEdges;
  const forceEdgesAllRef = useRef(forceEdgesAll);
  forceEdgesAllRef.current = forceEdgesAll;
  edgeSigRef.current = edgeSig;
  const edgeSigAllRef = useRef(edgeSigAll);
  edgeSigAllRef.current = edgeSigAll;

  const selectedTask = useMemo(() => {
    if (selectedTaskIds.length !== 1 || !selectedId) return null;
    return allTasks.find((t) => t.id === selectedId) ?? null;
  }, [selectedId, selectedTaskIds.length, allTasks]);

  const stepSiblings = useMemo(() => {
    if (!selectedTask?.groupId) return [] as Task[];
    return allTasks.filter((t) => t.groupId === selectedTask.groupId);
  }, [selectedTask, allTasks]);
  const stepSiblingIndex = selectedTask
    ? stepSiblings.findIndex((t) => t.id === selectedTask.id)
    : -1;
  const stepPagerPrev =
    stepSiblingIndex > 0 ? stepSiblings[stepSiblingIndex - 1]! : null;
  const stepPagerNext =
    stepSiblingIndex >= 0 && stepSiblingIndex < stepSiblings.length - 1
      ? stepSiblings[stepSiblingIndex + 1]!
      : null;
  const focusedGroup =
    focusedGroupId
      ? (groups.find((g) => g.id === focusedGroupId) ?? null)
      : null;
  const processSiblings = useMemo(() => {
    if (!focusedGroupProjectId) return [] as TaskGroup[];
    return flattenGroupTree(groups, focusedGroupProjectId);
  }, [focusedGroupProjectId, groups]);
  const processIndex = focusedGroupId
    ? processSiblings.findIndex((g) => g.id === focusedGroupId)
    : -1;
  const processPrev =
    processIndex > 0 ? processSiblings[processIndex - 1]! : null;
  const processNext =
    processIndex >= 0 && processIndex < processSiblings.length - 1
      ? processSiblings[processIndex + 1]!
      : null;
  const hopperKind: "step" | "process" | "system" = selectedTask
    ? "step"
    : focusedGroupId
      ? "process"
      : "system";
  const [hopperProjectId, setHopperProjectId] = useState<string | null>(null);
  const hopperIds = useMemo(
    () => layerProjects.map((p) => p.id),
    [layerProjects],
  );
  const currentHopperId =
    hopperProjectId && hopperIds.includes(hopperProjectId)
      ? hopperProjectId
      : (hopperIds[0] ?? null);
  const hopperIndex = currentHopperId
    ? hopperIds.indexOf(currentHopperId)
    : -1;
  const hopperPrevId =
    hopperIndex > 0 ? hopperIds[hopperIndex - 1]! : null;
  const hopperNextId =
    hopperIndex >= 0 && hopperIndex < hopperIds.length - 1
      ? hopperIds[hopperIndex + 1]!
      : null;
  const hopperProject =
    (currentHopperId
      ? layerProjects.find((p) => p.id === currentHopperId)
      : null) ?? null;
  useEffect(() => {
    const pid = selectedTask?.projectId;
    if (!pid) return;
    if (layerProjects.some((p) => p.id === pid)) setHopperProjectId(pid);
  }, [selectedTask?.projectId, layerProjects]);
  useEffect(() => {
    if (!focusedProjectId) return;
    if (layerProjects.some((p) => p.id === focusedProjectId)) {
      setHopperProjectId(focusedProjectId);
    }
  }, [focusedProjectId, layerProjects]);
  useEffect(() => {
    if (!focusedGroupId) return;
    const g = groups.find((x) => x.id === focusedGroupId);
    if (g && layerProjects.some((p) => p.id === g.projectId)) {
      setHopperProjectId(g.projectId);
    }
  }, [focusedGroupId, groups, layerProjects]);
  const stepPagerNavRef = useRef({
    open: true,
    mode: "system" as "system" | "process" | "step",
    prevId: null as string | null,
    nextId: null as string | null,
  });
  stepPagerNavRef.current = {
    open: true,
    mode: hopperKind,
    prevId:
      hopperKind === "step"
        ? (stepPagerPrev?.id ?? null)
        : hopperKind === "process"
          ? (processPrev?.id ?? null)
          : hopperPrevId,
    nextId:
      hopperKind === "step"
        ? (stepPagerNext?.id ?? null)
        : hopperKind === "process"
          ? (processNext?.id ?? null)
          : hopperNextId,
  };
  const hopToSystemRef = useRef<(id: string) => void>(() => {});
  const hopToProcessRef = useRef<(id: string) => void>(() => {});

  const gridMass = useMemo(() => {
    const m = new Map<string, number>();
    const weights = buildDependentWeights(sceneTasks);
    const max = maxPriority(sceneTasks, weights);
    if (max <= 1) return m;
    for (const t of sceneTasks) {
      m.set(t.id, computePriority(t, sceneTasks, weights) / max);
    }
    return m;
  }, [sceneTasks]);
  const gridMassRef = useRef(gridMass);
  gridMassRef.current = gridMass;
  const priorityPullFresh = useMemo(
    () => buildPriorityPull(gridMass, forceEdgesAll),
    [gridMass, forceEdgesAll],
  );
  // Saving settled positions hands us a new tasks array with the same priorities.
  // Key on the values so that doesn't wake the sim again (settle -> save -> wake loop).
  const priorityPullSig = useMemo(() => {
    const parts: string[] = [];
    for (const [id, v] of priorityPullFresh) parts.push(`${id}:${v.toFixed(3)}`);
    return parts.sort().join("|");
  }, [priorityPullFresh]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const priorityPull = useMemo(() => priorityPullFresh, [priorityPullSig]);
  const priorityPullRef = useRef(priorityPull);
  priorityPullRef.current = priorityPull;

  const relatedNeedsGroups = useMemo(() => {
    if (!selectedTask) return [] as { groupId: string; names: string[] }[];
    const map = new Map<string, string[]>();
    for (const id of selectedTask.dependsOnIds) {
      const t = allTasks.find((x) => x.id === id);
      if (!t) continue;
      if (!map.has(t.groupId)) map.set(t.groupId, []);
      map.get(t.groupId)!.push(t.name);
    }
    return [...map.entries()].map(([groupId, names]) => ({ groupId, names }));
  }, [selectedTask, allTasks]);

  const relatedNeededByGroups = useMemo(() => {
    if (!selectedTask) return [] as { groupId: string; names: string[] }[];
    const map = new Map<string, string[]>();
    for (const t of allTasks) {
      if (!t.dependsOnIds.includes(selectedTask.id)) continue;
      if (!map.has(t.groupId)) map.set(t.groupId, []);
      map.get(t.groupId)!.push(t.name);
    }
    return [...map.entries()].map(([groupId, names]) => ({ groupId, names }));
  }, [selectedTask, allTasks]);

  const seedRef = useRef<() => Map<string, { x: number; y: number }>>(() => new Map());
  seedRef.current = () => {
    if (egoCenter) {
      return reorientLayout(
        seedEgo(egoCenter, egoDeps, egoDependents),
        "right",
        growRef.current,
        CX,
        CY,
      );
    }
    const layoutTasks = sceneTasks.map((t) => ({
      id: t.id,
      name: t.name,
      order: t.order,
      dependsOnIds: t.dependsOnIds,
      utilizeIds: t.utilizeIds,
      mayUtilizeIds: t.mayUtilizeIds,
    }));
    for (const g of sceneSubgroups) {
      layoutTasks.push({
        id: `g:${g.id}`,
        name: g.name,
        order: g.order,
        dependsOnIds: (g.dependsOnIds ?? []).map((id) =>
          sceneTasks.some((t) => t.id === id) ? id : `g:${id}`,
        ),
        utilizeIds: [],
        mayUtilizeIds: [],
      });
    }
    if (layeredAllModeRef.current) {
      const tasksByProject = new Map<string, typeof layoutTasks>();
      for (const p of layerProjectsRef.current) tasksByProject.set(p.id, []);
      for (const lt of layoutTasks) {
        const pid = taskProjectMapRef.current.get(lt.id);
        if (!pid) continue;
        tasksByProject.get(pid)?.push(lt);
      }
      const { positions: raw } = layoutAllNodesByProject(
        tasksByProject,
        layerProjectsRef.current.map((p) => p.id),
        { x: CX, y: CY },
      );
      const oriented = reorientLayout(raw, "right", growRef.current, CX, CY);
      projectRegionsRef.current = computeRegionsFromPositions(
        oriented,
        taskProjectMapRef.current,
        layerProjectsRef.current,
      );
      return oriented;
    }
    projectRegionsRef.current = [];
    const raw = layoutAllNodes(layoutTasks, { x: CX, y: CY });
    return reorientLayout(raw, "right", growRef.current, CX, CY);
  };

  const allTasksRef = useRef(allTasks);
  allTasksRef.current = allTasks;
  const cardLayersRef = useRef(new Map<string, number>());
  const depthActiveRef = useRef(false);
  const sceneSubgroupsRef = useRef(sceneSubgroups);
  sceneSubgroupsRef.current = sceneSubgroups;

  useEffect(() => {
    const ids = nodeIdSig ? nodeIdSig.split(",") : [];
    const seed = seedRef.current();
    setProjectRegions(
      layeredAllModeRef.current ? [...projectRegionsRef.current] : [],
    );
    const tasks = allTasksRef.current;
    const subs = sceneSubgroupsRef.current;

    const placedOf = (id: string) => {
      if (id.startsWith("g:")) {
        const g = subs.find((s) => `g:${s.id}` === id);
        if (g?.graphX != null && g.graphY != null) return { x: g.graphX, y: g.graphY };
      } else if (useTaskPinsRef.current) {
        const t = tasks.find((task) => task.id === id);
        if (t?.graphX != null && t.graphY != null) return { x: t.graphX, y: t.graphY };
      }
      return seed.get(id) ?? { x: CX, y: CY };
    };

    if (!isForce) {
      simRunningRef.current = false;
      setSimRunning(false);
      bodiesRef.current.clear();
      pinnedRef.current.clear();
      resetPackState(packRef.current);
      const drawn = new Map<string, { x: number; y: number }>();
      for (const id of ids) drawn.set(id, placedOf(id));
      algoPosRef.current = seed;
      setAlgoPos(seed);
      setLivePos(drawn);
      setAllNodesPos(drawn);
      sceneSpaceRef.current = sceneSpace;
      return;
    }

    const bodies = bodiesRef.current;
    const pinned = pinnedRef.current;

    if (sceneSpaceRef.current !== sceneSpace) {
      bodies.clear();
      pinned.clear();
      resetPackState(packRef.current);
      sceneSpaceRef.current = sceneSpace;
    }

    const placedPinned = (id: string) => {
      if (id.startsWith("g:")) {
        const g = subs.find((s) => `g:${s.id}` === id);
        return g?.graphX != null && g.graphY != null;
      }
      if (!useTaskPinsRef.current) return false;
      const t = tasks.find((task) => task.id === id);
      return t?.graphX != null && t.graphY != null;
    };
    // Wrap frames: existing bodies stay exactly where the sim had them, and a
    // new node seeds beside its project's live spot, not the fresh layout's.
    const wrapFrames = layeredAllModeRef.current && !groupPhysicsRef.current;
    const drift =
      wrapFrames && bodies.size
        ? seedDriftByProject(bodies, seed, taskProjectMapRef.current)
        : null;
    const added = syncBodies(
      bodies,
      ids,
      (id) => {
        const p = placedOf(id);
        if (!drift || placedPinned(id)) return p;
        const d = drift.get(taskProjectMapRef.current.get(id) ?? "");
        return d ? { x: p.x + d.dx, y: p.y + d.dy } : p;
      },
      (id, x, y) => ({ id, x, y, vx: 0, vy: 0 }),
    );
    for (const id of added) if (placedPinned(id)) pinned.add(id);
    const reused = added.length < bodies.size;

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const ticks = reduce ? 160 : 70;
    if (layeredAllModeRef.current && groupPhysicsRef.current) {
      runQuietTicksGrouped(
        bodies,
        forceEdgesAllRef.current,
        pinned,
        CX,
        CY,
        ticks,
        forceParamsRef.current,
        growRef.current,
        scratchRef.current,
        edgeSigAllRef.current,
        taskProjectMapRef.current,
        groupPullRef.current,
        NODE_W / 2,
        NODE_H / 2,
        GROUP_BLOB_PAD,
        projectRegionsRef.current,
        priorityPullRef.current,
      );
    } else if (!(wrapFrames && reused)) {
      // A reseed over live wrap-frame bodies skips the instant quiet ticks so
      // nothing jumps; the live sim eases the new node in.
      runQuietTicksByPads(
        bodies,
        forceEdgesRef.current,
        pinned,
        CX,
        CY,
        ticks,
        forceParamsRef.current,
        growRef.current,
        scratchRef.current,
        edgeSigRef.current,
        projectRegionsRef.current,
        taskProjectMapRef.current,
        priorityPullRef.current,
      );
      if (wrapFrames) {
        for (let i = 0; i < 200; i++) {
          const shift = separateProjects(
            bodies,
            taskProjectMapRef.current,
            pinned,
            NODE_W / 2,
            NODE_H / 2,
            sepScratchRef.current,
          );
          if (shift < 0.05) break;
        }
      }
    }
    // Column pack is a layout step, not a per-tick force. Frozen shifts keep
    // projects from sliding while the sim or a drag runs.
    if (layeredAllModeRef.current) {
      packApiRef.current.syncPackProjectOf();
      if (!(wrapFrames && reused) || packRef.current.shifts.size === 0) {
        commitProjectPack(
          packRef.current,
          bodies.values(),
          packProjectOfRef.current,
          packOrderRef.current,
          NODE_W / 2,
          NODE_H / 2,
        );
      }
    }
    algoPosRef.current = snapshotBodies(bodies);
    setAlgoPos(algoPosRef.current);
    setLivePos(snapshotBodies(bodies));
    setAllNodesPos(snapshotBodies(bodies));
    quietFrames.current = 0;
    wakeForceScratch(scratchRef.current);
    simRunningRef.current = true;
    setSimRunning(true);
  }, [nodeIdSig, edgeSig, layoutTick, allLayoutGen, egoTaskId, isForce, sceneSpace, layeredAllMode]);

  useEffect(() => {
    if (!isForce) return;
    quietFrames.current = 0;
    wakeForceScratch(scratchRef.current);
    simRunningRef.current = true;
    setSimRunning(true);
  }, [graphGrow, isForce, edgeSig, groupPhysics, priorityPull]);

  const depthOfForPaint = () =>
    depthActiveRef.current
      ? (id: string) => {
          const task = allTasksRef.current.find((t) => t.id === id);
          if (!task) return { scale: 1, ty: 0 };
          const cl = cardLayersRef.current.get(task.id) ?? 0;
          return depthTransform(cl);
        }
      : undefined;

  const svgRectFrames = (): SvgRectFrames | null => {
    if (!layeredAllModeRef.current || groupPhysicsRef.current) return null;
    const st = svgFramesRef.current;
    st.projectOf = taskProjectMapRef.current;
    st.now = performance.now();
    return st;
  };

  const paintNow = useCallback(() => {
    if (!useSvgRenderer) {
      rendererRef.current?.setPositions(
        positionsForPaint(packApiRef.current.paintPositions(), nodesRef.current),
      );
      syncHoverRef.current();
      return;
    }
    const svg = svgRef.current;
    if (!svg) return;
    if (
      paintCacheRef.current.svg !== svg ||
      paintCacheRef.current.nodes.length === 0 ||
      (layeredAllModeRef.current &&
        paintCacheRef.current.regions.length === 0)
    ) {
      paintCacheRef.current = rebuildPaintCache(svg);
    }
    const framesMoving = paintForceSvg(
      paintCacheRef.current,
      packApiRef.current.paintPositions(),
      depthOfForPaint(),
      layeredAllModeRef.current && groupPhysicsRef.current
        ? {
            projectOf: taskProjectMapRef.current,
            hw: NODE_W / 2,
            hh: NODE_H / 2,
            pad: GROUP_BLOB_PAD,
          }
        : null,
      svgRectFrames(),
    );
    // Keep easing the wrap frames after the sim sleeps, one paint per frame.
    if (framesMoving && !svgFrameRafRef.current) {
      svgFrameRafRef.current = requestAnimationFrame(() => {
        svgFrameRafRef.current = 0;
        paintNowRef.current();
      });
    }
    if (
      cameraGesturingRef.current &&
      paintCacheRef.current.edges.length > CAMERA_PLAIN_EDGES_MIN
    ) {
      setPaintEdgesPlain(paintCacheRef.current, true);
    }
    syncHoverRef.current();
  }, [useSvgRenderer]);
  const paintNowRef = useRef(paintNow);
  paintNowRef.current = paintNow;

  const wakeSim = useCallback(() => {
    quietFrames.current = 0;
    wakeForceScratch(scratchRef.current);
    if (simRunningRef.current) return;
    simRunningRef.current = true;
    setSimRunning(true);
  }, []);

  const applyDragEase = useCallback((now: number): boolean => {
    const drag = dragNode.current;
    if (!drag?.moved) return true;
    const body = bodiesRef.current.get(drag.id);
    if (!body) return !!drag.released;
    const last = dragEaseLastTRef.current;
    const dt = graphEaseDt(now, last);
    dragEaseLastTRef.current = now;
    const off = packApiRef.current.shiftOf(drag.id);
    const settled = easeToward(
      body,
      { x: drag.targetX - off.x, y: drag.targetY - off.y },
      dt,
    );
    body.vx = 0;
    body.vy = 0;
    return settled;
  }, []);

  const finishReleasedDragRef = useRef<
    (drag: NonNullable<(typeof dragNode)["current"]>) => void
  >(() => {});
  finishReleasedDragRef.current = (drag) => {
    if (dragNode.current !== drag) return;
    if (dragEaseRafRef.current) {
      cancelAnimationFrame(dragEaseRafRef.current);
      dragEaseRafRef.current = 0;
    }
    dragEaseLastTRef.current = 0;
    const id = drag.id;
    const body = bodiesRef.current.get(id);
    const px = body?.x ?? drag.targetX;
    const py = body?.y ?? drag.targetY;
    dragNode.current = null;
    const persistPin = (x: number, y: number) => {
      pinnedRef.current.add(id);
      if (body) {
        body.x = x;
        body.y = y;
      }
      if (id.startsWith("g:")) setGroupGraphPos(id.slice(2), x, y);
      else if (useTaskPinsRef.current) setTaskGraphPos(id, x, y);
    };
    if (lockOnMoveRef.current && (useTaskPinsRef.current || id.startsWith("g:"))) {
      persistPin(px, py);
    } else if (drag.wasPinned) {
      persistPin(px, py);
    } else if (id) {
      pinnedRef.current.delete(id);
    }
    if (allMode) {
      setAllNodesPos((prev) => {
        const next = new Map(prev);
        next.set(id, { x: px, y: py });
        return next;
      });
    }
    setLivePos((prev) => {
      const next = new Map(prev);
      next.set(id, { x: px, y: py });
      return next;
    });
    paintNow();
    setPinRev((n) => n + 1);
    wakeSim();
  };

  const ensureDragEaseRaf = useCallback(() => {
    if (simRafRef.current || dragEaseRafRef.current) return;
    const tick = (now: number) => {
      if (simRafRef.current) {
        dragEaseRafRef.current = 0;
        return;
      }
      const drag = dragNode.current;
      if (!drag?.moved) {
        dragEaseRafRef.current = 0;
        return;
      }
      const settled = applyDragEase(now);
      paintNow();
      if (drag.released && settled) {
        finishReleasedDragRef.current(drag);
        dragEaseRafRef.current = 0;
        return;
      }
      dragEaseRafRef.current = requestAnimationFrame(tick);
    };
    dragEaseRafRef.current = requestAnimationFrame(tick);
  }, [applyDragEase, paintNow]);

  useEffect(() => {
    if (!active || !simRunning || !isForce) return;
    const loop = (now: number) => {
      // Skip tick+paint during camera moves only on big graphs. Small graphs
      // keep ticking: the camera is a <g> transform, so pausing freezes then
      // jumps after pan/zoom. Canvas still paints via setCamera.
      const edgeN = useSvgRenderer
        ? paintCacheRef.current.edges.length
        : edgeCountRef.current;
      if (
        cameraGesturingRef.current &&
        edgeN > CAMERA_PLAIN_EDGES_MIN
      ) {
        simRafRef.current = requestAnimationFrame(loop);
        return;
      }
      const drag = dragNode.current;
      if (drag?.moved) {
        const settled = applyDragEase(now);
        if (drag.released && settled) {
          finishReleasedDragRef.current(drag);
        }
      }
      const dragId = dragNode.current?.id;
      if (dragId) pinnedRef.current.add(dragId);
      const grouped =
        layeredAllModeRef.current && groupPhysicsRef.current;
      const ticks = dragId ? FORCE_DRAG_TICKS : 1;
      let energy = 0;
      for (let t = 0; t < ticks; t++) {
        if (grouped) {
          energy = stepGroupPhysics(
            bodiesRef.current,
            forceEdgesAllRef.current,
            pinnedRef.current,
            CX,
            CY,
            forceParamsRef.current,
            growRef.current,
            scratchRef.current,
            edgeSigAllRef.current,
            taskProjectMapRef.current,
            groupPullRef.current,
            NODE_W / 2,
            NODE_H / 2,
            GROUP_BLOB_PAD,
            projectRegionsRef.current,
            priorityPullRef.current,
          );
        } else {
          energy = stepForcesByPads(
            bodiesRef.current,
            forceEdgesRef.current,
            pinnedRef.current,
            CX,
            CY,
            forceParamsRef.current,
            growRef.current,
            scratchRef.current,
            edgeSigRef.current,
            projectRegionsRef.current,
            taskProjectMapRef.current,
            priorityPullRef.current,
          );
        }
        noteGraphSimTick();
      }
      // Keep Systems lined up in their column (eased). Held during a drag so
      // the dragged System doesn't slide under the cursor.
      let packLeft = 0;
      if (layeredAllModeRef.current && !dragNode.current) {
        packApiRef.current.syncPackProjectOf();
        packLeft = stepProjectPack(
          packRef.current,
          bodiesRef.current.values(),
          packProjectOfRef.current,
          packOrderRef.current,
          NODE_W / 2,
          NODE_H / 2,
          now,
        );
      }
      paintNow();
      // Ease the last bit of motion so the velocity cutoff isn't a hard stop.
      if (!dragNode.current && energy < FORCE_SLEEP_ENERGY * 2.5) {
        const t = Math.min(1, energy / (FORCE_SLEEP_ENERGY * 2.5));
        const damp = 0.58 + 0.42 * t;
        for (const b of bodiesRef.current.values()) {
          b.vx *= damp;
          b.vy *= damp;
        }
      }
      const asleep = energy < FORCE_SLEEP_ENERGY && packLeft < FORCE_SLEEP_ENERGY && !dragNode.current;
      if (asleep) {
        quietFrames.current += 1;
        if (quietFrames.current >= FORCE_SLEEP_FRAMES) {
          simRunningRef.current = false;
          const snap = new Map<string, { x: number; y: number }>();
          for (const b of bodiesRef.current.values()) {
            b.vx = 0;
            b.vy = 0;
            snap.set(b.id, { x: b.x, y: b.y });
          }
          // Sim settling re-stamps pins; that is not a user step.
          untracked(() => {
            for (const id of pinnedRef.current) {
              const p = snap.get(id);
              if (!p) continue;
              if (id.startsWith("g:")) {
                setGroupGraphPos(id.slice(2), p.x, p.y);
              } else if (useTaskPinsRef.current) {
                setTaskGraphPos(id, p.x, p.y);
              }
            }
          });
          algoPosRef.current = snap;
          setLivePos(snap);
          if (allMode) setAllNodesPos(snap);
          paintNow();
          setSimRunning(false);
          simRafRef.current = 0;
          return;
        }
      } else {
        quietFrames.current = 0;
      }
      simRafRef.current = requestAnimationFrame(loop);
    };
    simRafRef.current = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(simRafRef.current);
      simRafRef.current = 0;
    };
  }, [
    active,
    simRunning,
    isForce,
    allMode,
    paintNow,
    applyDragEase,
    setTaskGraphPos,
    setGroupGraphPos,
    useSvgRenderer,
  ]);

  const unlockNode = useCallback(
    (id: string) => {
      pinnedRef.current.delete(id);
      if (id.startsWith("g:")) setGroupGraphPos(id.slice(2), null, null);
      else setTaskGraphPos(id, null, null);
      const body = bodiesRef.current.get(id);
      if (body) {
        body.vx = 0;
        body.vy = 0;
      }
      setPinRev((n) => n + 1);
      wakeSim();
    },
    [setGroupGraphPos, setTaskGraphPos, wakeSim],
  );

  const graphPosSig = useMemo(() => {
    const parts: string[] = [];
    for (const t of sceneTasks) {
      if (t.graphX != null && t.graphY != null) {
        parts.push(`${t.id}:${t.graphX},${t.graphY}`);
      }
    }
    for (const g of sceneSubgroups) {
      if (g.graphX != null && g.graphY != null) {
        parts.push(`g:${g.id}:${g.graphX},${g.graphY}`);
      }
    }
    return parts.join("|");
  }, [sceneTasks, sceneSubgroups]);

  useEffect(() => {
    const dragId = dragNode.current?.id;
    const tasks = allTasksRef.current;
    const subs = sceneSubgroupsRef.current;
    const pinned = pinnedRef.current;
    const want = new Set<string>();
    let moved = false;
    if (useTaskPins) {
      for (const t of tasks) {
        if (!sceneTasks.some((s) => s.id === t.id)) continue;
        if (t.graphX == null || t.graphY == null) continue;
        want.add(t.id);
        const b = bodiesRef.current.get(t.id);
        if (b && dragId !== t.id && (b.x !== t.graphX || b.y !== t.graphY)) {
          b.x = t.graphX;
          b.y = t.graphY;
          b.vx = 0;
          b.vy = 0;
          moved = true;
        }
      }
    }
    for (const g of subs) {
      if (g.graphX == null || g.graphY == null) continue;
      const id = `g:${g.id}`;
      want.add(id);
      const b = bodiesRef.current.get(id);
      if (b && dragId !== id && (b.x !== g.graphX || b.y !== g.graphY)) {
        b.x = g.graphX;
        b.y = g.graphY;
        b.vx = 0;
        b.vy = 0;
        moved = true;
      }
    }
    if (dragId) want.add(dragId);
    pinned.clear();
    for (const id of want) pinned.add(id);
    if (moved) {
      paintNow();
    }
    setPinRev((n) => n + 1);
    if (moved && isForce) {
      quietFrames.current = 0;
      wakeForceScratch(scratchRef.current);
      simRunningRef.current = true;
      setSimRunning(true);
    }
  }, [graphPosSig, sceneTasks, allMode, isForce, useTaskPins]);

  const relayout = useCallback(() => {
    pinnedRef.current.clear();
    bodiesRef.current.clear();
    settledKey.current = "";
    if (useTaskPins) {
      for (const t of sceneTasks) {
        if (t.graphX != null || t.graphY != null) {
          updateTask(t.id, { graphX: null, graphY: null });
        }
      }
    }
    for (const g of sceneSubgroups) {
      if (g.graphX != null || g.graphY != null) {
        updateGroup(g.id, { graphX: null, graphY: null });
      }
    }
    setLivePos(new Map());
    if (allMode) setAllLayoutGen((n) => n + 1);
    else setLayoutTick((n) => n + 1);
  }, [
    allMode,
    sceneTasks,
    sceneSubgroups,
    updateTask,
    updateGroup,
    useTaskPins,
  ]);

  const jostle = useCallback(() => {
    const { kick, dir } = jostleParamsRef.current;
    const n = jostleBodiesByPads(
      bodiesRef.current,
      pinnedRef.current,
      kick,
      dir,
      forceEdgesRef.current,
      projectRegionsRef.current,
      taskProjectMapRef.current,
    );
    if (n === 0) return;
    paintNow();
    wakeSim();
  }, [wakeSim, paintNow]);

  const focusGroupInPlace = (groupId: string) => {
    clearTaskSelection();
    setGraphFocus(null);
    focusedGroupIdRef.current = groupId;
    groupSubtreeRef.current = groupSubtreeIds(groupsRef.current, groupId);
    setGraphGroupFocus(groupId);
    startGraphFocusEaseRef.current(groupId, null);
  };
  hopToProcessRef.current = focusGroupInPlace;

  const findHits = useMemo(() => {
    const q = findQ.trim().toLowerCase();
    if (!q) return [] as { id: string; label: string; project?: string }[];
    const projectName = (pid: string) =>
      layerProjects.length > 1
        ? layerProjects.find((p) => p.id === pid)?.name
        : undefined;
    const out: { id: string; label: string; project?: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string, label: string, pid?: string) => {
      if (seen.has(id) || !label.toLowerCase().includes(q)) return;
      seen.add(id);
      out.push({
        id,
        label,
        project: pid ? projectName(pid) : undefined,
      });
    };
    if (egoCenter) {
      add(egoCenter.id, egoCenter.name, egoCenter.projectId);
      for (const t of [...egoDeps, ...egoDependents])
        add(t.id, t.name, t.projectId);
    } else {
      for (const t of sceneTasks) add(t.id, t.name, t.projectId);
      for (const g of sceneSubgroups) add(`g:${g.id}`, g.name, g.projectId);
    }
    out.sort((a, b) => {
      const al = a.label.toLowerCase();
      const bl = b.label.toLowerCase();
      return Number(bl.startsWith(q)) - Number(al.startsWith(q)) || al.localeCompare(bl);
    });
    return out.slice(0, 12);
  }, [
    findQ,
    sceneTasks,
    sceneSubgroups,
    egoCenter,
    egoDeps,
    egoDependents,
    layerProjects,
  ]);

  const jumpToNode = useCallback((id: string) => {
    const p = bodiesRef.current.get(id);
    if (p) {
      const s = scaleRef.current;
      const next = {
        x: size.w / 2 - p.x * s,
        y: size.h / 2 - p.y * s,
      };
      panRef.current = next;
      if (panTargetRef.current) panTargetRef.current = { x: next.x, y: next.y };
      flushCamera();
    }
    setFindId(id);
    setFindOpen(false);
    setFindQ("");
    setFindHi(0);
  }, [size.w, size.h, flushCamera]);

  const easeCameraToNode = useCallback(
    (id: string) => {
      packApiRef.current.syncPackProjectOf();
      const painted = packApiRef.current.paintPositions();
      const p = painted.get(id) ?? bodiesRef.current.get(id);
      if (!p) return;
      refreshContainerRect();
      const box = containerRectRef.current;
      const w = box.width >= 2 ? box.width : size.w;
      const h = box.height >= 2 ? box.height : size.h;
      if (w < 2 || h < 2) return;
      const s = scaleRef.current || 1;
      releaseFocusCameraRef.current();
      panReleasedRef.current = true;
      panTargetRef.current = {
        x: w / 2 - p.x * s,
        y: h / 2 - p.y * s,
      };
      beginCameraGesture();
      ensurePanEaseRaf();
    },
    [size.w, size.h, refreshContainerRect, beginCameraGesture, ensurePanEaseRaf],
  );
  const focusStep = useCallback(
    (id: string) => {
      selectTask(id);
      easeCameraToNode(id);
    },
    [selectTask, easeCameraToNode],
  );
  const focusStepRef = useRef(focusStep);
  focusStepRef.current = focusStep;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (!stepPagerNavRef.current.open) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (t instanceof HTMLElement) {
        const tag = t.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          t.isContentEditable
        ) {
          return;
        }
      }
      if (e.key === "ArrowLeft") {
        const id = stepPagerNavRef.current.prevId;
        if (!id) return;
        e.preventDefault();
        const mode = stepPagerNavRef.current.mode;
        if (mode === "step") focusStepRef.current(id);
        else if (mode === "process") hopToProcessRef.current(id);
        else hopToSystemRef.current(id);
      } else if (e.key === "ArrowRight") {
        const id = stepPagerNavRef.current.nextId;
        if (!id) return;
        e.preventDefault();
        const mode = stepPagerNavRef.current.mode;
        if (mode === "step") focusStepRef.current(id);
        else if (mode === "process") hopToProcessRef.current(id);
        else hopToSystemRef.current(id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  useEffect(() => {
    if (!findId) return;
    const t = window.setTimeout(() => setFindId(null), 2000);
    return () => window.clearTimeout(t);
  }, [findId]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!findWrapRef.current?.contains(e.target as Node)) setFindOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const sceneKey = egoTaskId
    ? `ego:${egoTaskId}`
    : allMode
      ? `all:${allLayoutGen}`
      : `layer:${activeGroupId}:${layoutTick}`;

  const fadedIds = useMemo(() => graphFadedIds(allTasks), [allTasks]);

  const cardLayers = useMemo(
    () => (depthActive ? computeCardLayers(allTasks) : new Map<string, number>()),
    [depthActive, allTasks],
  );
  const maxWave = useMemo(() => maxCardLayer(cardLayers), [cardLayers]);
  cardLayersRef.current = cardLayers;
  depthActiveRef.current = depthActive;

  useEffect(() => {
    if (!depthActive) return;
    if (graphViewLayer > maxWave) {
      updateSettings({ graphViewLayer: maxWave });
    }
  }, [depthActive, graphViewLayer, maxWave, updateSettings]);

  // Effective headroom at current Z (opacity clamp).
  const reachBackMax = Math.max(0, graphViewLayer);
  const reachAheadMax = Math.max(0, maxWave - graphViewLayer);
  // How high you may *set* desired (preset even at Z=0) — full stack height.
  const reachBackSetMax = Math.max(0, maxWave);
  const reachAheadSetMax = Math.max(0, maxWave);
  // Desired ↑ defaults to set-max (maxWave). Stored DEPTH_REACH_SET_MAX
  // means "stay pinned to max" as the stack grows.
  const rawBack = Number(graphDepthReachBack);
  const reachBackDesired = Math.max(
    0,
    Math.min(
      reachBackSetMax,
      !Number.isFinite(rawBack) || rawBack >= DEPTH_REACH_SET_MAX
        ? reachBackSetMax
        : Math.round(rawBack),
    ),
  );
  const reachAheadDesired = Math.max(
    0,
    Math.min(reachAheadSetMax, Number(graphDepthReachAhead) || 0),
  );
  // −n = how much desired is clipped by current headroom.
  const reachBackCut = Math.max(0, reachBackDesired - reachBackMax);
  const reachAheadCut = Math.max(0, reachAheadDesired - reachAheadMax);
  const reachBack = reachBackDesired - reachBackCut; // effective
  const reachAhead = reachAheadDesired - reachAheadCut;

  // Live depth knobs for wheel bursts — step from pending, not stale store.
  const depthLiveRef = useRef({
    viewLayer: graphViewLayer,
    reachBackDesired,
    reachAheadDesired,
    reachBackMax,
    reachAheadMax,
    reachBackSetMax,
    reachAheadSetMax,
    maxWave,
  });
  const depthPendingRef = useRef<{
    graphViewLayer?: number;
    graphDepthReachBack?: number;
    graphDepthReachAhead?: number;
  } | null>(null);
  const depthRafRef = useRef(0);
  {
    const pending = depthPendingRef.current;
    const live = depthLiveRef.current;
    live.reachBackMax = reachBackMax;
    live.reachAheadMax = reachAheadMax;
    live.reachBackSetMax = reachBackSetMax;
    live.reachAheadSetMax = reachAheadSetMax;
    live.maxWave = maxWave;
    if (!pending) {
      live.viewLayer = graphViewLayer;
      live.reachBackDesired = reachBackDesired;
      live.reachAheadDesired = reachAheadDesired;
    }
  }
  const scheduleDepthSettings = useCallback(
    (partial: {
      graphViewLayer?: number;
      graphDepthReachBack?: number;
      graphDepthReachAhead?: number;
    }) => {
      depthPendingRef.current = { ...depthPendingRef.current, ...partial };
      if (depthRafRef.current) return;
      depthRafRef.current = requestAnimationFrame(() => {
        depthRafRef.current = 0;
        const pending = depthPendingRef.current;
        depthPendingRef.current = null;
        if (pending && Object.keys(pending).length) updateSettings(pending);
      });
    },
    [updateSettings],
  );
  useEffect(
    () => () => {
      if (depthRafRef.current) cancelAnimationFrame(depthRafRef.current);
      const pending = depthPendingRef.current;
      depthPendingRef.current = null;
      if (pending && Object.keys(pending).length) updateSettings(pending);
    },
    [updateSettings],
  );

  const depthOpacityOf = useCallback(
    (task: Task | null | undefined) => {
      if (!depthActive || !task) return 1;
      const layer = cardLayers.get(task.id) ?? 0;
      return graphDepthOpacity(
        layer,
        graphViewLayer,
        maxWave,
        reachBack,
        reachAhead,
      );
    },
    [
      depthActive,
      cardLayers,
      graphViewLayer,
      reachBack,
      reachAhead,
      maxWave,
    ],
  );

  useEffect(() => {
    if (!depthActive || !isForce) return;
    paintNow();
  }, [
    depthActive,
    isForce,
    graphViewLayer,
    reachBack,
    reachAhead,
    cardLayers,
    paintNow,
  ]);

  const tintByProjectId = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of allProjects) m.set(p.id, projectColor(p, layerFolders));
    return m;
  }, [allProjects, layerFolders]);

  const { nodes, edges } = useMemo(() => {
    const posOf = (id: string) => {
      const body = bodiesRef.current.get(id);
      if (body) return { x: body.x, y: body.y };
      return livePos.get(id) ?? { x: CX, y: CY };
    };
    const tintOf = (projectId: string | null | undefined) =>
      (projectId && tintByProjectId.get(projectId)) || null;
    try {
      if (egoCenter) {
        const ns: DrawNode[] = [];
        const p0 = posOf(egoCenter.id);
        ns.push({
          id: egoCenter.id,
          x: p0.x,
          y: p0.y,
          task: egoCenter,
          group: null,
          kind: "center",
          label: egoCenter.name,
          badgeColor: groupColor(egoCenter.groupId, groups),
          projectTint: tintOf(egoCenter.projectId),
          pinned: pinnedRef.current.has(egoCenter.id),
        });
        for (const t of [...egoDeps, ...egoDependents]) {
          if (t.id === egoCenter.id) continue;
          const p = posOf(t.id);
          ns.push({
            id: t.id,
            x: p.x,
            y: p.y,
            task: t,
            group: null,
            kind: "task",
            label: t.name,
            badgeColor: groupColor(t.groupId, groups),
            projectTint: tintOf(t.projectId),
            pinned: pinnedRef.current.has(t.id),
          });
        }
        const es: Edge[] = forceEdges.map((e) => ({
          from: e.from,
          to: e.to,
          kind: e.kind,
        }));
        return { nodes: dedupe(ns), edges: es };
      }

      const ns: DrawNode[] = [];
      for (const t of sceneTasks) {
        const p = posOf(t.id);
        ns.push({
          id: t.id,
          x: p.x,
          y: p.y,
          task: t,
          group: null,
          kind: "task",
          label: t.name,
          badgeColor: groupColor(t.groupId, groups),
          projectTint: tintOf(t.projectId),
          pinned: pinnedRef.current.has(t.id),
        });
      }
      for (const g of sceneSubgroups) {
        const sid = `g:${g.id}`;
        const p = posOf(sid);
        ns.push({
          id: sid,
          x: p.x,
          y: p.y,
          task: null,
          group: g,
          kind: "subgroup",
          label: g.name,
          badgeColor: groupColor(g.id, groups),
          projectTint: tintOf(g.projectId),
          pinned: pinnedRef.current.has(sid),
        });
      }
      const drawEdges =
        layeredAllMode && groupPhysics ? forceEdgesAll : forceEdges;
      const es: Edge[] = drawEdges.map((e) => ({
        from: e.from,
        to: e.to,
        kind: e.kind,
      }));
      return { nodes: dedupe(ns), edges: es };
    } catch {
      return { nodes: [] as DrawNode[], edges: [] as Edge[] };
    }
  }, [
    egoCenter,
    egoDeps,
    egoDependents,
    sceneTasks,
    sceneSubgroups,
    livePos,
    groups,
    pinRev,
    forceEdges,
    forceEdgesAll,
    layeredAllMode,
    groupPhysics,
    tintByProjectId,
  ]);

  const toggleHiddenGroup = useCallback((groupId: string) => {
    setHiddenGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }, []);

  const legendRows = useMemo(() => {
    const ids = new Set<string>();
    for (const t of sceneTasks) {
      if (t.groupId) ids.add(t.groupId);
    }
    for (const g of sceneSubgroups) ids.add(g.id);
    if (egoCenter?.groupId) ids.add(egoCenter.groupId);
    for (const t of egoDeps) {
      if (t.groupId) ids.add(t.groupId);
    }
    for (const t of egoDependents) {
      if (t.groupId) ids.add(t.groupId);
    }
    return buildLegendRows(ids, groups);
  }, [
    sceneTasks,
    sceneSubgroups,
    egoCenter,
    egoDeps,
    egoDependents,
    groups,
  ]);

  const isEffectivelyHidden = useCallback(
    (groupId: string) => {
      if (hiddenGroupIds.size === 0) return false;
      const path = groupPath(groups, groupId);
      return path.some((g) => hiddenGroupIds.has(g.id));
    },
    [groups, hiddenGroupIds],
  );

  const visibleNodes = useMemo(() => {
    if (hiddenGroupIds.size === 0) return nodes;
    return nodes.filter((n) => {
      if (n.task?.groupId) return !isEffectivelyHidden(n.task.groupId);
      if (n.group) return !isEffectivelyHidden(n.group.id);
      return true;
    });
  }, [nodes, hiddenGroupIds, isEffectivelyHidden]);

  const visibleNodeIds = useMemo(() => {
    const s = new Set<string>();
    for (const n of visibleNodes) s.add(n.id);
    return s;
  }, [visibleNodes]);

  const visibleEdges = useMemo(() => {
    if (hiddenGroupIds.size === 0) return edges;
    return edges.filter(
      (e) => visibleNodeIds.has(e.from) && visibleNodeIds.has(e.to),
    );
  }, [edges, visibleNodeIds, hiddenGroupIds]);

  const allVisibleEdges = useMemo(() => {
    const src: Edge[] = forceEdgesAll.map((e) => ({
      from: e.from,
      to: e.to,
      kind: e.kind,
    }));
    if (hiddenGroupIds.size === 0) return src;
    return src.filter(
      (e) => visibleNodeIds.has(e.from) && visibleNodeIds.has(e.to),
    );
  }, [forceEdgesAll, visibleNodeIds, hiddenGroupIds]);

  const nodeById = useMemo(() => {
    const m = new Map<string, DrawNode>();
    for (const n of visibleNodes) m.set(n.id, n);
    return m;
  }, [visibleNodes]);
  const nodesRef = useRef(visibleNodes);
  nodesRef.current = visibleNodes;
  const nodeByIdRef = useRef(nodeById);
  nodeByIdRef.current = nodeById;
  edgeCountRef.current = visibleEdges.length;

  const sceneCardOffsets = () => {
    const out = new Map<string, { x: number; y: number }>();
    const scene = canvasSceneRef.current;
    if (!scene) return out;
    for (let i = 0; i < scene.nodes.length; i++) {
      const sn = scene.nodes[i];
      if (sn.depthScale === 1 && sn.depthTy === 0) continue;
      out.set(
        sn.id,
        depthCardOffset({ scale: sn.depthScale, ty: sn.depthTy }, NODE_W, NODE_H),
      );
    }
    return out;
  };

  const processHopFitFromScene = (groupId: string) => {
    packApiRef.current.syncPackProjectOf();
    const painted = packApiRef.current.paintPositions();
    const projectOf = packProjectOfRef.current;
    const nodes = nodesRef.current;
    const visibleIds = new Set<string>();
    const meta = new Map<string, FocusFitMeta>();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      visibleIds.add(n.id);
      meta.set(n.id, {
        groupId: n.task?.groupId ?? n.group?.id ?? null,
        projectId: n.task?.projectId ?? n.group?.projectId ?? null,
        step: !!n.task,
      });
    }
    const metaOf = (id: string): FocusFitMeta | undefined => {
      const hit = meta.get(id);
      if (hit) return hit;
      const pid = projectOf.get(id);
      if (!pid) return undefined;
      return { groupId: null, projectId: pid, step: false };
    };
    const members = groupSubtreeIds(groupsRef.current, groupId);
    const projectId =
      groupsRef.current.find((g) => g.id === groupId)?.projectId ?? null;
    // Aim at where cards are painted: depth layers shrink cards from their
    // top-left and drop them, so the body point is not the card center.
    const offsetOf = sceneCardOffsets();
    const drawn: FocusFitPt[] = [];
    const push = (id: string, x: number, y: number) => {
      const o = offsetOf.get(id);
      drawn.push({ id, x: x + (o?.x ?? 0), y: y + (o?.y ?? 0) });
    };
    if (painted.size > 0) {
      for (const body of painted.values()) push(body.id, body.x, body.y);
    } else {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const d = drawnNodePos(n, packApiRef.current.shiftOf(n.id));
        push(n.id, d.x, d.y);
      }
    }
    return processHopBounds(drawn, metaOf, {
      memberGroupIds: members,
      projectId,
      visibleIds,
      pad: FOCUS_FIT_PAD,
      hw: NODE_W / 2,
      hh: NODE_H / 2,
    });
  };

  const startGraphFocusEase = (
    groupId: string | null,
    projectId: string | null,
  ) => {
    const prevEase = focusEaseRef.current;
    if (prevEase?.raf) cancelAnimationFrame(prevEase.raf);
    const hopper = hopperCamRef.current;
    if (hopper?.raf) cancelAnimationFrame(hopper.raf);
    hopperCamRef.current = null;

    const subtree = groupId
      ? groupSubtreeIds(groupsRef.current, groupId)
      : null;
    const groupProject = groupId
      ? (groupsRef.current.find((g) => g.id === groupId)?.projectId ?? null)
      : null;
    const veil = layerProjectsRef.current.map((p) => ({
      id: p.id,
      from: focusOpacityRef.current.get(p.id) ?? 1,
      to: groupId
        ? p.id === groupProject
          ? 1
          : 0
        : graphFocusTarget(p.id, projectId),
    }));
    const nodeVeil: { id: string; from: number; to: number }[] = [];
    if (groupId && subtree) {
      for (const n of nodesRef.current) {
        const pid = n.task?.projectId ?? n.group?.projectId ?? "";
        const gid = n.task?.groupId ?? n.group?.id ?? "";
        nodeVeil.push({
          id: n.id,
          from:
            nodeFocusOpacityRef.current.get(n.id) ??
            focusOpacityRef.current.get(pid) ??
            1,
          to: subtree.has(gid) ? 1 : 0,
        });
      }
    } else {
      nodeFocusOpacityRef.current.clear();
    }
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const token = {};
    const ease = {
      raf: 0,
      token,
      groupId,
      projectId,
      camera: true,
      t0: 0,
      started: performance.now(),
      dur: reduce ? 0 : FOCUS_FADE_MS,
      camFrom: {
        x: panRef.current.x,
        y: panRef.current.y,
        k: scaleRef.current || 1,
      },
      camTo: {
        x: panRef.current.x,
        y: panRef.current.y,
        k: scaleRef.current || 1,
      },
      veil,
      nodeVeil,
      followIds: null as string[] | null,
      followOffsets: null as { x: number; y: number }[] | null,
      settled: false,
      still: 0,
    };
    focusEaseRef.current = ease;
    zoomTargetRef.current = null;
    zoomAnchorRef.current = null;
    panTargetRef.current = null;
    if (panEaseRafRef.current) {
      cancelAnimationFrame(panEaseRafRef.current);
      panEaseRafRef.current = 0;
    }
    if (cameraRafRef.current) {
      cancelAnimationFrame(cameraRafRef.current);
      cameraRafRef.current = 0;
    }
    if (gestureEndTimerRef.current) {
      clearTimeout(gestureEndTimerRef.current);
      gestureEndTimerRef.current = 0;
    }

    const applyVeil = () => {
      const scene = canvasSceneRef.current;
      if (!scene) return;
      packApiRef.current.syncPackProjectOf();
      const projectOf = packProjectOfRef.current;
      const taskOf = taskProjectMapRef.current;
      const groupOn = !!focusedGroupIdRef.current;
      const opOf = (id: string) => {
        if (groupOn) return nodeFocusOpacityRef.current.get(id) ?? 0;
        const pid = taskOf.get(id) ?? projectOf.get(id);
        if (!pid) return 1;
        return focusOpacityRef.current.get(pid) ?? 1;
      };
      for (let i = 0; i < scene.nodes.length; i++) {
        scene.nodes[i].groupOpacity = opOf(scene.nodes[i].id);
      }
      for (let i = 0; i < scene.edges.length; i++) {
        const edge = scene.edges[i];
        edge.groupOpacity = Math.min(opOf(edge.from), opOf(edge.to));
      }
      for (let i = 0; i < scene.regions.length; i++) {
        const region = scene.regions[i];
        region.groupOpacity = focusOpacityRef.current.get(region.projectId) ?? 1;
      }
      rendererRef.current?.invalidate();
    };

    const boundsForProject = () => {
      const projectOnly = projectId;
      packApiRef.current.syncPackProjectOf();
      const painted = packApiRef.current.paintPositions();
      const projectOf = packProjectOfRef.current;
      const pts: { x: number; y: number }[] = [];
      if (painted.size > 0) {
        for (const body of painted.values()) {
          const n = nodeByIdRef.current.get(body.id);
          const pid =
            projectOf.get(body.id) ??
            n?.task?.projectId ??
            n?.group?.projectId ??
            null;
          if (projectOnly && pid !== projectOnly) continue;
          pts.push(body);
        }
      }
      if (!pts.length) {
        const nodes = nodesRef.current;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const pid = n.task?.projectId ?? n.group?.projectId ?? null;
          if (projectOnly && pid !== projectOnly) continue;
          pts.push(drawnNodePos(n, packApiRef.current.shiftOf(n.id)));
        }
      }
      if (!pts.length) return null;
      return nodesWorldBounds(pts, FOCUS_FIT_PAD);
    };

    const tick = (now: number) => {
      const live = focusEaseRef.current;
      if (!live || live.token !== token) return;
      refreshContainerRect();
      const w = containerRectRef.current.width;
      const h = containerRectRef.current.height;
      if (live.t0 === 0) {
        const waitingViewport = w < 2 || h < 2 || nodesRef.current.length === 0;
        if (live.groupId && !waitingViewport) {
          const fit = processHopFitFromScene(live.groupId);
          if (fit?.source !== "process") {
            const members = groupSubtreeIds(groupsRef.current, live.groupId);
            const hasStepCards = nodesRef.current.some(
              (n) => n.task && members.has(n.task.groupId ?? ""),
            );
            if (hasStepCards && now - live.started < 1500) {
              live.raf = requestAnimationFrame(tick);
              return;
            }
          }
        }
        if (waitingViewport && now - live.started < 1500) {
          live.raf = requestAnimationFrame(tick);
          return;
        }
        if (
          live.groupId &&
          live.nodeVeil.length === 0 &&
          nodesRef.current.length > 0
        ) {
          const members = groupSubtreeIds(groupsRef.current, live.groupId);
          for (const n of nodesRef.current) {
            const pid = n.task?.projectId ?? n.group?.projectId ?? "";
            const gid = n.task?.groupId ?? n.group?.id ?? "";
            live.nodeVeil.push({
              id: n.id,
              from:
                nodeFocusOpacityRef.current.get(n.id) ??
                focusOpacityRef.current.get(pid) ??
                1,
              to: members.has(gid) ? 1 : 0,
            });
          }
        }
        const groupFit =
          w >= 2 && h >= 2 && live.groupId
            ? processHopFitFromScene(live.groupId)
            : null;
        live.followIds = groupFit?.ids ?? null;
        if (live.followIds) {
          const offsetOf = sceneCardOffsets();
          live.followOffsets = live.followIds.map(
            (id) => offsetOf.get(id) ?? { x: 0, y: 0 },
          );
        }
        const b =
          w >= 2 && h >= 2
            ? live.groupId
              ? (groupFit?.box ?? null)
              : boundsForProject()
            : null;
        live.camFrom = {
          x: panRef.current.x,
          y: panRef.current.y,
          k: scaleRef.current || 1,
        };
        live.camTo = b ? fitCameraToBounds(b, w, h) : live.camFrom;
        if (!b) live.camera = false;
        live.t0 = now;
        if (live.camera) beginCameraGesture();
      }
      const t = live.dur <= 0 ? 1 : Math.min(1, (now - live.t0) / live.dur);
      const eased = t >= 1 ? 1 : easeOutCubic(t);
      if (!live.settled) {
        for (let i = 0; i < live.nodeVeil.length; i++) {
          const v = live.nodeVeil[i];
          nodeFocusOpacityRef.current.set(v.id, v.from + (v.to - v.from) * eased);
        }
        for (let i = 0; i < live.veil.length; i++) {
          const v = live.veil[i];
          focusOpacityRef.current.set(v.id, v.from + (v.to - v.from) * eased);
        }
        applyVeil();
      }
      // The sim keeps nudging nodes (and the column pack shifts whole
      // Systems) after the hop starts, so a target frozen at t0 drifts off
      // center. Re-aim at the Process's current drawn center every frame,
      // keeping the zoom picked at t0.
      const follow =
        live.camera && live.followIds
          ? idsDrawnCenter(
              packApiRef.current.paintPositions(),
              live.followIds,
              live.followOffsets,
            )
          : null;
      if (follow) {
        live.camTo.x = w / 2 - follow.x * live.camTo.k;
        live.camTo.y = h / 2 - follow.y * live.camTo.k;
      }
      if (live.camera && !live.settled) {
        panRef.current.x = live.camFrom.x + (live.camTo.x - live.camFrom.x) * eased;
        panRef.current.y = live.camFrom.y + (live.camTo.y - live.camFrom.y) * eased;
        scaleRef.current = live.camFrom.k + (live.camTo.k - live.camFrom.k) * eased;
        writeCameraDom();
      }
      if (t < 1) {
        live.raf = requestAnimationFrame(tick);
        return;
      }
      if (!live.settled) {
        live.settled = true;
        if (live.camera) endCameraGestureSoon();
      }
      // After the ease: keep the focused Process centered while it settles.
      // Any pan, zoom, or drag releases the camera (camera = false) and ends this.
      if (follow && live.camera && focusedGroupIdRef.current === live.groupId) {
        const dx = live.camTo.x - panRef.current.x;
        const dy = live.camTo.y - panRef.current.y;
        if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
          panRef.current.x = live.camTo.x;
          panRef.current.y = live.camTo.y;
          writeCameraDom();
          live.still = 0;
        } else {
          live.still += 1;
        }
        if (simRunningRef.current || live.still < 30) {
          live.raf = requestAnimationFrame(tick);
          return;
        }
      }
      if (focusEaseRef.current?.token === token) focusEaseRef.current = null;
    };

    ease.raf = requestAnimationFrame(tick);
    return token;
  };
  startGraphFocusEaseRef.current = startGraphFocusEase;

  const easeCameraToProject = useCallback(
    (projectId: string) => {
      const live = hopperCamRef.current;
      if (live?.raf) cancelAnimationFrame(live.raf);
      hopperCamRef.current = null;
      releaseFocusCameraRef.current();
      zoomTargetRef.current = null;
      zoomAnchorRef.current = null;
      panTargetRef.current = null;
      panReleasedRef.current = false;
      if (panEaseRafRef.current) {
        cancelAnimationFrame(panEaseRafRef.current);
        panEaseRafRef.current = 0;
      }
      if (cameraRafRef.current) {
        cancelAnimationFrame(cameraRafRef.current);
        cameraRafRef.current = 0;
      }
      const reduce =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const cam = {
        raf: 0,
        t0: 0,
        started: performance.now(),
        dur: reduce ? 0 : FOCUS_FADE_MS,
        from: {
          x: panRef.current.x,
          y: panRef.current.y,
          k: scaleRef.current || 1,
        },
        to: {
          x: panRef.current.x,
          y: panRef.current.y,
          k: scaleRef.current || 1,
        },
      };
      hopperCamRef.current = cam;

      const boundsFor = () => {
        packApiRef.current.syncPackProjectOf();
        const painted = packApiRef.current.paintPositions();
        const projectOf = packProjectOfRef.current;
        const pts: { x: number; y: number }[] = [];
        if (painted.size > 0) {
          for (const body of painted.values()) {
            const n = nodeByIdRef.current.get(body.id);
            const pid =
              projectOf.get(body.id) ??
              n?.task?.projectId ??
              n?.group?.projectId ??
              null;
            if (pid !== projectId) continue;
            pts.push(body);
          }
        }
        if (!pts.length) {
          for (const n of nodesRef.current) {
            const pid = n.task?.projectId ?? n.group?.projectId ?? null;
            if (pid !== projectId) continue;
            pts.push(drawnNodePos(n, packApiRef.current.shiftOf(n.id)));
          }
        }
        if (!pts.length) return null;
        return nodesWorldBounds(pts, FOCUS_FIT_PAD);
      };

      const tick = (now: number) => {
        const hop = hopperCamRef.current;
        if (!hop) return;
        refreshContainerRect();
        const box = containerRectRef.current;
        const w = box.width >= 2 ? box.width : size.w;
        const h = box.height >= 2 ? box.height : size.h;
        if (hop.t0 === 0) {
          const waiting = w < 2 || h < 2 || nodesRef.current.length === 0;
          if (waiting && now - hop.started < 1500) {
            hop.raf = requestAnimationFrame(tick);
            return;
          }
          const b = w >= 2 && h >= 2 ? boundsFor() : null;
          hop.from = {
            x: panRef.current.x,
            y: panRef.current.y,
            k: scaleRef.current || 1,
          };
          hop.to = b ? fitCameraToBounds(b, w, h) : hop.from;
          hop.t0 = now;
          if (b) beginCameraGesture();
          else {
            hopperCamRef.current = null;
            return;
          }
        }
        const t = hop.dur <= 0 ? 1 : Math.min(1, (now - hop.t0) / hop.dur);
        const eased = t >= 1 ? 1 : easeOutCubic(t);
        panRef.current.x = hop.from.x + (hop.to.x - hop.from.x) * eased;
        panRef.current.y = hop.from.y + (hop.to.y - hop.from.y) * eased;
        scaleRef.current = hop.from.k + (hop.to.k - hop.from.k) * eased;
        writeCameraDom();
        if (t < 1) {
          hop.raf = requestAnimationFrame(tick);
          return;
        }
        hopperCamRef.current = null;
        endCameraGestureSoon();
      };
      cam.raf = requestAnimationFrame(tick);
    },
    [
      size.w,
      size.h,
      refreshContainerRect,
      beginCameraGesture,
      endCameraGestureSoon,
      writeCameraDom,
    ],
  );
  const hopToSystem = useCallback(
    (id: string) => {
      clearTaskSelection();
      setGraphGroupFocus(null);
      setHopperProjectId(id);
      easeCameraToProject(id);
    },
    [clearTaskSelection, easeCameraToProject],
  );
  hopToSystemRef.current = hopToSystem;

  const appearanceTheme = useStore((s) => s.settings.theme);
  // Not a subscription: the toggle repaints <html>, and the observer below
  // bumps themeEpoch once the new colors are live, so the scene rebuilds once.
  const inkVivid = getVivid() && appearanceTheme !== "light";
  const [themeEpoch, setThemeEpoch] = useState(0);
  const groupShades = useMemo(
    () => groupShadeById(allProjects, groups, layerFolders),
    [allProjects, groups, layerFolders],
  );
  const focusedGroupPaint = useMemo(() => {
    if (!focusedGroupId) return null;
    const raw = groupShades.get(focusedGroupId);
    if (!raw) return null;
    return displayColor(raw, appearanceTheme === "light" ? "light" : "dark");
  }, [focusedGroupId, groupShades, appearanceTheme]);

  // Token transitions and the ink/paper view-transition snapshot both leave
  // getComputedStyle on the previous theme for a moment. Resample once that
  // motion ends so box fills, borders, labels, and group-shade mixes match.
  useEffect(() => {
    if (useSvgRenderer) return;
    const bump = () => {
      clearColorCache();
      setThemeEpoch((n) => n + 1);
    };
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-theme", "data-accent", "data-chrome", "data-studio", "data-vivid"],
    });
    const unsubscribe = subscribeSettledThemeColors(bump);
    return () => {
      mo.disconnect();
      unsubscribe();
    };
  }, [useSvgRenderer]);

  const canvasScene = useMemo(() => {
    if (useSvgRenderer) return null;
    const veilOf = (projectId: string | null) => {
      if (!projectId) return 1;
      return focusOpacityRef.current.get(projectId) ?? 1;
    };
    const nodeOpacityOf = (id: string, projectId: string | null) => {
      if (focusedGroupIdRef.current) {
        const v = nodeFocusOpacityRef.current.get(id);
        if (v != null) return v;
      }
      return veilOf(projectId);
    };
    return buildCanvasScene({
      visibleNodes,
      allVisibleEdges,
      nodeById,
      fadedIds,
      selectedSet,
      hasSel,
      findId,
      depthActive,
      depthOpacityOf,
      cardLayers,
      graphViewLayer,
      edgeStyle,
      layeredAllMode,
      groupPhysics,
      projectRegions,
      layerProjects,
      tintByProjectId,
      taskProjectMap,
      paper: appearanceTheme === "light",
      vivid: inkVivid,
      focusProjectId: focusedProjectId,
      focusGroupId: focusedGroupId,
      focusGroupShade: focusedGroupPaint,
      groupSubtree,
      veilOf,
      nodeOpacityOf,
    });
  }, [
    useSvgRenderer,
    visibleNodes,
    allVisibleEdges,
    nodeById,
    fadedIds,
    selectedSet,
    hasSel,
    findId,
    depthActive,
    depthOpacityOf,
    cardLayers,
    graphViewLayer,
    edgeStyle,
    layeredAllMode,
    groupPhysics,
    projectRegions,
    layerProjects,
    tintByProjectId,
    taskProjectMap,
    themeEpoch,
    appearanceTheme,
    inkVivid,
    focusedProjectId,
    focusedGroupId,
    focusedGroupPaint,
    groupSubtree,
  ]);
  // Point the ref at the scene the renderer actually holds (set in the layout
  // effect below), not at whatever this render built. In dev StrictMode a
  // render's memo can differ from the committed one, and the focus veil then
  // wrote opacity into a scene nobody draws.

  const graphReady = !!projectId && groups.length > 0;

  useLayoutEffect(() => {
    if (useSvgRenderer || !graphReady) return;
    const el = canvasRef.current;
    if (!el) return;
    const r = createCanvasRenderer();
    rendererRef.current = r;
    r.mount(el);
    r.resize(size.w, size.h, window.devicePixelRatio || 1);
    r.setTheme(resolveTheme());
    r.setGridMass(gridMassRef.current);
    r.setSceneHidden(hideAllSystemsRef.current);
    r.setCamera({ x: panRef.current.x, y: panRef.current.y, k: scaleRef.current });
    return () => {
      r.dispose();
      if (rendererRef.current === r) rendererRef.current = null;
    };
  }, [useSvgRenderer, graphReady]);

  useLayoutEffect(() => {
    if (useSvgRenderer) return;
    rendererRef.current?.resize(
      size.w,
      size.h,
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    );
  }, [useSvgRenderer, size.w, size.h]);

  useLayoutEffect(() => {
    if (useSvgRenderer || !canvasScene) return;
    const r = rendererRef.current;
    if (!r) return;
    r.setTheme(resolveTheme());
    canvasSceneRef.current = canvasScene;
    r.setScene(canvasScene);
    r.setGridMass(gridMassRef.current);
    // Republish the packed positions. Raw bodies are the layout inside each
    // box; writing those here is what split the frames after settle.
    r.setPositions(
      positionsForPaint(packApiRef.current.paintPositions(), nodesRef.current),
    );
  }, [useSvgRenderer, canvasScene, gridMass]);

  useLayoutEffect(() => {
    if (useSvgRenderer) return;
    rendererRef.current?.setSceneHidden(hideAllSystems);
  }, [useSvgRenderer, hideAllSystems]);

  // Force paint caches live DOM handles. Hide/unhide remounts SVG nodes, so
  // rebuild whenever the visible set changes (not only full scene nodeIdSig).
  const visiblePaintSig = useMemo(() => {
    const n = visibleNodes.map((v) => v.id).join(",");
    const e = visibleEdges.map((v) => `${v.from}>${v.to}`).join(",");
    return `${n}|${e}`;
  }, [visibleNodes, visibleEdges]);

  useLayoutEffect(() => {
    if (useSvgRenderer && isForce) {
      paintCacheRef.current = rebuildPaintCache(svgRef.current);
      paintForceSvg(
        paintCacheRef.current,
        packApiRef.current.paintPositions(),
        depthOfForPaint(),
        layeredAllModeRef.current && groupPhysicsRef.current
          ? {
              projectOf: taskProjectMapRef.current,
              hw: NODE_W / 2,
              hh: NODE_H / 2,
              pad: GROUP_BLOB_PAD,
            }
          : null,
        svgRectFrames(),
      );
      if (
        cameraGesturingRef.current &&
        paintCacheRef.current.edges.length > CAMERA_PLAIN_EDGES_MIN
      ) {
        setPaintEdgesPlain(paintCacheRef.current, true);
      }
    }
    if (!useSvgRenderer) paintNow();
    flushCamera();
  }, [
    isForce,
    nodeIdSig,
    edgeSig,
    visiblePaintSig,
    allLayoutGen,
    showEdges,
    layoutTick,
    depthActive,
    graphViewLayer,
    reachBack,
    reachAhead,
    groupPhysics,
    flushCamera,
    useSvgRenderer,
    paintNow,
  ]);

  // Re-apply after any React commit that would write gradient/marker attrs back.
  useLayoutEffect(() => {
    if (
      useSvgRenderer &&
      cameraGesturingRef.current &&
      paintCacheRef.current.edges.length > CAMERA_PLAIN_EDGES_MIN
    ) {
      setPaintEdgesPlain(paintCacheRef.current, true);
    }
  });

  useEffect(() => {
    dragNode.current = null;
  }, [activeGroupId, egoTaskId, allMode]);

  const didFitZoom = useRef(false);
  useEffect(() => {
    if (size.w < 2 || size.h < 2 || !visibleNodes.length) return;
    // A project or group focus eases the camera itself. An instant fit here would snap.
    if (focusedProjectIdRef.current || focusedGroupIdRef.current) {
      didFitZoom.current = true;
      return;
    }
    if (didFitZoom.current) return;
    const b = nodesWorldBounds(packedFitNodes(visibleNodes, layerProjects), 80);
    const bw = Math.max(1, b.maxX - b.minX);
    const bh = Math.max(1, b.maxY - b.minY);
    const midX = (b.minX + b.maxX) / 2;
    const midY = (b.minY + b.maxY) / 2;
    const fitScale = Math.min(
      SCALE_MAX,
      Math.max(SCALE_MIN, Math.min((size.w * 0.92) / bw, (size.h * 0.92) / bh)),
    );
    didFitZoom.current = true;
    scaleRef.current = fitScale;
    panRef.current = {
      x: size.w / 2 - midX * fitScale,
      y: size.h / 2 - midY * fitScale,
    };
    if (panTargetRef.current) {
      panTargetRef.current = { x: panRef.current.x, y: panRef.current.y };
    }
    flushCamera();
  }, [size.w, size.h, visibleNodes.length, flushCamera, visibleNodes, layerProjects]);

  const lastFocusSig = useRef<string | undefined>(undefined);
  useEffect(() => {
    const sig = `${focusedProjectId ?? ""}\n${focusedGroupId ?? ""}`;
    const empty = focusedProjectId == null && focusedGroupId == null;
    if (lastFocusSig.current === undefined && empty) {
      lastFocusSig.current = sig;
      return;
    }
    if (lastFocusSig.current === sig && empty) return;
    lastFocusSig.current = sig;
    const token = startGraphFocusEase(focusedGroupId, focusedProjectId);
    return () => {
      const live = focusEaseRef.current;
      if (live?.token === token && live.raf) cancelAnimationFrame(live.raf);
    };
  }, [focusedProjectId, focusedGroupId]);

  const zoomTo = useCallback((next: number, origin?: { x: number; y: number }) => {
    releaseFocusCameraRef.current();
    zoomTargetRef.current = null;
    zoomAnchorRef.current = null;
    let cx: number;
    let cy: number;
    if (origin) {
      cx = origin.x;
      cy = origin.y;
    } else {
      const rect = containerRectRef.current;
      cx = rect.width > 0 ? rect.width / 2 : size.w / 2;
      cy = rect.height > 0 ? rect.height / 2 : size.h / 2;
    }
    const clamped = Math.min(SCALE_MAX, Math.max(SCALE_MIN, next));
    const prev = scaleRef.current || 1;
    if (Math.abs(clamped - prev) < 1e-6) return;
    applyZoomAboutToPan({ x: cx, y: cy }, prev, clamped);
    scaleRef.current = clamped;
    applyCamera();
  }, [size.w, size.h, applyCamera, applyZoomAboutToPan]);

  const localPoint = (clientX: number, clientY: number) => {
    const rect = containerRectRef.current;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = containerRectRef.current;
    const s = scaleRef.current || 1;
    return {
      x: (clientX - rect.left - panRef.current.x) / s,
      y: (clientY - rect.top - panRef.current.y) / s,
    };
  };

  const hoverCardRef = useRef<HTMLDivElement>(null);
  const hoverNodeIdRef = useRef<string | null>(null);
  const hoverOnRef = useRef(false);
  const hoverPendingIdRef = useRef<string | null>(null);
  const hoverTimerRef = useRef(0);
  const [hoverOn, setHoverOn] = useState(false);
  const [hoverCard, setHoverCard] = useState<{
    name: string;
    description: string;
    pull: number;
  } | null>(null);
  const hoverFadeCss = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "none"
      : `opacity ${HOVER_FADE_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)`,
  );

  const placeHoverCard = (id: string) => {
    const el = hoverCardRef.current;
    if (!el || !hoverOnRef.current) return;
    const n = nodeByIdRef.current.get(id);
    if (!n) return;
    const painted = packApiRef.current.paintPositions();
    const p = painted.get(id) ?? bodiesRef.current.get(id);
    const wx = p?.x ?? n.x;
    const wy = p?.y ?? n.y;
    const depth =
      depthActiveRef.current && n.task
        ? depthTransform(cardLayersRef.current.get(n.task.id) ?? 0)
        : null;
    const rect = screenNodeRect(
      wx,
      wy,
      depth,
      { x: panRef.current.x, y: panRef.current.y, k: scaleRef.current || 1 },
      { left: 0, top: 0 },
    );
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const boundsW = containerRectRef.current.width;
    const boundsH = containerRectRef.current.height;
    let left = rect.x + rect.w / 2 - w / 2;
    let top = rect.y - 8 - h;
    if (top < 8) top = rect.y + rect.h + 8;
    if (boundsW > 0) left = Math.max(8, Math.min(left, boundsW - w - 8));
    if (boundsH > 0) top = Math.max(8, Math.min(top, boundsH - h - 8));
    el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  };

  const hideHoverCard = () => {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = 0;
    }
    hoverPendingIdRef.current = null;
    if (!hoverOnRef.current) return;
    hoverOnRef.current = false;
    hoverNodeIdRef.current = null;
    setHoverOn(false);
  };
  hideHoverRef.current = hideHoverCard;

  const showHoverCard = (id: string) => {
    const n = nodeByIdRef.current.get(id);
    if (!n) return;
    const name = clipHoverText(n.task?.name ?? n.group?.name ?? n.label, HOVER_NAME_CHARS);
    const description = clipHoverText(
      n.task?.description ?? n.group?.body ?? "",
      HOVER_DESC_CHARS,
    );
    hoverNodeIdRef.current = id;
    hoverOnRef.current = true;
    const pull = priorityPullRef.current.get(id) ?? 0;
    setHoverCard((prev) =>
      prev &&
      prev.name === name &&
      prev.description === description &&
      prev.pull === pull
        ? prev
        : { name, description, pull },
    );
    setHoverOn(true);
  };

  syncHoverRef.current = () => {
    const id = hoverNodeIdRef.current;
    if (!hoverOnRef.current || !id) return;
    placeHoverCard(id);
  };

  useLayoutEffect(() => {
    if (!hoverOn) return;
    const id = hoverNodeIdRef.current;
    if (id) placeHoverCard(id);
  }, [hoverOn, hoverCard]);

  useEffect(
    () => () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    },
    [],
  );

  const nodeIdUnderPointer = (clientX: number, clientY: number): string | null => {
    const world = clientToWorld(clientX, clientY);
    if (!useSvgRenderer) {
      const hit = rendererRef.current?.hitTest(world.x, world.y) ?? null;
      if (hit?.kind === "node" || hit?.kind === "pin") return hit.id;
      return null;
    }
    const painted = packApiRef.current.paintPositions();
    const nodes = nodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (!keptByFocus(n)) continue;
      if (n.task && depthOpacityOf(n.task) < 0.15) continue;
      const p = painted.get(n.id) ?? n;
      const depth =
        depthActiveRef.current && n.task
          ? depthTransform(cardLayersRef.current.get(n.task.id) ?? 0)
          : null;
      const vis = depthVisualRect(p.x, p.y, depth);
      if (Math.abs(world.x - vis.cx) <= vis.hw && Math.abs(world.y - vis.cy) <= vis.hh) {
        return n.id;
      }
    }
    return null;
  };

  const hoverBlocked = () =>
    (!!dragNode.current && !dragNode.current.released) ||
    !!dragPan.current ||
    !!marqueeRef.current ||
    cameraGesturingRef.current ||
    shiftHeldRef.current;

  const considerHover = (clientX: number, clientY: number) => {
    if (hoverBlocked()) {
      hideHoverCard();
      return;
    }
    const id = nodeIdUnderPointer(clientX, clientY);
    if (!id) {
      hideHoverCard();
      return;
    }
    if (hoverOnRef.current) {
      if (hoverNodeIdRef.current !== id) showHoverCard(id);
      else placeHoverCard(id);
      return;
    }
    if (hoverPendingIdRef.current === id) return;
    hoverPendingIdRef.current = id;
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = 0;
      if (hoverPendingIdRef.current !== id) return;
      hoverPendingIdRef.current = null;
      if (hoverBlocked()) return;
      showHoverCard(id);
    }, HOVER_DELAY_MS);
  };

  /** Bot-card drops: the task node under the pointer, from the same hit index the clicks use. */
  useEffect(() => {
    if (!active) return;
    return registerDropResolver((clientX, clientY) => {
      const el = containerRef.current;
      if (!el || useSvgRenderer) return null;
      const box = el.getBoundingClientRect();
      if (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom) return null;
      refreshContainerRect();
      const world = clientToWorld(clientX, clientY);
      const hit = rendererRef.current?.hitTest(world.x, world.y) ?? null;
      const n = hit?.kind === "node" ? nodeByIdRef.current.get(hit.id) : null;
      if (!n?.task) return null;
      const p = bodiesRef.current.get(n.id) ?? n;
      const off = packApiRef.current.shiftOf(n.id);
      const depth = depthActiveRef.current
        ? depthTransform(cardLayersRef.current.get(n.task.id) ?? 0)
        : null;
      return {
        taskId: n.task.id,
        rect: screenNodeRect(
          p.x + off.x,
          p.y + off.y,
          depth,
          { x: panRef.current.x, y: panRef.current.y, k: scaleRef.current || 1 },
          { left: box.left, top: box.top },
        ),
      };
    });
  }, [active, useSvgRenderer]);

  const keptByFocus = (n: DrawNode) => {
    const gidFocus = focusedGroupIdRef.current;
    if (gidFocus) {
      return groupSubtreeRef.current?.has(n.task?.groupId ?? n.group?.id ?? "") ?? false;
    }
    const focus = focusedProjectIdRef.current;
    if (!focus) return true;
    const pid = n.task?.projectId ?? n.group?.projectId;
    return !pid || pid === focus;
  };

  const applyMarqueeHits = () => {
    const m = marqueeRef.current;
    if (!m) return;
    const x = Math.min(m.x0, m.x1);
    const y = Math.min(m.y0, m.y1);
    const w = Math.abs(m.x1 - m.x0);
    const h = Math.abs(m.y1 - m.y0);
    if (useSvgRenderer) {
      setMarqueeBox({ x, y, w, h });
      if (!m.moved) return;
      for (const n of nodesRef.current) {
        if (!n.task) continue;
        const p = bodiesRef.current.get(n.id) ?? n;
        const off = packApiRef.current.shiftOf(n.id);
        if (!keptByFocus(n)) continue;
        if (
          rectsOverlap(
            p.x + off.x - NODE_W / 2,
            p.y + off.y - NODE_H / 2,
            NODE_W,
            NODE_H,
            x,
            y,
            w,
            h,
          )
        ) {
          m.hit.add(n.id);
        }
      }
    } else {
      const r = rendererRef.current;
      r?.setOverlay({
        marquee: w + h > 0 ? { x, y, w, h } : null,
      });
      if (!m.moved) return;
      const ids = r?.nodesInRect(x, y, x + w, y + h) ?? [];
      for (const id of ids) {
        const n = nodeByIdRef.current.get(id);
        if (!n?.task || !keptByFocus(n)) continue;
        m.hit.add(id);
      }
    }
    selectTasks([...new Set([...m.base, ...m.hit])]);
  };

  const beginMarquee = (e: React.PointerEvent, seedId: string | null) => {
    e.preventDefault();
    killSelection();
    hideHoverCard();
    dragPan.current = null;
    dragNode.current = null;
    const p = clientToWorld(e.clientX, e.clientY);
    marqueeRef.current = {
      x0: p.x,
      y0: p.y,
      x1: p.x,
      y1: p.y,
      base: [...selectedIdsRef.current],
      hit: new Set(),
      seedId,
      moved: false,
    };
    if (useSvgRenderer) {
      setMarqueeBox({ x: p.x, y: p.y, w: 0, h: 0 });
    } else {
      rendererRef.current?.setOverlay({
        marquee: { x: p.x, y: p.y, w: 0, h: 0 },
      });
      if (containerRef.current) containerRef.current.style.cursor = "crosshair";
    }
    try {
      containerRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onBgPointerDown = (e: React.PointerEvent) => {
    releaseFocusCameraRef.current();
    // Always drop wheel-routing held refs on click (unstick). Marquee uses Shift.
    altHeldRef.current = false;
    ctrlHeldRef.current = false;
    if (altHeld) setAltHeld(false);
    if (ctrlHeld) setCtrlHeld(false);
    refreshContainerRect();

    if (e.button !== 0 && e.pointerType !== "touch") return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size >= 2) {
      e.preventDefault();
      dragPan.current = null;
      dragNode.current = null;
      marqueeRef.current = null;
      if (useSvgRenderer) setMarqueeBox(null);
      else rendererRef.current?.setOverlay({ marquee: null });
      const pts = [...pointersRef.current.values()];
      const dx = pts[0]!.x - pts[1]!.x;
      const dy = pts[0]!.y - pts[1]!.y;
      const mid = localPoint(
        (pts[0]!.x + pts[1]!.x) / 2,
        (pts[0]!.y + pts[1]!.y) / 2,
      );
      pinchRef.current = {
        dist: Math.max(8, Math.hypot(dx, dy)),
        scale: scaleRef.current,
        panX: panRef.current.x,
        panY: panRef.current.y,
        midX: mid.x,
        midY: mid.y,
      };
      panTargetRef.current = { x: panRef.current.x, y: panRef.current.y };
      panReleasedRef.current = false;
      panEaseLastTRef.current = 0;
      beginCameraGesture();
      return;
    }
    if (pointerStartsMarquee(e, shiftHeld)) {
      beginMarquee(e, null);
      return;
    }
    e.preventDefault();
    killSelection();
    panTargetRef.current = { x: panRef.current.x, y: panRef.current.y };
    panReleasedRef.current = false;
    panEaseLastTRef.current = 0;
    dragPan.current = {
      x: panRef.current.x,
      y: panRef.current.y,
      px: e.clientX,
      py: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    hideHoverCard();
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onNodePointerMove = (e: React.PointerEvent) => {
    const drag = dragNode.current;
    if (!drag || drag.released) return;
    e.preventDefault();
    killSelection();
    const s = scaleRef.current || 1;
    const dx = (e.clientX - drag.startX) / s;
    const dy = (e.clientY - drag.startY) / s;
    if (Math.hypot(dx, dy) > 2) {
      if (!drag.moved) {
        dragEaseLastTRef.current = 0;
        releaseFocusCameraRef.current();
        wakeSim();
      }
      drag.moved = true;
    }
    if (!drag.moved) return;
    drag.targetX = drag.origX + drag.startShiftX + dx;
    drag.targetY = drag.origY + drag.startShiftY + dy;
    wakeSim();
    ensureDragEaseRaf();
  };

  const onNodePointerUp = (e: React.PointerEvent) => {
    const drag = dragNode.current;
    if (!drag || drag.released) return;
    const s = scaleRef.current || 1;
    const dx = (e.clientX - drag.startX) / s;
    const dy = (e.clientY - drag.startY) / s;
    const x = drag.origX + drag.startShiftX + dx;
    const y = drag.origY + drag.startShiftY + dy;
    const id = drag.id;
    const moved = drag.moved || Math.hypot(dx, dy) > 2;
    const persistPin = (px: number, py: number) => {
      const ix = snapInt(px);
      const iy = snapInt(py);
      pinnedRef.current.add(id);
      const body = bodiesRef.current.get(id);
      if (body) {
        body.x = ix;
        body.y = iy;
      }
      if (id.startsWith("g:")) setGroupGraphPos(id.slice(2), ix, iy);
      else if (useTaskPinsRef.current) setTaskGraphPos(id, ix, iy);
    };
    const alt = e.altKey || altHeld;
    if (!moved && id && alt) {
      dragNode.current = null;
      if (drag.wasPinned) unlockNode(id);
      else {
        persistPin(drag.origX, drag.origY);
        setPinRev((n) => n + 1);
        wakeSim();
      }
      return;
    }
    if (moved && id) {
      drag.moved = true;
      drag.targetX = x;
      drag.targetY = y;
      drag.released = true;
      wakeSim();
      ensureDragEaseRaf();
      return;
    }
    dragNode.current = null;
    if (id && !drag.wasPinned) pinnedRef.current.delete(id);
    if (id.startsWith("g:")) {
      focusGroupInPlace(id.slice(2));
    } else if (id) {
      if (e.ctrlKey || e.metaKey) toggleTaskSelection(id);
      else focusStep(id);
    }
  };

  const onBgPointerMove = (e: React.PointerEvent) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinchRef.current && pointersRef.current.size >= 2) {
      e.preventDefault();
      killSelection();
      const pts = [...pointersRef.current.values()];
      const dx = pts[0]!.x - pts[1]!.x;
      const dy = pts[0]!.y - pts[1]!.y;
      const dist = Math.max(8, Math.hypot(dx, dy));
      const mid = localPoint(
        (pts[0]!.x + pts[1]!.x) / 2,
        (pts[0]!.y + pts[1]!.y) / 2,
      );
      const pinch = pinchRef.current;
      const dmidX = mid.x - pinch.midX;
      const dmidY = mid.y - pinch.midY;
      pinch.midX = mid.x;
      pinch.midY = mid.y;
      const pt = panTargetRef.current;
      if (pt) {
        pt.x += dmidX;
        pt.y += dmidY;
      } else {
        panTargetRef.current = {
          x: panRef.current.x + dmidX,
          y: panRef.current.y + dmidY,
        };
      }
      const factor = dist / pinch.dist;
      zoomTo(pinch.scale * factor, mid);
      if (dmidX !== 0 || dmidY !== 0) ensurePanEaseRaf();
      return;
    }
    if (marqueeRef.current) {
      e.preventDefault();
      killSelection();
      const p = clientToWorld(e.clientX, e.clientY);
      const m = marqueeRef.current;
      m.x1 = p.x;
      m.y1 = p.y;
      if (Math.hypot(m.x1 - m.x0, m.y1 - m.y0) > 4) m.moved = true;
      applyMarqueeHits();
      return;
    }
    if (dragNode.current && !dragNode.current.released) {
      onNodePointerMove(e);
      if (!useSvgRenderer) updateCanvasHover(e.clientX, e.clientY);
      return;
    }
    const d = dragPan.current;
    if (!d) {
      if (!useSvgRenderer) updateCanvasHover(e.clientX, e.clientY);
      considerHover(e.clientX, e.clientY);
      return;
    }
    e.preventDefault();
    killSelection();
    // Start the pan gesture on the first real move so a plain click never
    // swaps edges or pauses the sim.
    if (!cameraGesturingRef.current) {
      if (e.clientX === d.px && e.clientY === d.py) return;
      beginCameraGesture();
    }
    const pt = panTargetRef.current;
    if (pt) {
      pt.x += e.clientX - d.lastX;
      pt.y += e.clientY - d.lastY;
    } else {
      panTargetRef.current = {
        x: panRef.current.x + (e.clientX - d.lastX),
        y: panRef.current.y + (e.clientY - d.lastY),
      };
    }
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    ensurePanEaseRaf();
  };

  const onBgPointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pinchRef.current) {
      if (pointersRef.current.size < 2) {
        pinchRef.current = null;
        if (panTargetRef.current) {
          panReleasedRef.current = true;
          ensurePanEaseRaf();
        } else {
          flushCamera();
          endCameraGestureSoon();
        }
      }
      return;
    }
    if (marqueeRef.current) {
      const m = marqueeRef.current;
      marqueeRef.current = null;
      if (useSvgRenderer) setMarqueeBox(null);
      else rendererRef.current?.setOverlay({ marquee: null });
      if (!m.moved && m.seedId && !m.seedId.startsWith("g:")) {
        toggleTaskSelection(m.seedId);
      }
      return;
    }
    if (dragNode.current && !dragNode.current.released) {
      onNodePointerUp(e);
      return;
    }
    const d = dragPan.current;
    dragPan.current = null;
    if (d) {
      if (cameraGesturingRef.current && panTargetRef.current) {
        panReleasedRef.current = true;
        ensurePanEaseRaf();
      } else {
        panTargetRef.current = null;
        panReleasedRef.current = false;
        if (cameraGesturingRef.current) {
          flushCamera();
          endCameraGestureSoon();
        }
      }
    }
    if (d && Math.hypot(e.clientX - d.px, e.clientY - d.py) < 4) {
      clearTaskSelection();
      const world = clientToWorld(e.clientX, e.clientY);
      const regions = projectRegionsRef.current;
      let headerId: string | null = null;
      for (let i = regions.length - 1; i >= 0; i--) {
        const r = regions[i];
        if (
          world.x >= r.minX &&
          world.x <= r.maxX &&
          world.y >= r.minY &&
          world.y <= r.minY + REGION_LABEL_H
        ) {
          headerId = r.projectId;
          break;
        }
      }
      if (headerId) {
        setGraphGroupFocus(null);
        setGraphFocus(getGraphFocus() === headerId ? null : headerId);
        setHopperProjectId(headerId);
      }
    }
    if (!useSvgRenderer) updateCanvasHover(e.clientX, e.clientY);
  };

  const onNodePointerDown = (e: React.PointerEvent, n: DrawNode) => {
    e.stopPropagation();
    if (pointerStartsMarquee(e, shiftHeld) && !e.altKey && !altHeld) {
      beginMarquee(e, n.task ? n.id : null);
      return;
    }
    e.preventDefault();
    killSelection();
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
    hideHoverCard();
    const body = bodiesRef.current.get(n.id);
    const ox = body?.x ?? n.x;
    const oy = body?.y ?? n.y;
    packApiRef.current.syncPackProjectOf();
    const off = packApiRef.current.shiftOf(n.id);
    dragNode.current = {
      id: n.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: ox,
      origY: oy,
      startShiftX: off.x,
      startShiftY: off.y,
      moved: false,
      wasPinned: pinnedRef.current.has(n.id),
      targetX: ox + off.x,
      targetY: oy + off.y,
      released: false,
    };
    pinnedRef.current.add(n.id);
    if (body) {
      body.vx = 0;
      body.vy = 0;
    }
  };

  const updateCanvasHover = (clientX: number, clientY: number) => {
    if (useSvgRenderer) return;
    const el = containerRef.current;
    if (!el) return;
    if (shiftHeldRef.current || marqueeRef.current) {
      el.style.cursor = "crosshair";
      el.removeAttribute("title");
      return;
    }
    if (dragNode.current) {
      el.style.cursor = "grab";
      el.removeAttribute("title");
      return;
    }
    const world = clientToWorld(clientX, clientY);
    const hit = rendererRef.current?.hitTest(world.x, world.y) ?? null;
    if (hit?.kind === "pin") {
      el.style.cursor = "pointer";
      el.title = PIN_UNLOCK_TITLE;
    } else if (hit?.kind === "node") {
      el.style.cursor = "grab";
      el.removeAttribute("title");
    } else {
      el.style.cursor = "";
      el.removeAttribute("title");
    }
  };

  releaseFocusCameraRef.current = () => {
    const hopper = hopperCamRef.current;
    if (hopper?.raf) cancelAnimationFrame(hopper.raf);
    hopperCamRef.current = null;
    const ease = focusEaseRef.current;
    if (ease) ease.camera = false;
    if (gestureEndTimerRef.current) {
      clearTimeout(gestureEndTimerRef.current);
      gestureEndTimerRef.current = 0;
    }
    if (cameraGesturingRef.current) {
      cameraGesturingRef.current = false;
      if (useSvgRenderer) setPaintEdgesPlain(paintCacheRef.current, false);
    }
  };

  const onGraphPointerDown = (e: React.PointerEvent) => {
    if (useSvgRenderer) {
      onBgPointerDown(e);
      return;
    }
    refreshContainerRect();
    const world = clientToWorld(e.clientX, e.clientY);
    const hit = rendererRef.current?.hitTest(world.x, world.y) ?? null;
    if (hit?.kind === "pin") {
      e.preventDefault();
      e.stopPropagation();
      unlockNode(hit.id);
      return;
    }
    if (hit?.kind === "node") {
      const n = nodeByIdRef.current.get(hit.id);
      if (n) onNodePointerDown(e, n);
      return;
    }
    onBgPointerDown(e);
  };

  const onGraphDoubleClick = (e: React.MouseEvent) => {
    if (useSvgRenderer) return;
    const world = clientToWorld(e.clientX, e.clientY);
    const hit = rendererRef.current?.hitTest(world.x, world.y) ?? null;
    if (hit?.kind !== "node") return;
    const n = nodeByIdRef.current.get(hit.id);
    if (!n) return;
    e.stopPropagation();
    if (n.kind === "subgroup" && n.group) {
      focusGroupInPlace(n.group.id);
    } else if (n.task) {
      focusStep(n.task.id);
    }
  };

  const onGraphPointerLeave = () => {
    hideHoverCard();
    if (useSvgRenderer) return;
    if (marqueeRef.current || dragNode.current) return;
    const el = containerRef.current;
    if (!el) return;
    if (!shiftHeldRef.current) el.style.cursor = "";
    el.removeAttribute("title");
  };

  const onWheel = (e: React.WheelEvent) => {
    const marquee = !!marqueeRef.current;
    const mode = wheelMode(e, {
      ctrlHeld: ctrlHeldRef.current,
      altHeld: altHeldRef.current,
      depthActive,
      marquee,
    });
    if (mode === "none") {
      if (marquee) e.preventDefault();
      return;
    }

    // Latch cleanup is a wheel signal (Shift cancels both; Ctrl unlatches if
    // the event reports it up). Alt never unlatches from e.altKey (Windows).
    // Only setState when the latch actually changes — never on a zoom tick.
    const nextHeld = wheelHeldAfter(e, {
      ctrlHeld: ctrlHeldRef.current,
      altHeld: altHeldRef.current,
    });
    if (nextHeld.ctrlHeld !== ctrlHeldRef.current) {
      ctrlHeldRef.current = nextHeld.ctrlHeld;
      setCtrlHeld(nextHeld.ctrlHeld);
    }
    if (nextHeld.altHeld !== altHeldRef.current) {
      altHeldRef.current = nextHeld.altHeld;
      setAltHeld(nextHeld.altHeld);
    }

    e.preventDefault();
    switch (mode) {
      case "reachBack": {
        // Physical Ctrl → ↑ desired. Held Ctrl always consumes scroll (no Z/zoom).
        const step = e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
        if (step !== 0) {
          const live = depthLiveRef.current;
          const nextBack = Math.max(
            0,
            Math.min(live.reachBackSetMax, live.reachBackDesired + step),
          );
          if (nextBack !== live.reachBackDesired) {
            live.reachBackDesired = nextBack;
            scheduleDepthSettings({
              graphDepthReachBack:
                nextBack >= live.reachBackSetMax ? DEPTH_REACH_SET_MAX : nextBack,
            });
            flashReachTip(
              nextBack,
              live.reachBackMax,
              live.reachAheadDesired,
              live.reachAheadMax,
            );
          }
          // At bound: still consume — do not fall through to Z/zoom.
        }
        break;
      }
      case "reachAhead": {
        // Physical Alt → ↓ desired. Same: held Alt always consumes scroll.
        const step = e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
        if (step !== 0) {
          const live = depthLiveRef.current;
          const nextAhead = Math.max(
            0,
            Math.min(live.reachAheadSetMax, live.reachAheadDesired + step),
          );
          if (nextAhead !== live.reachAheadDesired) {
            live.reachAheadDesired = nextAhead;
            scheduleDepthSettings({ graphDepthReachAhead: nextAhead });
            flashReachTip(
              live.reachBackDesired,
              live.reachBackMax,
              nextAhead,
              live.reachAheadMax,
            );
          }
        }
        break;
      }
      case "zoom": {
        // Plain wheel, pinch, or Shift with depth off. wheelDeltaPx uses
        // deltaY || deltaX so a Shift remap (deltaY=0) still zooms.
        releaseFocusCameraRef.current();
        const pixels = wheelDeltaPx(e);
        if (pixels !== 0) {
          markCameraMoving();
          const pt = localPoint(e.clientX, e.clientY);
          const from = zoomTargetRef.current ?? scaleRef.current;
          const next = Math.min(
            SCALE_MAX,
            Math.max(SCALE_MIN, from * Math.exp(-pixels * ZOOM_WHEEL_K)),
          );
          zoomTargetRef.current = next;
          zoomAnchorRef.current = pt;
          applyCamera();
        }
        break;
      }
      case "focusZ": {
        // Shift+scroll → focus Z. Shift+wheel is often deltaX-only.
        const delta = e.deltaY || e.deltaX;
        const step = delta < 0 ? -1 : delta > 0 ? 1 : 0;
        if (step !== 0) {
          const live = depthLiveRef.current;
          const nextZ = Math.max(0, Math.min(live.maxWave, live.viewLayer + step));
          if (nextZ !== live.viewLayer) {
            live.viewLayer = nextZ;
            scheduleDepthSettings({ graphViewLayer: nextZ });
          }
        }
        break;
      }
    }
  };

  if (!projectId) {
    return (
      <EmptyState
        title="No system selected"
        description="Select a system from the sidebar."
      />
    );
  }

  if (!groups.length) {
    return (
      <EmptyState
        title="No processes yet"
        description="Create a process in Edit outline — every step lives on a process layer."
      >
        <Button size="sm" onClick={() => openEditOutline()}>
          <ListTodo className="h-3.5 w-3.5" />
          Edit outline
        </Button>
      </EmptyState>
    );
  }

  const svgFocusVeil = (id: string) => {
    const n = nodeById.get(id);
    if (focusedGroupId) {
      return groupSubtree?.has(n?.task?.groupId ?? n?.group?.id ?? "") ? 1 : 0;
    }
    return graphFocusTarget(
      n?.task?.projectId ?? n?.group?.projectId ?? taskProjectMap.get(id),
      focusedProjectId,
    );
  };

  const watermarkName = egoCenter
    ? egoCenter.name
    : allMode
      ? ""
      : (activeGroup?.name ?? "");

  const resetBtn = (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 gap-1 px-2"
      onClick={relayout}
      title="Unpin every node and let forces settle again"
    >
      <RefreshCw className={cn("h-3.5 w-3.5", simRunning && "animate-spin")} />
      <span className="hidden sm:inline">Reset layout</span>
    </Button>
  );

  const forceBtn = isForce ? (
    <Button
      size="sm"
      variant={showForces ? "secondary" : "ghost"}
      className="h-7 gap-1 px-2"
      onClick={() => setShowForces((v) => !v)}
      title="Show force sliders"
    >
      <SlidersHorizontal className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Forces</span>
    </Button>
  ) : null;

  const jostleBtn = isForce ? (
    <Button
      size="sm"
      variant={showJostle ? "secondary" : "ghost"}
      className="h-7 gap-1 px-2"
      onClick={() => setShowJostle((v) => !v)}
      title="Jostle — kick nodes to uncross the graph"
    >
      <Dices className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Jostle</span>
    </Button>
  ) : null;

  const edgesBtn = (
    <Button
      size="sm"
      variant={showEdges ? "secondary" : "ghost"}
      className="h-7 gap-1 px-2"
      onClick={() => setShowEdges((v) => !v)}
      title="Edge thickness and fade"
    >
      <Minus className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Edges</span>
    </Button>
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden overscroll-none">
      <HopPager
        presence="top"
        open
        label={
          hopperKind === "step"
            ? (selectedTask?.name ?? "")
            : hopperKind === "process"
              ? (focusedGroup?.name ?? "")
              : (hopperProject?.name ?? "")
        }
        color={
          hopperKind === "step"
            ? null
            : hopperKind === "process"
              ? focusedGroup
                ? groupColor(focusedGroup.id, groups)
                : null
              : hopperProject
                ? projectColor(hopperProject, layerFolders)
                : null
        }
        ariaLabel={
          hopperKind === "step"
            ? "Steps in this process"
            : hopperKind === "process"
              ? "Processes in this system"
              : "Systems"
        }
        prevAriaLabel={
          hopperKind === "step"
            ? "Previous step"
            : hopperKind === "process"
              ? "Previous Process"
              : "Previous System"
        }
        nextAriaLabel={
          hopperKind === "step"
            ? "Next step"
            : hopperKind === "process"
              ? "Next Process"
              : "Next System"
        }
        items={
          hopperKind === "step"
            ? stepSiblings.map((t) => ({ id: t.id, label: t.name }))
            : hopperKind === "process"
              ? processSiblings.map((g) => ({
                  id: g.id,
                  label: g.name,
                  color: groupColor(g.id, groups),
                }))
              : layerProjects.map((p) => ({
                  id: p.id,
                  label: p.name,
                  color: projectColor(p, layerFolders),
                }))
        }
        currentId={
          hopperKind === "step"
            ? (selectedTask?.id ?? null)
            : hopperKind === "process"
              ? focusedGroupId
              : currentHopperId
        }
        onPick={
          hopperKind === "step"
            ? (id) => focusStep(id)
            : hopperKind === "process"
              ? (id) => focusGroupInPlace(id)
              : (id) => hopToSystem(id)
        }
        onPrev={
          hopperKind === "step"
            ? stepPagerPrev
              ? () => focusStep(stepPagerPrev.id)
              : null
            : hopperKind === "process"
              ? processPrev
                ? () => focusGroupInPlace(processPrev.id)
                : null
              : hopperPrevId
                ? () => hopToSystem(hopperPrevId)
                : null
        }
        onNext={
          hopperKind === "step"
            ? stepPagerNext
              ? () => focusStep(stepPagerNext.id)
              : null
            : hopperKind === "process"
              ? processNext
                ? () => focusGroupInPlace(processNext.id)
                : null
              : hopperNextId
                ? () => hopToSystem(hopperNextId)
                : null
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-[11px] text-muted-foreground sm:px-4">
        {egoTaskId && egoCenter ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2"
              onClick={() => {
                setEgoTaskId(null);
                settledKey.current = "";
                setLivePos(new Map());
                dragNode.current = null;
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All nodes
            </Button>
            <span className="text-foreground">
              Ego: <strong>{egoCenter.name}</strong>
            </span>
            <span className="hidden sm:inline">
              In = depends on · Out = precedes
            </span>
            {resetBtn}
            {forceBtn}
            {jostleBtn}
            {edgesBtn}
          </>
        ) : (
          <>
            <span className="font-medium text-foreground/80">All nodes</span>
            {resetBtn}
            {forceBtn}
            {jostleBtn}
            {edgesBtn}
            {depthActive && (
              <>
                <span
                  className="rounded-md border border-border bg-card/80 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                  title="Focus / max depth — Shift+scroll on graph (scroll zooms)"
                  onWheel={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const sign = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
                    if (sign === 0) return;
                    const live = depthLiveRef.current;
                    const nextZ = Math.max(
                      0,
                      Math.min(live.maxWave, live.viewLayer + sign),
                    );
                    if (nextZ === live.viewLayer) return;
                    live.viewLayer = nextZ;
                    scheduleDepthSettings({ graphViewLayer: nextZ });
                  }}
                >
                  Z {graphViewLayer}/{maxWave}
                </span>
                <span
                  className="rounded-md border border-border bg-card/80 px-2 py-0.5 font-mono text-[10px] text-foreground"
                  title="Reach back — Ctrl+scroll on graph (up + / down −)"
                  onWheel={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const sign = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
                    if (sign === 0) return;
                    const live = depthLiveRef.current;
                    const next = Math.max(
                      0,
                      Math.min(live.reachBackSetMax, live.reachBackDesired + sign),
                    );
                    if (next === live.reachBackDesired) return;
                    live.reachBackDesired = next;
                    scheduleDepthSettings({
                      graphDepthReachBack:
                        next >= live.reachBackSetMax
                          ? DEPTH_REACH_SET_MAX
                          : next,
                    });
                    flashReachTip(
                      next,
                      live.reachBackMax,
                      live.reachAheadDesired,
                      live.reachAheadMax,
                    );
                  }}
                >
                  ↑<span className="font-bold">{reachBackDesired}</span>
                  {reachBackCut > 0 && (
                    <span className="text-red-500">−{reachBackCut}</span>
                  )}
                </span>
                <span
                  className="rounded-md border border-border bg-card/80 px-2 py-0.5 font-mono text-[10px] text-foreground"
                  title="Reach ahead — Alt+scroll on graph (up + / down −)"
                  onWheel={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const sign = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
                    if (sign === 0) return;
                    const live = depthLiveRef.current;
                    const next = Math.max(
                      0,
                      Math.min(
                        live.reachAheadSetMax,
                        live.reachAheadDesired + sign,
                      ),
                    );
                    if (next === live.reachAheadDesired) return;
                    live.reachAheadDesired = next;
                    scheduleDepthSettings({ graphDepthReachAhead: next });
                    flashReachTip(
                      live.reachBackDesired,
                      live.reachBackMax,
                      next,
                      live.reachAheadMax,
                    );
                  }}
                >
                  ↓<span className="font-bold">{reachAheadDesired}</span>
                  {reachAheadCut > 0 && (
                    <span className="text-red-500">−{reachAheadCut}</span>
                  )}
                </span>
              </>
            )}
          </>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <div ref={findWrapRef} className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={findQ}
              placeholder="Find node…"
              aria-label="Find node on this graph"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-7 w-36 rounded-md border border-border bg-card pl-6 pr-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary sm:w-44"
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => {
                setFindQ(e.target.value);
                setFindOpen(true);
                setFindHi(0);
              }}
              onFocus={() => {
                if (findQ.trim()) setFindOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setFindOpen(false);
                  setFindQ("");
                  e.currentTarget.blur();
                  return;
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setFindOpen(true);
                  setFindHi((i) =>
                    findHits.length ? Math.min(findHits.length - 1, i + 1) : 0,
                  );
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setFindHi((i) => Math.max(0, i - 1));
                  return;
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  const hit = findHits[findHi] ?? findHits[0];
                  if (hit) jumpToNode(hit.id);
                }
              }}
            />
            {findOpen && findQ.trim() !== "" && (
              <div className="absolute right-0 top-[calc(100%+4px)] z-30 w-52 overflow-hidden rounded-lg border border-border bg-card py-1 shadow-lg">
                {findHits.length === 0 ? (
                  <p className="px-2.5 py-2 text-[11px] text-muted-foreground">
                    Not on this graph
                  </p>
                ) : (
                  findHits.map((hit, i) => (
                    <button
                      key={hit.id}
                      type="button"
                      className={cn(
                        "block w-full min-w-0 px-2.5 py-1.5 text-left text-[11px]",
                        i === findHi
                          ? "bg-secondary text-foreground"
                          : "text-foreground/90 hover:bg-secondary/70",
                      )}
                      onMouseEnter={() => setFindHi(i)}
                      onClick={() => jumpToNode(hit.id)}
                    >
                      <MiddleTruncate className="text-[11px]">{hit.label}</MiddleTruncate>
                      {hit.project ? (
                        <span className="mt-0.5 block text-[10px] text-muted-foreground">
                          <MiddleTruncate>{hit.project}</MiddleTruncate>
                        </span>
                      ) : null}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <IconButton
            size="icon-xs"
            type="button"
            className="h-7 w-7"
            variant={hideAllSystems ? "secondary" : "ghost"}
            aria-pressed={hideAllSystems}
            aria-label={hideAllSystems ? "Show all Systems" : "Hide all Systems"}
            title={hideAllSystems ? "Show all Systems" : "Hide all Systems"}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setHideAllSystems((v) => !v)}
          >
            {hideAllSystems ? <EyeOff /> : <Eye />}
          </IconButton>
          <span
            className={cn(
              "text-[10px] tabular-nums",
              simRunning ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {simRunning && isForce ? "Settling" : isForce ? "Settled" : "Placed"}
          </span>
          <span className="hidden text-[10px] text-muted-foreground sm:inline">
            Hold a node to drag
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-[3px] w-5 rounded-full bg-primary" />
            In
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-[3px] w-5 rounded-full"
              style={{
                background:
                  "color-mix(in oklab, var(--app-accent) 55%, white)",
              }}
            />
            Out
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-[3px] w-5 rounded-full bg-primary/70" />
            Utilize
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-[3px] w-5 rounded-full"
              style={{
                background:
                  "repeating-linear-gradient(90deg, var(--app-accent), var(--app-accent) 4px, transparent 4px, transparent 7px)",
              }}
            />
            May utilize
          </span>
        </span>
      </div>

      <div
        ref={containerRef}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-[var(--app-bg,#0e1016)]"
        style={{
          userSelect: "none",
          WebkitUserSelect: "none",
          cursor: shiftHeld || (useSvgRenderer && marqueeBox) ? "crosshair" : undefined,
        }}
        onPointerDown={onGraphPointerDown}
        onPointerMove={onBgPointerMove}
        onPointerUp={onBgPointerUp}
        onPointerCancel={onBgPointerUp}
        onDoubleClick={onGraphDoubleClick}
        onPointerLeave={onGraphPointerLeave}
        onWheel={onWheel}
        onDragStart={(e) => e.preventDefault()}
      >
        <div
          ref={hoverCardRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute left-0 top-0 z-30 w-max max-w-[16rem] rounded-[10px] border border-border bg-card px-2.5 py-1.5",
            hoverOn ? "opacity-100" : "opacity-0",
          )}
          style={{ transition: hoverFadeCss.current }}
        >
          {hoverCard ? (
            <>
              <div className="text-[12px] font-medium leading-snug text-foreground">
                {hoverCard.name}
              </div>
              {hoverCard.description ? (
                <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                  {hoverCard.description}
                </div>
              ) : null}
              {hoverCard.pull > 0 ? (
                <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                  Pull {hoverCard.pull.toFixed(2)}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        {reachTip && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-30 rounded-md border border-border bg-card/95 px-2 py-1 font-mono text-[10px] text-foreground shadow-sm">
            {reachTip}
          </div>
        )}
        <FloatPresence open={isForce && showForces}>
          <GraphForcePanel
            paramsRef={forceParamsRef}
            groupPhysicsRef={groupPhysicsRef}
            groupPullRef={groupPullRef}
            onWake={wakeSim}
            onLookChange={onLookChange}
          />
        </FloatPresence>
        <FloatPresence open={isForce && showJostle}>
          <GraphJostlePanel paramsRef={jostleParamsRef} onJostle={jostle} />
        </FloatPresence>
        <FloatPresence open={showEdges}>
          <GraphEdgePanel onEdgeStyle={onEdgeStyle} />
        </FloatPresence>
        {(allMode || !!egoTaskId) ? (
          <GraphGroupLegend
            rows={legendRows}
            allGroups={groups}
            hiddenIds={hiddenGroupIds}
            isEffectivelyHidden={isEffectivelyHidden}
            onToggle={toggleHiddenGroup}
            selectedId={focusedGroupId}
            onSelect={focusGroupInPlace}
          />
        ) : null}

        {useSvgRenderer ? (
          <div ref={graphGridRef} aria-hidden className="graph-dot-grid" />
        ) : null}

        {watermarkName ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="select-none text-5xl font-semibold tracking-tight text-foreground/[0.04] sm:text-7xl">
              {watermarkName}
            </span>
          </div>
        ) : null}

        {useSvgRenderer ? (
        <svg
          ref={svgRef}
          className="absolute inset-0 h-full w-full select-none"
          color="var(--app-accent)"
          style={{ userSelect: "none" }}
        >
          <defs>
            <marker
              id={`${paintId}-arrow-dep`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path d="M 0 1.2 L 10 5 L 0 8.8 z" fill="var(--app-accent)" />
            </marker>
            <marker
              id={`${paintId}-arrow-out`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path
                d="M 0 1.2 L 10 5 L 0 8.8 z"
                fill="color-mix(in oklab, var(--app-accent) 55%, white)"
              />
            </marker>
          </defs>
          <g ref={cameraGRef} style={{ willChange: "transform" }}>
            <g
              style={{
                opacity: hideAllSystems ? 0 : 1,
                transition: HIDE_SYSTEMS_CSS,
                pointerEvents: hideAllSystems ? "none" : undefined,
              }}
            >
            {layeredAllMode &&
              projectRegions.map((r) => {
                const project = layerProjects.find((p) => p.id === r.projectId);
                const tint = tintByProjectId.get(r.projectId);
                const fill = graphRegionFill(appearanceTheme === "light", inkVivid);
                const stroke =
                  appearanceTheme === "light"
                    ? PAPER_RULE
                    : (tint ?? "var(--app-border, #2a2e38)");
                return (
                  <g
                    key={r.projectId}
                    pointerEvents="none"
                    style={{
                      opacity: focusedGroupId
                        ? r.projectId === focusedGroupProjectId
                          ? 1
                          : 0
                        : graphFocusTarget(r.projectId, focusedProjectId),
                      transition: focusFadeCss.current,
                    }}
                  >
                    {groupPhysics ? (
                      <path
                        data-region-frame={r.projectId}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={appearanceTheme === "light" ? 1 : 1.5}
                        opacity={appearanceTheme === "light" ? 1 : 0.85}
                      />
                    ) : (
                      // Geometry comes from paintForceSvg (eased wrap), not React.
                      <rect
                        data-region-frame={r.projectId}
                        rx={12}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={appearanceTheme === "light" ? 1 : 1.5}
                        vectorEffect="non-scaling-stroke"
                        opacity={appearanceTheme === "light" ? 1 : 0.85}
                      />
                    )}
                    <circle
                      data-region-dot={r.projectId}
                      cx={groupPhysics ? r.minX + 14 : undefined}
                      cy={groupPhysics ? r.minY + 16 : undefined}
                      r={4}
                      fill={tint ?? "var(--app-accent)"}
                    />
                    <text
                      data-region-label={r.projectId}
                      x={groupPhysics ? r.minX + 24 : undefined}
                      y={groupPhysics ? r.minY + 20 : undefined}
                      fill={
                        appearanceTheme === "light"
                          ? PAPER_INK
                          : "color-mix(in oklab, var(--app-fg, #e8eaed) 72%, transparent)"
                      }
                      fontSize={11}
                      fontWeight={600}
                    >
                      {project?.name ?? "System"}
                    </text>
                  </g>
                );
              })}
            <g id="edges" style={{ pointerEvents: "none" }}>
              {visibleEdges.map((e) => {
                const a = nodeById.get(e.from);
                const b = nodeById.get(e.to);
                if (!a || !b) return null;
                const depthA = depthOpacityOf(a.task);
                const depthB = depthOpacityOf(b.task);
                if (depthActive && (depthA <= 0 || depthB <= 0)) return null;
                const depthOp = Math.min(depthA, depthB);
                const edgeFaded =
                  !!(a.task && fadedIds.has(a.task.id)) ||
                  !!(b.task && fadedIds.has(b.task.id));
                const dashed = e.kind === "mayUtilize";
                const layerA = a.task ? (cardLayers.get(a.task.id) ?? 0) : 0;
                const layerB = b.task ? (cardLayers.get(b.task.id) ?? 0) : 0;
                const depthRectA = depthActive ? depthTransform(layerA) : null;
                const depthRectB = depthActive ? depthTransform(layerB) : null;
                const va = depthVisualRect(a.x, a.y, depthRectA);
                const vb = depthVisualRect(b.x, b.y, depthRectB);
                const start = rectEdge(
                  { x: vb.cx, y: vb.cy },
                  { x: va.cx, y: va.cy },
                  va.hw,
                  va.hh,
                );
                const end = rectEdge(
                  { x: va.cx, y: va.cy },
                  { x: vb.cx, y: vb.cy },
                  vb.hw,
                  vb.hh,
                );
                const leaving = hasSel && selectedSet.has(e.from);
                const arriving = hasSel && selectedSet.has(e.to);
                const baseColor =
                  edgeStyle.groupColor && a.badgeColor
                    ? a.badgeColor
                    : "var(--app-accent)";
                const outShade = `color-mix(in oklab, ${baseColor} 55%, white)`;
                const inShade = baseColor;
                const gid = `${paintId}-eg-${e.from}-${e.to}-${e.kind ?? "dep"}`;
                const fadeEnd = Math.max(0, Math.min(100, edgeStyle.fade));
                const baseW = 0.7 + (edgeStyle.width / 100) * 3.6;
                const strokeW =
                  e.kind === "mayUtilize"
                    ? baseW * 0.7
                    : e.kind === "utilize"
                      ? baseW * 0.85
                      : baseW;
                const solidStroke = hasSel
                  ? leaving
                    ? outShade
                    : arriving
                      ? inShade
                      : "color-mix(in oklab, var(--app-accent) 28%, transparent)"
                  : baseColor;
                const stroke = hasSel ? solidStroke : `url(#${gid})`;
                const edgeVeil =
                  svgFocusVeil(e.from) === 0 || svgFocusVeil(e.to) === 0 ? 0 : 1;
                return (
                  <g
                    key={`${e.from}->${e.to}:${e.kind ?? "dep"}`}
                    style={{ opacity: edgeVeil, transition: focusFadeCss.current }}
                  >
                    {!hasSel && (
                      <defs>
                        <linearGradient
                          id={gid}
                          gradientUnits="userSpaceOnUse"
                          x1={start.x}
                          y1={start.y}
                          x2={end.x}
                          y2={end.y}
                        >
                          <stop offset="0%" stopColor={inShade} />
                          <stop
                            offset={`${Math.max(0, fadeEnd - 3)}%`}
                            stopColor={inShade}
                          />
                          <stop offset={`${fadeEnd}%`} stopColor={outShade} />
                          <stop offset="100%" stopColor={outShade} />
                        </linearGradient>
                        <marker
                          id={`${gid}-arr`}
                          viewBox="0 0 10 10"
                          refX="9"
                          refY="5"
                          markerWidth="8"
                          markerHeight="8"
                          orient="auto"
                          markerUnits="userSpaceOnUse"
                        >
                          <path
                            d="M 0 1.2 L 10 5 L 0 8.8 z"
                            fill={outShade}
                          />
                        </marker>
                      </defs>
                    )}
                    {hasSel && (
                      <defs>
                        <marker
                          id={`${gid}-arr`}
                          viewBox="0 0 10 10"
                          refX="9"
                          refY="5"
                          markerWidth="8"
                          markerHeight="8"
                          orient="auto"
                          markerUnits="userSpaceOnUse"
                        >
                          <path
                            d="M 0 1.2 L 10 5 L 0 8.8 z"
                            fill={leaving ? outShade : inShade}
                          />
                        </marker>
                      </defs>
                    )}
                    <line
                      data-from={e.from}
                      data-to={e.to}
                      data-gid={gid}
                      data-plain-stroke={hasSel ? solidStroke : baseColor}
                      data-full-stroke={stroke}
                      data-full-marker={`url(#${gid}-arr)`}
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                      stroke={stroke}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                      strokeDasharray={dashed ? "7 5" : undefined}
                      markerEnd={`url(#${gid}-arr)`}
                      opacity={
                        Math.min(
                          depthOp,
                          edgeFaded
                            ? 0.28
                            : hasSel && !leaving && !arriving
                              ? 0.35
                              : e.kind === "mayUtilize"
                                ? 0.7
                                : e.kind === "utilize"
                                  ? 0.85
                                  : 0.95,
                        )
                      }
                    />
                  </g>
                );
              })}
            </g>
            <g id="nodes">
              {visibleNodes.map((n) => {
                const isCenter = n.kind === "center";
                const isSub = n.kind === "subgroup";
                const w = NODE_W;
                const h = NODE_H;
                const depthOp = depthOpacityOf(n.task);
                if (depthActive && depthOp <= 0) return null;
                const cardLayer =
                  depthActive && n.task
                    ? (cardLayers.get(n.task.id) ?? 0)
                    : 0;
                const depth = depthActive
                  ? depthTransform(cardLayer)
                  : { scale: 1, ty: 0 };
                const depthScale = depth.scale;
                const depthTy = depth.ty;
                const depthPointer = !depthActive || depthOp >= 0.15;
                const x = n.x - w / 2;
                const y = n.y - h / 2 + depthTy;
                const faded = !!(n.task && fadedIds.has(n.task.id));
                const done = n.task?.status === "completed";
                const nodeSel = !!(n.task && selectedSet.has(n.task.id));
                const onFocusFloor =
                  depthActive &&
                  !!n.task &&
                  cardLayer === graphViewLayer;
                // Focus floor stays fully opaque — don't let unfinished-deps fade pull it down.
                const nodeOpacity = onFocusFloor
                  ? 1
                  : Math.min(faded ? 0.72 : 1, depthOp);
                const nodeVeil = svgFocusVeil(n.id);
                const shadeOn =
                  !!focusedGroupPaint &&
                  !!groupSubtree?.has(n.task?.groupId ?? n.group?.id ?? "");
                return (
                  <g
                    key={n.id}
                    data-nid={n.id}
                    transform={`translate(${x} ${y}) scale(${depthScale})`}
                    onPointerDown={(e) => onNodePointerDown(e, n)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (n.kind === "subgroup" && n.group) {
                        focusGroupInPlace(n.group.id);
                      } else if (n.task) {
                        focusStep(n.task.id);
                      }
                    }}
                    style={{
                      cursor: "grab",
                      pointerEvents: depthPointer && nodeVeil > 0 ? undefined : "none",
                      opacity: nodeVeil,
                      transition: focusFadeCss.current,
                    }}
                  >
                    <rect
                      width={w}
                      height={h}
                      rx={10}
                      fill={
                        shadeOn
                          ? groupFocusCardFill(
                              focusedGroupPaint!,
                              appearanceTheme === "light",
                              faded,
                              graphCardFill(appearanceTheme === "light", inkVivid),
                              inkVivid,
                            )
                          : appearanceTheme === "light" || !n.projectTint
                            ? graphCardFill(appearanceTheme === "light", inkVivid)
                            : projectCardTintFill(
                                n.projectTint,
                                faded,
                                false,
                                inkVivid,
                                graphCardFill(false, inkVivid),
                              )
                      }
                      style={{
                        transition: "fill 300ms cubic-bezier(0.22,0.61,0.36,1)",
                      }}
                      stroke={
                        appearanceTheme === "light"
                          ? nodeSel || findId === n.id
                            ? PAPER_EDGE
                            : PAPER_RULE
                          : nodeSel || findId === n.id
                            ? "var(--app-accent)"
                            : onFocusFloor
                              ? "color-mix(in oklab, var(--app-accent) 40%, var(--app-border, #2a2e38))"
                              : isSub
                                ? (n.badgeColor ?? "var(--app-accent)")
                                : isCenter
                                  ? "color-mix(in oklab, var(--app-accent) 55%, transparent)"
                                  : "var(--app-border, #2a2e38)"
                      }
                      strokeWidth={
                        nodeSel || findId === n.id
                          ? 1.8
                          : isCenter || isSub
                            ? 1.8
                            : onFocusFloor
                              ? 1.4
                              : 1.25
                      }
                      opacity={nodeOpacity}
                    />
                    <circle
                      cx={14}
                      cy={h / 2}
                      r={4.5}
                      fill={n.badgeColor ?? "#6b7280"}
                    />
                    {n.pinned && (
                      <g
                        data-pin-unlock={n.id}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          ev.preventDefault();
                          unlockNode(n.id);
                        }}
                        style={{ cursor: "pointer" }}
                      >
                        <title>Unlock — let forces move this node</title>
                        <circle
                          cx={w - 12}
                          cy={h - 11}
                          r={10}
                          fill="var(--app-card, #151820)"
                          fillOpacity={0.01}
                        />
                        <circle
                          cx={w - 12}
                          cy={h - 11}
                          r={3.2}
                          fill="var(--app-accent)"
                        />
                      </g>
                    )}
                    <text
                      x={26}
                      y={h / 2 + 4}
                      fill={
                        appearanceTheme === "light"
                          ? done
                            ? "#8A8680"
                            : PAPER_INK
                          : faded
                            ? "color-mix(in oklab, var(--app-fg, #e8eaed) 52%, transparent)"
                            : done
                              ? "color-mix(in oklab, var(--app-fg, #e8eaed) 28%, transparent)"
                              : "var(--app-fg, #e8eaed)"
                      }
                      fontSize={12}
                      fontWeight={isSub ? 600 : 500}
                      style={{
                        userSelect: "none",
                        textDecoration: done ? "line-through" : undefined,
                      }}
                    >
                      {fitGraphLabel(n.label, isSub ? 600 : 500, graphFontFamily)}
                    </text>
                  </g>
                );
              })}
            </g>
            </g>
            {marqueeBox && marqueeBox.w + marqueeBox.h > 0 && (
              <rect
                x={marqueeBox.x}
                y={marqueeBox.y}
                width={marqueeBox.w}
                height={marqueeBox.h}
                fill="color-mix(in oklab, var(--app-accent) 16%, transparent)"
                stroke="var(--app-accent)"
                strokeWidth={1.2 / (scaleRef.current || 1)}
                strokeDasharray={`${5 / (scaleRef.current || 1)} ${3 / (scaleRef.current || 1)}`}
                pointerEvents="none"
              />
            )}
          </g>
        </svg>
        ) : (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full select-none"
          style={{ userSelect: "none", display: "block" }}
        />
        )}

        <div
          className="absolute inset-x-3 bottom-3 z-20 flex items-center gap-1 rounded-lg border border-border bg-card/95 p-1 shadow-lg md:inset-x-auto md:right-3"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <Button
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 shrink-0"
            onClick={() => {
              markCameraMoving();
              zoomTo(scaleRef.current - 0.15);
            }}
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <input
            ref={zoomSliderRef}
            type="range"
            min={SCALE_MIN}
            max={SCALE_MAX}
            step={0.02}
            defaultValue="1"
            aria-label="Zoom"
            onPointerDown={() => beginCameraGesture()}
            onPointerUp={() => endCameraGestureSoon()}
            onPointerCancel={() => endCameraGestureSoon()}
            onChange={(e) => {
              markCameraMoving();
              zoomTo(Number(e.target.value));
            }}
            className="tint-slider h-6 min-w-0 flex-1 cursor-pointer md:w-28 md:flex-none"
          />
          <Button
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 shrink-0"
            onClick={() => {
              markCameraMoving();
              zoomTo(scaleRef.current + 0.15);
            }}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {selectedTask && (relatedNeedsGroups.length > 0 || relatedNeededByGroups.length > 0) && (
        <div className="flex flex-wrap gap-3 border-t border-border px-3 py-2 text-[11px] sm:px-4">
          {relatedNeedsGroups.length > 0 && (
            <div className="min-w-0">
              <span className="text-muted-foreground">Needs · </span>
              {relatedNeedsGroups.map((g) => (
                <button
                  key={g.groupId}
                  type="button"
                  className="mr-2 text-foreground hover:underline"
                  onClick={() => focusGroupInPlace(g.groupId)}
                >
                  {groups.find((x) => x.id === g.groupId)?.name ?? "Process"}
                  <span className="text-muted-foreground">
                    {" "}
                    ({g.names.join(", ")})
                  </span>
                </button>
              ))}
            </div>
          )}
          {relatedNeededByGroups.length > 0 && (
            <div className="min-w-0">
              <span className="text-muted-foreground">Needed by · </span>
              {relatedNeededByGroups.map((g) => (
                <button
                  key={g.groupId}
                  type="button"
                  className="mr-2 text-foreground hover:underline"
                  onClick={() => focusGroupInPlace(g.groupId)}
                >
                  {groups.find((x) => x.id === g.groupId)?.name ?? "Process"}
                  <span className="text-muted-foreground">
                    {" "}
                    ({g.names.join(", ")})
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <GraphFpsOverlay active={active} />
    </div>
  );
}
