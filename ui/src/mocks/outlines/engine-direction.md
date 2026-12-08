# Engine direction

_Exported: 2026-09-04T21:21:00.000Z_
_Format: bpmanager-outline v2_

## Direction `g_ef72dc58`

### Aim at immersive sims `active` `t_11215883`

Primary games built in this engine: immersive-sim style. Plan systems and content tools around that later; do not optimize the first slice for every genre.

### Keep paint-in-context as a core loop `active` `t_2692ac6e`

Level as texture editor: paint on the mesh in the scene. Brush hits world space, writes color and opacity into that mesh’s texture, same frame shows editor and play. Context (lighting, neighbors, scale) is the feature.

### Ship stamp before chrome `done` `t_c5fd1e13`

First vertical slice on the existing triangle + double-buffer project only. Stamp proof landed; chrome and edit mode are the next build-around, not more naked demo stamps.

Depends: t_2692ac6e

### Build texture edit around the stamp `active` `t_bpedualpaint`

Testable order (v0.6): readable UV surface → enter/leave edit (CPU buffer gate) → egui texture preview → brush under panel (mesh + GUI stamps) → select→enter from GUI. Multi-mesh / orbit polish / FPS after. Details in `Data/from-triangle.md`.

Depends: t_c5fd1e13

## First slice `g_b536120e`

### Add pos plus uv vertices `active` `t_a0d3e821`

Vertex buffer with position and UV.

Depends: t_c5fd1e13

### Sample a writable color image `active` `t_31100bd2`

R8G8B8A8 image, sampler, descriptor set in the fragment shader.

Depends: t_a0d3e821

### Keep a CPU paint buffer `active` `t_c4f99530`

`Vec<u8>` (or equivalent) as the CPU-side paint target.

Depends: t_31100bd2

### Stamp from a click ray `active` `t_4e6a2164`

Click → ray → triangle/UV → stamp color and alpha into the CPU buffer.

Depends: t_c4f99530

### Upload and draw `active` `t_1a793923`

Staging buffer, copy buffer to image, barriers, draw. Sync with existing frames-in-flight fences.

Depends: t_4e6a2164

## Decisions `g_569ee3bc`

### Park open forks here `active` `t_bdf447dc`

Parent bucket for choice branches from the current BPE floor: hardcoded RGB triangle (`gl_VertexIndex`), no vertex buffer, no UV, no sampled texture, swapchain draw with `MAX_FRAME_IN_FLIGHT = 2`, resize recreate, continuous redraw. Child groups below are mutually exclusive forks. Pick one task per group when ready; leave the siblings parked. First slice tasks above stay the default lean path until a fork overrides them.

Uses: t_c5fd1e13

### Dec mesh `g_53608cb1`

#### Prefer a UV triangle in a buffer `active` `t_5d3ace1d`

Replace hardcoded shader verts with a CPU/GPU vertex buffer (pos + UV) on the same three corners. Smallest step from today. Still proves sampling + stamp on real attributes.

Uses: t_bdf447dc, t_a0d3e821

#### Prefer a textured quad first `active` `t_72ce367f`

Two triangles / four verts, full 0–1 UV. Easier to see brush coverage and texel density than a skinny triangle. Still no mesh loader.

Uses: t_bdf447dc, t_a0d3e821

#### Prefer load a tiny mesh file `active` `t_0c09f557`

Bring in a simple OBJ (or similar) with UVs early. Forces index buffer + file path sooner; heavier before stamp proof. Park unless the triangle/quad feels too fake to learn from.

Uses: t_bdf447dc

### Dec paint store `g_27e33932`

#### Stamp on CPU then upload `active` `t_c88a4f37`

Default lean path matching First slice: CPU `Vec<u8>` → staging → `copy_buffer_to_image`. Matches current skill surface (host memory + FIF fences). Easy undo later (CPU snapshots). Bandwidth cost grows with resolution and stroke rate.

Uses: t_bdf447dc, t_c4f99530, t_1a793923

#### Paint on GPU with image store `active` `t_422bac31`

Brush writes via compute or fragment `imageStore` into a storage image; optional seam/skirt prep later. Industry paint tools lean here for speed and no full-texture upload. Needs descriptors, layout transitions, and debug you do not have yet. Park until CPU stamp works.

Uses: t_bdf447dc

#### Mix CPU stamp then migrate `active` `t_2018e202`

Prove UV + stamp on CPU, keep the same texture binding, then swap the write path to GPU without changing the gameplay loop. Good if you want learning now and room to grow.

Uses: t_bdf447dc, t_c88a4f37

### Dec hit `g_d5848e8f`

#### Ray on CPU with barycentric UV `active` `t_c5ae891d`

Mouse → camera ray → triangle hit → barycentric → UV → stamp. Fits one triangle/quad and a CPU paint buffer. Scales poorly to dense scenes; fine for the first slice.

Uses: t_bdf447dc, t_4e6a2164, t_c88a4f37

#### Pick via GPU id or UV buffer `active` `t_b2799a93`

