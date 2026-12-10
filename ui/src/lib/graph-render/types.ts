import type { ForceBody } from "../graph-forces";

/** Camera: world pan then uniform zoom. Matches SVG `translate(x,y) scale(k)`. */
export type Cam = {
  /** Pan X in CSS pixels (pre-zoom). */
  x: number;
  /** Pan Y in CSS pixels (pre-zoom). */
  y: number;
  /** Zoom scale k (graph view clamps 0.25–2.4). Stroke widths scale with it. */
  k: number;
};

/** Card kind as drawn today: task, ego center, or subgroup entry. */
export type SceneNodeKind = "task" | "center" | "subgroup";

/**
 * One node card, already resolved for Canvas2D.
 * Positions live in `setPositions`; this record is paint/hit state only.
 * Color strings are ready to stroke/fill (no React, no CSS variables at draw time).
 */
export type SceneNode = {
  /** Stable id (task, center sentinel, or subgroup). */
  id: string;
  /** Which card chrome to use. */
  kind: SceneNodeKind;
  /** Painted label (full name; drawNodes / SVG fit it with a middle ellipsis). */
  label: string;
  /** Group/badge hex, or null when the gray fallback is used. */
  badgeColor: string | null;
  /** Project tint mixed into the card fill, or null for untinted glass. */
  projectTint: string | null;
  /** Force-pinned: draw the unlock pin. */
  pinned: boolean;
  /** `status === "completed"`: dimmer struck-through label. */
  done: boolean;
  /** Unfinished-deps fade: weaker tint mix and dimmer text. */
  faded: boolean;
  /** In the current selection set. */
  selected: boolean;
  /** Highlighted by the find box (`findId === id`). */
  found: boolean;
  /** Card-layer index used for depth scale / ty. */
  layer: number;
  /** Depth opacity 0–1. Skip draw when ≤ 0. */
  depthOp: number;
  /** Depth transform scale: `1 - 0.02 * layer` when depth is on, else 1. */
  depthScale: number;
  /** Depth transform Y offset in world px: `layer * 2` when depth is on, else 0. */
  depthTy: number;
  /** Hit-testable and pointer-events. False when depthOp < 0.15. */
  clickable: boolean;
  /** Card rect fill (glass card, mixed 22% / 12% faded project tint). */
  fill: string;
  /** Card rect stroke (selected/found accent, focus floor, subgroup badge, center, or border). */
  strokeColor: string;
  /** Card rect stroke width: 1.8 selected/found/center/subgroup, 1.4 focus floor, else 1.25. */
  strokeWidth: number;
  /** Opacity applied to the rect only — text and badge do not fade. */
  rectOpacity: number;
  /**
   * Project-focus veil, 0–1, multiplied over the whole card (rect, text, badge).
   * Omit for 1. Does not change layout or z-order.
   */
  groupOpacity?: number;
  /** Badge dot fill (`badgeColor` or `#6b7280`). Drawn at (14, NODE_H/2) r=4.5. */
  badgeFill: string;
  /** Label fill: fg, fg@52% faded, or fg@28% done. Drawn at (26, NODE_H/2+4). */
  labelFill: string;
  /** Label font-size in world px (12). */
  labelSize: number;
  /** Label font-weight: 600 subgroup, 500 otherwise. */
  labelWeight: number;
  /** Draw line-through on the label (done). */
  labelStrike: boolean;
  /** Pin visual fill (accent). Pin at (NODE_W-12, NODE_H-11) r=3.2; hit r=10. */
  pinFill: string;
  /** Nearly-invisible pin hit fill (card @ 0.01). Unused when not pinned. */
  pinHitFill: string;
  /**
   * Count of edges whose other end is in a different project.
   * 0 in single-project / ego views. Canvas draws a small hollow ring
   * on the card's right edge when > 0.
   */
  outsideLinks: number;
};

/** Edge kind as stored on graph edges. */
export type SceneEdgeKind = "dep" | "utilize" | "mayUtilize";

/**
 * Selection / camera-plain paint mode.
 * `plain` = no selection (gradient; camera-plain falls back to `solidStroke`).
 * With a selection: `leaving` / `arriving` / `other` are solid.
 */
export type SceneEdgeMode = "plain" | "leaving" | "arriving" | "other";

/**
 * One edge, already resolved for Canvas2D.
 * Endpoints are node ids; world points come from `setPositions` + `rectEdge`.
 */
export type SceneEdge = {
  /** Source node id. */
  from: string;
  /** Target node id (arrow points here). */
  to: string;
  /** Dependency vs utilize vs may-utilize (dash + width scale). */
  kind?: SceneEdgeKind;
  /** Source color before in/out shade (badge or accent). */
  baseColor: string;
  /** Incoming-end shade (same as `baseColor`). */
  inShade: string;
  /** Outgoing-end shade (`baseColor` mixed 55% white). */
  outShade: string;
  /** Gradient fade stop 0–100; second in-stop is `fadeEnd - 3`. */
  fadeEnd: number;
  /** Stroke width in world px (`0.7+width/100*3.6`, ×0.7 mayUtilize, ×0.85 utilize). */
  width: number;
  /** How to paint the stroke (gradient vs solid leaving/arriving/other). */
  mode: SceneEdgeMode;
  /** Either endpoint is in the unfinished-deps fade set. */
  faded: boolean;
  /** `min(end depth opacities)`. Hidden when either end ≤ 0. */
  depthOp: number;
  /** Final line+arrow group opacity (min of depthOp and faded/sel/kind caps). */
  opacity: number;
  /** Project-focus veil, 0–1, multiplied into `opacity`. Omit for 1. */
  groupOpacity?: number;
  /** Dash pattern in world px; `[7, 5]` for mayUtilize, otherwise solid. */
  dash: readonly [number, number] | null;
  /** Arrow fill (outShade, or leaving/arriving shade). Path `M0 1.2 L10 5 L0 8.8z`, 8×8, refX 9. */
  arrowFill: string;
  /** Solid fallback stroke: selection color, or `baseColor` for camera-plain. */
  solidStroke: string;
};

