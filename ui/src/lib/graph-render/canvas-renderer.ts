/**
 * Canvas2D GraphRenderer. Physics, camera controls, and DOM chrome stay in
 * the graph view. This module owns dirty-flag rAF paint and the hit index.
 *
 * Paint nothing while idle: setters mark dirty and `invalidate()` schedules
 * at most one animation frame. The canvas stays transparent.
 */
import { blobFromMembers, GROUP_BLOB_PAD } from "../graph-group-physics";
import {
  graphEaseDt,
  SCENE_HIDE_MS,
  SCENE_HIDE_BEZIER_X1,
  SCENE_HIDE_BEZIER_X2,
  SCENE_HIDE_BEZIER_Y1,
  SCENE_HIDE_BEZIER_Y2,
  unitBezierY,
} from "../graph-ease";
import {
  createEasedFrame,
  easeFrame,
  frameTarget,
  type EasedFrame,
} from "../graph-frames";
import { NODE_H, NODE_W } from "./graph-geometry";
import { drawDotGrid, pickGridWells } from "./draw-dot-grid";
import { drawEdges, drawMarquee } from "./draw-edges";
import { cardFadeOpacity, drawNodes } from "./draw-nodes";
import { drawRegions, type SceneRegionWithPath } from "./draw-regions";
import {
  buildHitIndex,
  hitTest as hitIndexTest,
  nodesInRect as hitNodesInRect,
  type HitIndex,
} from "./hit-test";
import type {
  Cam,
  GraphOverlay,
  GraphRenderer,
  GraphScene,
  Hit,
  SceneNode,
  Theme,
} from "./types";
import type { ForceBody } from "../graph-forces";

export type CanvasRendererOptions = {
  /** Injected clock for tests. Defaults to `window.requestAnimationFrame`. */
  requestAnimationFrame?: (cb: FrameRequestCallback) => number;
  /** Injected cancel for tests. Defaults to `window.cancelAnimationFrame`. */
  cancelAnimationFrame?: (id: number) => void;
};

export type CanvasGraphRenderer = GraphRenderer & {
  /** World-space marquee query. Rebuilds the hit index lazily, like `hitTest`. */
  nodesInRect(minX: number, minY: number, maxX: number, maxY: number): string[];
  /** Per-node 0–1 priority masses for the paper sag. Not React state. */
  setGridMass(mass: Map<string, number>): void;
  /**
   * Fade Step cards, edges, and System boxes, leaving the dot grid.
   * Eased inside the paint loop — not React state per frame.
   */
  setSceneHidden(hidden: boolean): void;
};

const DEFAULT_THEME: Theme = {
  accent: "#000000",
  fg: "#000000",
  card: "#000000",
  border: "#000000",
  muted: "#9399a8",
  glass: "40%",
  font: "sans-serif",
};

const DEFAULT_CAM: Cam = { x: 0, y: 0, k: 1 };

type Pt = { x: number; y: number };

function emptyScene(): GraphScene {
  return { nodes: [], edges: [], regions: [] };
}

function rafNow(
  request: (cb: FrameRequestCallback) => number,
  cb: FrameRequestCallback,
): number {
  return request(cb);
}

