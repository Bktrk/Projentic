# BPP desktop

_Exported: 2026-08-30T00:58:33.000Z_
_Format: bpmanager-outline v2_

Live app is BPP\\rust_tao. Ignore webapp_version. Ignore rbpp. This replaces bpp-desktop-conversion.md.

## Keep `g_bpkeep`

### Keep the product `done` `t_bpkeep`

Outline, Board, Graph, Relationships, Checklists, Calendar, Notes, Gallery, Pomodoro, Settings. Stories. Same dialogs and the existing shortcut set plus the save hotkey. Fail: a subset, tray, OS notify, or a command palette.

### Keep the look `done` `t_bplook`

Classic is the old pixels. `chromeStyle` classic|sheet, `data-chrome`, default sheet. Swap only type and sheet chrome. Always on: displayColor, tint, brightness, 2x rails. Do not restyle classic.

### Keep the save shape `done` `t_bpdata`

Bit-compatible plus rust_tao extras: customChecklists, brightness, chromeStyle, rail widths, layerOn. Do not drop utilizeIds / mayUtilizeIds. DATA_VERSION only bumps for a migrate.

## Stack `g_bpstack`

### Use Tauri 2 + Rust + serde `done` `t_bpstack`

LOCKED. Ban Tauri 1 and Electron. Hale gates any crate not on the official list (rustfmt, clippy, create-tauri-app, capabilities, official dialog/fs/path/shell plugins). Windows and Linux. macOS leftover.

Uses: t_bpkeep

### Keep this UI stack `done` `t_bpui`

React 19, TanStack Router, Tailwind 4, CVA, Radix, Zustand, Zod. Project choice. House frontend stays OPEN.

Uses: t_bpstack, t_bplook

### Move only OS work into Rust `done` `t_bpos`

Open/save, app-data, window, watch. UI in src/. IPC is serde. Paths through std::path / Tauri path API. No hardcoded C:\\ or /home.

Uses: t_bpstack

## Graph `g_bpgraph`

### Port Graph, do not rewrite `done` `t_bpgraph`

graph-view.tsx stays. Force sim is stepForces in graph-forces.ts (push, collide, link, gravity to one point). Pins persist graphX/graphY.

Uses: t_bpkeep

### Pack layered all-nodes in boxes `done` `t_bpregion`

layoutAllNodesByProject, labeled ProjectRegion rects, clampBodyToRegion on drag and after each tick. Seed AABB stays fixed. Ego / one-layer: no frame. Forces run per box via t_bplocal.

Uses: t_bpgraph

### Run forces per box `done` `t_bplocal`

When projectRegionsRef is non-empty: split bodies by projectId (skip g: ids), keep edges with both ends in the subset, stepForces each subset at that pad's midpoint, reuse scratch, sum energy. Jostle the same split. Clamp is a wall, not the layout.

Depends: t_bpregion

### Depth is a camera on Graph `done` `t_bpdepth`

All-nodes only. card_layer is next-available wave (derived). view_layer is the camera (settings.graphViewLayer). Ctrl/Meta+wheel changes view_layer. Hidden if card_layer > view_layer. Fade lower floors. pointer-events none when opacity < 0.15. No WebGL. Fail: a Depth view, or storing card_layer on Task.

Uses: t_bpgraph

### Point arrows at the sunk card `done` `t_bparrow`

Edges use the same visual rect as depth (center after top-left scale + ty, half-size * sc) in React map and paintForceSvg. Hide the line if either end's depth opacity is 0.

Depends: t_bpdepth

## Watch `g_bpwatch`

### Watch opened files `done` `t_bpwatch`

Official plugin-fs, parent folder + name set, 400ms debounce. Clean: silent reload. Dirty: Overwrite / Merge / Do nothing. Ignore own writes. Do not prompt on Save-over-existing. Open/save/restore call allow_fs_watch_path (parent + file) so watch works without `$HOME/**`. Capability must not be `$HOME/**`. Fail: watching home, or treating save-on-top as live watch.

Uses: t_bpos

### Open markdown outlines `done` `t_bpmd`

parse/write/open .md in outline-md.ts. `#` title, `##` groups, `###`/`####` tasks, status ticks, last id tick. Trailing `Depends:` / `Uses:` / `May use:` only. Id regex `(g_|t_|tag_|n_)[a-z0-9]+` — no extra underscore (`t_clcia` not `t_cl_cia`). Notes stay markdown-io. Markdown Save As is save_text_as + watchOpenedFile; JSON save_as stays for stories/export.

Uses: t_bpdata

## Layers `g_bplayer`

### Layer on is visibility `done` `t_bplayer`

Project.layerOn. Selectors union on-layers. Off layers stay in AppData. Not a Stack view. Graph all-nodes uses regions when two-plus are on. Cross-project edges wait for Merge unless both layers are on and ids match.

Uses: t_bpkeep

### Merge on-layers `done` `t_bpmerge`

Confirm first. Mint new ids per source. Do not merge an off layer. Do not reuse ids.

Depends: t_bplayer

## Theme `g_bptheme`

### Keep appearance off the outline `done` `t_bpnosettings`

Theme, accent, customAccent, tintStrength, brightness, chromeStyle, and rail widths live on app settings. stripAppAppearance drops them from project.settings so .md outlines do not store them. Fail: writing appearance into an outline file.

Uses: t_bpdata, t_bplook

### Stream tint while dragging `done` `t_bpstream`

While the pointer is down on hue / tint / brightness, only draft state + applyThemeColors (CSS). Commit updateSettings on pointerup / cancel. Fail: every slider tick rewriting app data.

Depends: t_bpnosettings
Uses: t_bplook

## Don't `g_bpdont`

### Do not use Electron or Tauri 1 `active` `t_bpnoelectron`

House ban.

### Do not write into webapp_version `active` `t_bpnoweb`

rust_tao is the live tree.

### Do not invent tray or OS notifications `active` `t_bpnotray`

Pomodoro is Web Audio. Toasts stay sonner.

### Do not hardcode an OS path `active` `t_bpnopath`

Path API only.

### Do not watch the whole disk `active` `t_bpnohome`

No $HOME/**. No node_modules crawl.

### Do not treat macOS as required `active` `t_bpnomac`

Windows and Linux this pass.