/**
 * Project frame behind nodes.
 * AABB is the rect outline; blob path is rebuilt from live positions when `shape` is `"blob"`.
 */
export type SceneRegion = {
  /** Project id (`data-region-frame`). */
  projectId: string;
  /** AABB left (world). */
  minX: number;
  /** AABB top (world). */
  minY: number;
  /** AABB right (world). */
  maxX: number;
  /** AABB bottom (world). */
  maxY: number;
  /** Project tint hex, or null to stroke with border / fill the dot with accent. */
  tint: string | null;
  /** Label text (`project.name`, fallback `"Project"`). */
  name: string;
  /** `"blob"` when group physics is on (path from members); otherwise rounded rect rx=12. */
  shape: "rect" | "blob";
  /** Frame fill (glass card mix). */
  fill: string;
  /** Frame stroke (tint or border). */
  stroke: string;
  /** Frame stroke width (1.5). */
  strokeWidth: number;
  /** Frame opacity (0.85). */
  opacity: number;
  /** Project-focus veil, 0–1, multiplied over the frame, dot, and label. Omit for 1. */
  groupOpacity?: number;
  /** Rounded-rect corner radius (12). Ignored for blob. */
  rx: number;
  /** Tint dot fill. Drawn at (minX+14, minY+16) r=4. */
  dotFill: string;
  /** Label fill (fg @ 72%). Drawn at (minX+24, minY+20). */
  labelFill: string;
  /** Label font-size in world px (11). */
  labelSize: number;
  /** Label font-weight (600). */
  labelWeight: number;
};

/** Resolved theme strings — computed colors / values, never `var(--…)`. */
export type Theme = {
  /** `--app-accent` after getComputedStyle. */
  accent: string;
  /** `--app-fg` after getComputedStyle. */
  fg: string;
  /** `--app-card` after getComputedStyle. */
  card: string;
  /** `--app-border` after getComputedStyle. */
  border: string;
  /** `--app-muted` after getComputedStyle. Graph-paper dots mix this at 22%. */
  muted?: string;
  /** `--app-glass` percentage string (e.g. `"40%"`), used only when building scene fills. */
  glass: string;
  /** `--font-sans` family list. */
  font: string;
};

/** World-space hit: pin wins over node. `null` if nothing. */
export type Hit = { kind: "pin" | "node"; id: string } | null;

/** Marquee rectangle in world space (SVG overlay today). */
export type Marquee = {
  /** Left. */
  x: number;
  /** Top. */
  y: number;
  /** Width. */
  w: number;
  /** Height. */
  h: number;
};

/** Node/edge/region paint records. Positions are not included. */
export type GraphScene = {
  /** Cards, draw order = hit order (last drawn wins). */
  nodes: SceneNode[];
  /** Edges under nodes. */
  edges: SceneEdge[];
  /** Project frames under edges. */
  regions: SceneRegion[];
};

/** Transient overlays that are not part of the graph scene. */
export type GraphOverlay = {
  /** Selection marquee; omit or null to hide. Fill accent@16%, dashed accent stroke, widths /k. */
  marquee?: Marquee | null;
};

/**
 * Canvas2D graph painter. Physics, camera controls, and DOM chrome stay outside.
 * `invalidate()` schedules a dirty-flag rAF; paint nothing while idle.
 */
export interface GraphRenderer {
  /** Attach to a canvas. The canvas stays transparent. */
  mount(canvas: HTMLCanvasElement): void;
  /** CSS pixel size plus device pixel ratio. */
  resize(cssW: number, cssH: number, dpr: number): void;
  /** Replace paint records. Does not change live positions. */
  setScene(scene: GraphScene): void;
  /** Live force-body world positions (node x/y). */
  setPositions(bodies: Map<string, ForceBody>): void;
  /** Pan/zoom (`translate` then `scale`). */
  setCamera(cam: Cam): void;
  /** Marquee and other non-graph overlays. */
  setOverlay(overlay: GraphOverlay): void;
  /** Swap resolved theme colors (after `resolveTheme()`). */
  setTheme(theme: Theme): void;
  /**
   * Fade Step cards, edges, and System boxes, leaving the dot grid.
   * Optional: canvas eases this inside its paint loop.
   */
  setSceneHidden?(hidden: boolean): void;
  /** Mark dirty; draw on the next animation frame if needed. */
  invalidate(): void;
  /** World-space hit test. Pin beats node; skip `clickable === false`. */
  hitTest(wx: number, wy: number): Hit;
  /** Drop the canvas, rAF, and caches. */
  dispose(): void;
}