export function createCanvasRenderer(
  opts: CanvasRendererOptions = {},
): CanvasGraphRenderer {
  const request =
    opts.requestAnimationFrame ??
    ((cb: FrameRequestCallback) => {
      if (typeof requestAnimationFrame === "function") {
        return requestAnimationFrame(cb);
      }
      return 0;
    });
  const cancel =
    opts.cancelAnimationFrame ??
    ((id: number) => {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(id);
      }
    });

  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let scene: GraphScene = emptyScene();
  let nodesById = new Map<string, SceneNode>();
  let positions = new Map<string, ForceBody>();
  let cam: Cam = { ...DEFAULT_CAM };
  let overlay: GraphOverlay = {};
  let theme: Theme = { ...DEFAULT_THEME };
  let gridMass = new Map<string, number>();
  let dirty = false;
  let raf = 0;
  let disposed = false;
  let hitDirty = true;
  let hitIndex: HitIndex | null = null;
  /** Eased rect frames by project id; survives `setScene` so frames never jump. */
  const frames = new Map<string, EasedFrame>();
  /** rAF time of the last paint that was still easing a frame; 0 when idle. */
  let frameEaseLast = 0;
  /** Hide-all-Systems target. Hits skip while this is true. */
  let sceneHide = false;
  /** Current scene alpha 0–1 (1 = cards/edges/boxes visible). Eased per paint. */
  let sceneAlpha = 1;
  let sceneFadeFrom = 1;
  let sceneFadeTo = 1;
  let sceneFadeStart = -1;
  let sceneFading = false;

  function markDirty(): void {
    dirty = true;
    invalidate();
  }

  function markHitDirty(): void {
    hitDirty = true;
    hitIndex = null;
  }

  function ensureHitIndex(): HitIndex {
    if (!hitDirty && hitIndex) return hitIndex;
    const pos: Map<string, Pt> = new Map();
    for (const [id, b] of positions) pos.set(id, b);
    hitIndex = buildHitIndex(scene.nodes, pos);
    hitDirty = false;
    return hitIndex;
  }

  function applyResize(): void {
    if (!canvas) return;
    const bw = Math.round(cssW * dpr);
    const bh = Math.round(cssH * dpr);
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
  }

  function applyBlobPaths(): void {
    const regions = scene.regions;
    if (!regions.length) return;
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i] as SceneRegionWithPath & { memberIds?: string[] };
      if (r.shape !== "blob") continue;
      const members: Pt[] = [];
      const ids = r.memberIds;
      if (ids) {
        for (let j = 0; j < ids.length; j++) {
          const b = positions.get(ids[j]);
          if (b) members.push(b);
        }
      }
      const blob = blobFromMembers(
        members,
        NODE_W / 2,
        NODE_H / 2,
        GROUP_BLOB_PAD,
      );
      r.d = blob?.d ?? "";
      if (blob) {
        r.minX = blob.minX;
        r.minY = blob.minY;
      }
    }
  }

  /**
   * Rect frames wrap their members: target = live bbox + pad + label strip.
   * Grow is immediate; shrink eases. Returns true while any frame is still moving.
   */
  function applyRectFrames(now: number): boolean {
    const regions = scene.regions;
    if (!regions.length) return false;
    const dt = graphEaseDt(now, frameEaseLast);
    let moving = false;
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i] as SceneRegionWithPath & { memberIds?: string[] };
      if (r.shape !== "rect" || !r.memberIds) continue;
      let f = frames.get(r.projectId);
      if (!f) {
        f = createEasedFrame();
        frames.set(r.projectId, f);
      }
      if (!frameTarget(r.memberIds, positions, NODE_W / 2, NODE_H / 2, f.target)) {
        continue;
      }
      if (!easeFrame(f, dt)) moving = true;
      r.minX = f.cur.minX;
      r.minY = f.cur.minY;
      r.maxX = f.cur.maxX;
      r.maxY = f.cur.maxY;
    }
    frameEaseLast = moving ? now : 0;
    return moving;
  }

  /** Ease sceneAlpha toward hide/show. True while the fade still needs paints. */
  function easeSceneAlpha(now: number): boolean {
    if (!sceneFading) return false;
    if (sceneFadeStart < 0) sceneFadeStart = now;
    const t = Math.min(1, Math.max(0, (now - sceneFadeStart) / SCENE_HIDE_MS));
    const k = unitBezierY(
      SCENE_HIDE_BEZIER_X1,
      SCENE_HIDE_BEZIER_Y1,
      SCENE_HIDE_BEZIER_X2,
      SCENE_HIDE_BEZIER_Y2,
      t,
    );
    sceneAlpha = sceneFadeFrom + (sceneFadeTo - sceneFadeFrom) * k;
    if (t >= 1) {
      sceneAlpha = sceneFadeTo;
      sceneFading = false;
      sceneFadeStart = -1;
      return false;
    }
    return true;
  }

  function paint(now?: number): void {
    raf = 0;
    if (!dirty) return;
    dirty = false;
    if (disposed || !ctx || !canvas) return;

    const k = cam.k || 1;
    const px = cam.x;
    const py = cam.y;
    const ratio = dpr || 1;
    const g = ctx;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(ratio * k, 0, 0, ratio * k, ratio * px, ratio * py);

    applyBlobPaths();
    const tNow = typeof now === "number" && now > 0 ? now : Date.now();
    const framesMoving = applyRectFrames(tNow);
    const fading = easeSceneAlpha(tNow);

    const pos: Map<string, Pt> = positions;
    drawDotGrid(
      g,
      cam,
      cssW,
      cssH,
      pickGridWells(positions, gridMass, undefined, nodesById),
      theme,
    );
    g.save();
    g.globalAlpha = sceneAlpha;
    if (sceneAlpha > 0) {
      drawRegions(g, scene.regions, theme, k);
      drawEdges(g, scene.edges, nodesById, pos, theme);
      g.save();
      g.globalAlpha = sceneAlpha * cardFadeOpacity(k);
      drawNodes(g, scene.nodes, pos, theme);
      g.restore();
    }
    g.restore();
    drawMarquee(g, overlay.marquee ?? null, theme, k);
    if (framesMoving || fading) markDirty();
  }

  function invalidate(): void {
    if (disposed || !dirty || raf || !canvas) return;
    raf = rafNow(request, paint);
  }

  const renderer: CanvasGraphRenderer = {
    mount(el: HTMLCanvasElement): void {
      disposed = false;
      canvas = el;
      ctx = el.getContext("2d", { alpha: true });
      applyResize();
      markDirty();
    },
    resize(nextCssW: number, nextCssH: number, nextDpr: number): void {
      cssW = nextCssW;
      cssH = nextCssH;
      dpr = nextDpr > 0 ? nextDpr : 1;
      applyResize();
      markDirty();
    },
    setScene(next: GraphScene): void {
      scene = next;
      if (frames.size) {
        for (const id of [...frames.keys()]) {
          if (!next.regions.some((r) => r.projectId === id)) frames.delete(id);
        }
      }
      nodesById = new Map();
      for (let i = 0; i < next.nodes.length; i++) {
        const n = next.nodes[i];
        nodesById.set(n.id, n);
      }
      markHitDirty();
      markDirty();
    },
    setPositions(bodies: Map<string, ForceBody>): void {
      positions = bodies;
      markHitDirty();
      markDirty();
    },
    setCamera(next: Cam): void {
      cam = next;
      markDirty();
    },
    setOverlay(next: GraphOverlay): void {
      overlay = next;
      markDirty();
    },
    setTheme(next: Theme): void {
      theme = next;
      markDirty();
    },
    setGridMass(mass: Map<string, number>): void {
      gridMass = mass;
      markDirty();
    },
    setSceneHidden(hidden: boolean): void {
      if (sceneHide === hidden) return;
      sceneHide = hidden;
      sceneFadeFrom = sceneAlpha;
      sceneFadeTo = hidden ? 0 : 1;
      sceneFadeStart = -1;
      sceneFading = true;
      markDirty();
    },
    invalidate,
    hitTest(wx: number, wy: number): Hit {
      if (sceneHide) return null;
      return hitIndexTest(ensureHitIndex(), wx, wy);
    },
    nodesInRect(
      minX: number,
      minY: number,
      maxX: number,
      maxY: number,
    ): string[] {
      if (sceneHide) return [];
      return hitNodesInRect(ensureHitIndex(), minX, minY, maxX, maxY);
    },
    dispose(): void {
      disposed = true;
      dirty = false;
      if (raf) {
        cancel(raf);
        raf = 0;
      }
      canvas = null;
      ctx = null;
      hitIndex = null;
      frames.clear();
      frameEaseLast = 0;
      sceneHide = false;
      sceneAlpha = 1;
      sceneFadeFrom = 1;
      sceneFadeTo = 1;
      sceneFadeStart = -1;
      sceneFading = false;
      nodesById = new Map();
      positions = new Map();
      scene = emptyScene();
    },
  };

  return renderer;
}
