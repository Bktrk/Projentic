# graph-render

Canvas2D stand-in for the SVG graph in `graph-view.tsx`. Physics, wheel/drag/marquee, and DOM chrome stay in the view. This folder owns paint: types, geometry, color resolution, then (later jobs) the draw pass.

Paint nothing when idle (dirty-flag rAF). The canvas is transparent.

| File | Owns |
| --- | --- |
| `types.ts` | `Cam`, `SceneNode`, `SceneEdge`, `SceneRegion`, `Theme`, `Hit`, `GraphRenderer`. Scene records carry every fill/stroke/opacity/dash/text/state the draw pass needs. |
| `graph-geometry.ts` | `NODE_W`/`NODE_H` (152×48), `rectEdge`, `depthVisualRect`, `rectsOverlap`, depth transform `scale(1-0.02*layer)` / `ty=layer*2`. |
| `colors.ts` | `resolveColor` (hidden probe + `getComputedStyle`, cached per string), `resolveTheme`, `clearColorCache` (from `color.ts` theme hooks). |
| `draw-edges.ts` | Edges under nodes: clipped `rectEdge` lines, in/out gradient or solid selection colors, dashes, round caps, arrows. Fades line+arrow as one group. |
| `draw-regions.ts` | Project frames (rounded rect or physics blob), tint dots, labels. |
| `draw-nodes.ts` | Cards, badge dots, pin + hit target, labels. Depth transform on the whole card; opacity on the rect only. |
| `hit-test.ts` | World-space hits: pin beats node, last drawn wins, depth-scaled rounded rect, skip `clickable === false`, grid bucket for many nodes. |
| `canvas-renderer.ts` | `GraphRenderer` impl: mount/resize/DPR, camera, scene + positions, overlay marquee, theme, dirty-flag rAF, dispose. |
