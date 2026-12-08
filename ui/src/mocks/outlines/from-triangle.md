# From triangle

_Exported: 2026-09-04T21:38:00.000Z_
_Format: bpmanager-outline v2_
_Version: 0.6 · testable paint loop (Ruks order)_

Read top to bottom. Stamp proof is done. Next order is for **usability + testability** (agreed with Ruks): readable paint surface → enter/leave edit (buffer gate, no egui yet) → egui texture preview → brush under that panel (mesh + GUI stamps) → select→enter edit from GUI. Multi-mesh / orbit polish / FPS stay later. Still no entity/prefab, undo stack, or mesh file loader.

## Open VS Code `g_bpeopen`

Start with what you have.

### Open the BPE crate `done` `t_bpeopenws`

Open `/home/bebup/Desktop/BPE/BPE/` in VS Code (or your editor). Confirm `Cargo.toml` pins `vulkan-rust` and `winit`, and that `src/main.rs` plus `src/vulkan_window.rs` are the whole app.

### Run the triangle once `done` `t_bperun`

`cargo run` and see the RGB triangle, resize, and clean close. Trust the current loop (acquire, record, submit, present) before changing it.

Depends: t_bpeopenws

### Name what you already own `done` `t_bpeown`

On paper or in your head: instance, device, swapchain, render pass, pipeline, command buffers, `MAX_FRAME_IN_FLIGHT = 2`, resize recreate. Also name what is missing: vertex buffer, UV, sampled image, depth, camera, mouse hit.

Depends: t_bperun

## Implement a vertex buffer `g_bpevb`

Get off `gl_VertexIndex` hardcoding.

### Bind pos (and UV) from a buffer `done` `t_bpevbattrs`

Create a host-visible or staged vertex buffer with position and UV. Update the vertex shader inputs and the pipeline vertex binding/attribute descriptions. Draw with `cmd_bind_vertex_buffers` then `cmd_draw`.

Depends: t_bpeown

### Keep the same colors visible `done` `t_bpevbsame`

Pass color as a vertex attribute or keep a simple solid look so you can tell the buffer path works.

Depends: t_bpevbattrs

## Implement 3D space and a camera `g_bpecam`

Depth, MVP, orbit around the mesh.

### Add depth to the pass `done` `t_bpedepth`

Depth image + depth attachment (and clear). Depth resources recreate with the swapchain.

Depends: t_bpevbsame

### Push a model view projection `done` `t_bpemvp`

Uniform or push constants: model, view, projection.

Depends: t_bpedepth

### Drive a simple camera `done` `t_bpecamdrive`

Orbit or look-at around the mesh. Mouse or keys change view.

Depends: t_bpemvp

## Implement textured sampling `g_bpetex`

You already have UVs. Next prove the fragment shader reads a real image.

### Create a color image and sampler `done` `t_bpeteximg`

R8G8B8A8 (or similar) image + image view + sampler. Start with a solid fill or a tiny checker so sampling is obvious.

Depends: t_bpecamdrive

### Bind descriptors and sample in the fragment shader `done` `t_bpetexsample`

Descriptor set/layout/pool: sampled image. Fragment shader uses the UV attribute. Done when the mesh shows the texture under the orbit camera.

Depends: t_bpeteximg

## Implement paint stamp `g_bpepaint`

Level-as-texture-editor slice: click writes into the texture and you see it same frame.

### Keep a CPU paint buffer `done` `t_bpepaintcpu`

CPU `Vec<u8>` sized to that texture (width × height × 4 for RGBA). Same bytes you upload and can save. First proof may bind the buffer to the one demo writable image at create. Edit-mode slice below moves allocate to enter-edit / free on leave-edit.

Depends: t_bpetexsample

### Stamp from a click ray `done` `t_bpepaintstamp`

Click → ray (using the camera) → triangle hit → UV → write color + alpha into the CPU buffer.

Depends: t_bpepaintcpu

### Upload and draw `done` `t_bpepaintupload`

Staging buffer, copy buffer to image, barriers, draw. Sync with existing frames-in-flight fences. Done when one click leaves a visible stamp and orbit still works.

Depends: t_bpepaintstamp

## Make a readable paint surface `g_bpesurf`

Stamps on a tiny triangle are hard to judge. Get a clear UV surface before chrome.

### Swap in a textured quad `done` `t_bpesurfquad`

Replace (or add beside) the demo triangle with a textured quad (or larger clear UVs) using the existing pos+UV + sample path. Orbit stays. Done when a stamp is obviously readable on the surface — not a one-pixel mystery on a skinny triangle.

Depends: t_bpepaintupload

### Keep orbit while judging stamps `done` `t_bpesurforbit`

Confirm orbit / look-at still works on the quad so you can inspect stamps from an angle. No FPS controller. No second mesh yet.

Depends: t_bpesurfquad

## Enter and leave texture edit `g_bpeedit`