Render mesh id / UV / depth to an offscreen target, read back the cursor texel (or a tiny compute gather). Reuses what the GPU already drew; better once meshes and materials multiply. Extra pass + readback sync today.

Uses: t_bdf447dc, t_422bac31

#### Project a screen space brush `active` `t_4ad77947`

Paint from a brush camera / overlay into UV atlas (common in GPU painters). Strong for continuous strokes across seams later; more moving parts than a single ray stamp. Park for post-proof.

Uses: t_bdf447dc

### Dec upload sync `g_1c4ffc3a`

#### Wait the in-flight fence then reuse staging `active` `t_08fe3d19`

One staging buffer; before reuse, wait the frame fence that last used it (you already have 2 FIF). Simplest with current `FrameSyncs`.

Uses: t_bdf447dc, t_1a793923, t_c88a4f37

#### Ring staging buffers with frames `active` `t_6b9f5e2a`

One staging buffer per in-flight frame (or a small ring). Lets CPU write next stroke while GPU still reads the last upload. Slightly more memory; cleaner under drag-paint.

Uses: t_bdf447dc, t_1a793923

#### Upload only dirty texels `active` `t_0d81e25e`

Track a dirty rect or brush footprint; `BufferImageCopy` only that region. Worth it when textures grow; optional micro-opt after full-buffer upload works.

Uses: t_bdf447dc, t_08fe3d19

### Dec stroke `g_d9d56671`

#### Stamp one click `active` `t_27269fe6`

Single mouse down → one stamp. Proves the whole pipeline with least input code. Matches “ship stamp before chrome.”

Uses: t_bdf447dc, t_4e6a2164

#### Paint while the button is held `active` `t_6613d79d`

Each redraw or input tick stamps under the cursor while held. Needs rate limiting so you do not flood uploads.

Uses: t_bdf447dc, t_27269fe6

#### Drag a stroke polyline `active` `t_b32f515b`

Sample points along mouse motion and stamp a spaced brush. Feels like a real tool; do after one-click stamp is solid.

Uses: t_bdf447dc, t_6613d79d

### Dec after stamp `g_40ee4cc2`

#### Keep the mesh in NDC longer `active` `t_5f97dcba`

No camera math until stamp + texture sampling are proven. Ray is trivial in clip/NDC space for a fixed triangle/quad.

Uses: t_bdf447dc, t_27269fe6

#### Add orbit then first person `active` `t_3dc05d40`

Once stamp works, orbit/arcball to inspect the painted surface, then FPS for immersive-sim feel. Safer than FPS-first.

Uses: t_bdf447dc, t_5f97dcba

#### Jump straight to first person `active` `t_a152a3fc`

Skip orbit; wire FPS as soon as paint works. Matches end genre sooner; mixes camera bugs with paint bugs.

Uses: t_bdf447dc

#### Defer all UI until stamp proves `active` `t_59fe5419`

No egui/imgui. Color/brush constants in code; mouse only for stamp. Stays aligned with Direction.

Uses: t_bdf447dc, t_c5fd1e13

#### Add a thin debug UI early `active` `t_612c39ca`

Immediate-mode panel for brush color, radius, clear texture. Speeds iteration; risks “chrome before stamp.” Only if tuning by rebuild is painful.

Uses: t_bdf447dc

#### Snapshot CPU buffer for undo `active` `t_abe6221a`

After CPU paint path: push copies or dirty patches on stroke end. Natural fit for `t_engdecpaintcpu`. Park until strokes exist.

Uses: t_bdf447dc, t_c88a4f37

## Notes

### Non-goals for this slice `n_478c63dd`

No full editor chrome, no first-person controller requirement, no undo stack, no immersive-sim systems yet. Optimization research from the Reasoning Data viewer diagram informs later planning only. GPU-only paint, seam skirts, atlas packing, and sparse per-face paint memory are post-proof forks under Decisions.

### Stack `n_80c27b7e`

Rust, winit, vulkan-rust. Own the renderer. Reference inspiration used C++ / D3D12 / Dear ImGui — different stack, same core idea.

### Where we are `n_95b20dc5`

BPE crate `vulkan` at Desktop/BPE/BPE: instance + validation, Wayland-friendly winit app, device/swapchain/render pass/pipeline, hardcoded RGB triangle, 2 frames in flight, present semaphore per swapchain image, resize recreate. Missing: vertex attributes, descriptors, images/samplers, input beyond close/resize/redraw.

### Lean defaults until you pick `n_04673827`

Until a Decisions task is locked: UV triangle or quad in a buffer → CPU stamp → one staging buffer behind FIF → one-click stamp → stay NDC → no UI. That is First slice as written. GPU paint/pick and mesh files stay parked branches, not blockers.

### Research crumbs `n_e1d5a63e`

CPU ray + barycentric UV is the usual first pick path; GPU id/UV/depth pick scales later (renderer already drew the pixel). Host paint + staging is the teaching path; GPU `imageStore` / compute painters (and screen-space brush → atlas) win on bandwidth and seams once the loop exists. Staging rings and dirty rects are upload refinements on top of a working full-buffer copy.

Linked tags: tag_5990f0a7