Prove buffer policy and stop always-on stamp **before** egui. Target can still be the one demo texture until select is wired.

### Enter edit with visible mode cue `done` `t_bpeeditenter`

Explicit enter (key or simple toggle). Screen must show you are in edit (banner, tint, or cursor — dumb and obvious). Orbit may still work.

Depends: t_bpesurforbit

### Allocate the CPU buffer on enter `done` `t_bpeeditalloc`

Create the CPU paint buffer when entering edit on that texture (size matches it). Do not allocate on first stroke. Do not keep a buffer for every paintable at boot.

Depends: t_bpeeditenter

### Gate stamps to edit mode only `done` `t_bpeeditgate`

Outside edit, clicks do not stamp. In edit, mesh ray stamps write the session buffer then upload. Removes naked always-on paint.

Depends: t_bpeeditalloc

### Leave edit and free the buffer `done` `t_bpeeditleave`

Explicit leave / Done. Drop or park the CPU buffer. Optional save-on-leave can wait; exit + free first.

Depends: t_bpeeditgate

## Stand up paint GUI `g_bpegui`

Chrome wraps a known edit session. Preview first, then brush, then selection wiring.

### Add egui to the app `done` `t_bpeguiadd`

Wire egui (or the smallest immediate-mode UI that fits winit + your Vulkan pass) so a panel can draw every frame without blocking the swapchain loop. Done when an empty strip or window appears over the scene.

Depends: t_bpeeditleave

### Show the texture preview panel `done` `t_bpeguitexview`

While in edit, show live paint pixels (CPU buffer or uploaded preview) as a 2D image. Proves dual mesh + GUI feedback before brush chrome. Not a dead thumbnail.

Depends: t_bpeguiadd, t_bpeeditalloc

### Show edit Enter and Done in the strip `done` `t_bpeguistrip`

Minimal strip: Editing… / Enter / Done tied to the same enter-leave session. Outside edit, strip is hidden or inert.

Depends: t_bpeguitexview, t_bpeeditleave

### Put brush settings under the texture panel `done` `t_bpeguibrush`

Under that texture view: color, brush size, soft falloff / opacity (keep the set small). Same settings for mesh stamps and panel stamps.

Depends: t_bpeguistrip

### Paint on the GUI texture view `done` `t_bpeguipanelpaint`

Click/drag on the panel stamps UVs into the shared CPU buffer. Mesh updates after upload. Keep the mesh ray stamp path working in edit.

Depends: t_bpeguibrush, t_bpeeditgate

### Paint on the mesh while editing `done` `t_bpeguimeshpaint`

With edit on and brush settings live, drag/click on the mesh uses ray → UV → shared buffer → upload. Panel preview stays in sync.

Depends: t_bpeguibrush, t_bpeeditgate

### Upload after either paint path `done` `t_bpeguiupload`

Dirty CPU buffer → staging → image with existing FIF-safe upload. Trigger from mesh or panel stroke; skip upload when nothing changed.

Depends: t_bpeguimeshpaint, t_bpeguipanelpaint

### Wire select then enter edit from the GUI `done` `t_bpeeditpick`

Left-click (or GUI pick) selects the paint target; enter edit only with a selection. Highlight or name the target. Until this lands, the single demo surface is the implied target.

Depends: t_bpeguiupload

### See disk sync `done` `t_bpesynctest`

Confirm the workspace hard-replaces from this file: this task should appear after a clean reload or Overwrite, with status matching disk.

Depends: t_bpeeditpick

## Notes

### Why this order `n_bpewhy`

Stamp proof → readable surface → enter/leave edit (buffer gate) → egui preview → brush / dual paint → select from GUI. Multi-mesh and orbit polish after the paint loop is easy to test. Jumping to full chrome or FPS before a readable surface makes testing painful.

### Still later `n_bpelater`

Second mesh, orbit polish, FPS controller, full editor chrome, undo stack, mesh file loader, entity/prefab systems, GPU `imageStore` paint. Optional later toy: basic in-engine mesh editor for simple shapes. Not before the paint loop is testable.

### Paint buffer policy `n_bpepaintbuf`

Stay on the CPU path (load → edit → save). Allocate when entering texture edit; free when leaving. Mesh stamps and GUI texture-view stamps share that one buffer. Reject eager buffers for every texture at startup.

### North star reminder `n_bpenorth`

Systems-first 2.5D sprite-ish FPS world; in-world texture edit is the authoring loop. Dual surfaces (mesh + GUI texture view) are the same authoring loop, not a Photoshop side quest.

### Edit mode contract `n_bpeeditcontract`

Enter texture edit → paint on mesh and/or GUI texture view → leave edit. Brush settings live under the texture panel. No stamp outside edit. Select→enter from GUI lands after dual paint works.

### Order source `n_bpeorder`

v0.6 order agreed with Ruks for usability + testability (2026-09-04).

Linked tags: tag_bpewalk
