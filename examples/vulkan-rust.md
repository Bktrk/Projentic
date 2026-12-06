# vulkan-rust learn path

_Exported: 2026-09-03T01:00:25.000Z_
_Format: bpmanager-outline v2_
_Version: learn-path 1.1 · crate 0.10.2 · vulkan-rust only_

Ordered full ladder on **vulkan-rust** (pin `0.10.2`). Stages 0–1 stay bare (no window). Triangle gets a picture. Flight / resize / push constants / textures are the rest of the package. MSAA has no dedicated example yet — called out after you have a stable loop.

## Prep `g_vrprep`

### Install Vulkan loader `active` `t_vrinstall`

Install a working Vulkan loader + validation layers before any example. Linux: distro Vulkan tools + validation packages. Windows/macOS: LunarG SDK (MoltenVK on macOS). Confirm with `vulkaninfo --summary`.

### Add vulkan-rust dep `active` `t_vradddep`

Add `vulkan-rust = "0.10.2"` (or `"0.10"`). Keep default `surface` until you intentionally go headless (`default-features = false`).

Depends: t_vrinstall

### Turn on validation `active` `t_vrvalid`

Enable Khronos validation + debug messenger early so later stages fail loud. Read the validation concept any time; do not leave it off while learning.

Uses: t_vradddep

## Boot `g_vrboot`

### Init Entry loader `active` `t_vrentry`

Load the system Vulkan library and print the driver version. No window. Exit when this runs clean.

```rust
use vulkan_rust::{Entry, LibloadingLoader};
let loader = unsafe { LibloadingLoader::new() }?;
let entry = unsafe { Entry::new(loader) }?;
let v = entry.version()?;
```

Depends: t_vradddep
Uses: t_vrvalid

### Read object model `active` `t_vrobject`

Learn handles, parent–child lifetimes, and destroy order (create bottom-up, destroy top-down). vulkan-rust does **not** Drop handles for you.

Depends: t_vrentry

### Create instance and device `active` `t_vrdevice`

Create Instance → pick physical device → create Device + queues. Still no surface required for understanding device/queues. Exit when you can list queue families and hold a Device.

Depends: t_vrobject
Uses: t_vrentry

## Triangle `g_vrtri`

### Run hello_triangle_1 `active` `t_vrtri1`

Entry + Instance path. Guide: getting-started hello-triangle-1. Example: `hello_triangle_1`. Command: `cargo run --example hello_triangle_1`.

Depends: t_vrdevice

### Run hello_triangle_2 `active` `t_vrtri2`

Add surface + swapchain (first window coupling). Guide: hello-triangle-2. Example: `hello_triangle_2`.

Depends: t_vrtri1

### Run hello_triangle_3 `active` `t_vrtri3`

Render pass + graphics pipeline. MSAA state exists but is set to **1 sample** (off). Guide: hello-triangle-3. Example: `hello_triangle_3`.

Depends: t_vrtri2

### Run hello_triangle_4 `active` `t_vrtri4`

Command buffers + draw + present. You get a triangle; the loop is still basic / stall-prone. Guide: hello-triangle-4. Example: `hello_triangle_4`. Command: `cargo run --example hello_triangle_4`. Next stages fix pacing and content.

Depends: t_vrtri3

## Flight `g_vrflight`

### Read synchronization `active` `t_vrsync`

Fences (GPU→CPU), semaphores (queue↔queue), barriers (cmd↔cmd). Required before frames-in-flight makes sense.

Uses: t_vrtri4

### Run double_buffering `active` `t_vrdouble`

Frames-in-flight so CPU records N+1 while GPU renders N. Per-frame fence + image-available + render-finished; per-frame command buffers; `MAX_FRAMES_IN_FLIGHT = 2`. How-to: double-buffering. Example: `double_buffering`.

Depends: t_vrtri4, t_vrsync

### Run resize `active` `t_vrresize`

Recreate swapchain on OUT_OF_DATE / window resize; drain in-flight frames first. How-to: resize. Example: `resize`.

Depends: t_vrdouble

## Params `g_vrparams`

### Read memory model `active` `t_vrmem`

Heaps, DEVICE_LOCAL vs HOST_VISIBLE, staging uploads. Needed before serious buffers and textures.

Uses: t_vrtri4

### Run push_constants `active` `t_vrpush`

Pass small per-draw dynamic values without a full UBO path. How-to: push-constants. Example: `push_constants`.

Depends: t_vrtri4
May use: t_vrdouble

## Textures `g_vrtex`

### Read descriptors `active` `t_vrdesc`

Layout → pool → allocate → write → bind. Multi-set patterns (per-frame / material / object).

Uses: t_vrmem

### Run textures `active` `t_vrtex`

Image create/upload/sample + descriptors. How-to: textures. Example: `textures` (uses `assets/` + `shaders/`). Exit when a sampled image draws.

Depends: t_vrdouble, t_vrmem, t_vrdesc

## AA `g_vraa`

### Enable MSAA samples `active` `t_vrmsaa`

No dedicated MSAA example in this crate yet. Hello-triangle-3 sets multisample to `_1` (off). To learn AA: raise `rasterization_samples` (e.g. `_4`), match render-pass/framebuffer attachment sample counts, resolve to the swapchain. Do this after Triangle + Flight. Concepts: pipelines + render-passes.

Depends: t_vrtri4
May use: t_vrdouble, t_vrresize

## Notes

### How to use this path `n_vrhowto`

Work groups top to bottom. Each task is something you **do**. Triangle alone is not the package — Flight (double buffering + resize), Params, Textures, then MSAA are the rest. Pin crate **0.10.2**.

- [crates.io vulkan-rust](https://crates.io/crates/vulkan-rust)
- [Guide](https://hiddentale.github.io/vulkan_rust/)
- [Examples](https://github.com/Hiddentale/vulkan_rust/tree/main/vulkan-rust/examples)

Linked groups: g_vrprep, g_vrboot, g_vrtri, g_vrflight, g_vrparams, g_vrtex, g_vraa

### Stage map `n_vrstages`

| Stage | You leave able to… | Artifact |
| --- | --- | --- |
| Prep | Loader + crate + validation | installation page |
| Boot | Entry/Instance/Device, no window | quick taste, object model |
| Triangle | Draw one triangle (basic loop) | hello_triangle_1..4 |
| Flight | Overlap CPU/GPU; survive resize | double_buffering, resize |
| Params | Push small dynamic state; know memory | push_constants, memory |
| Textures | Sample an image via descriptors | textures |
| AA | Turn on MSAA deliberately | pipelines multisample (no example yet) |

Interleave concepts: Object Model → Memory → Command Buffers → Sync / Render Passes → Pipelines → Descriptors; Validation anytime.

### Link index `n_vrlinks`

Getting started: [installation](https://hiddentale.github.io/vulkan_rust/getting-started/installation.html), [hello-triangle-1](https://hiddentale.github.io/vulkan_rust/getting-started/hello-triangle-1.html), [hello-triangle-2](https://hiddentale.github.io/vulkan_rust/getting-started/hello-triangle-2.html), [hello-triangle-3](https://hiddentale.github.io/vulkan_rust/getting-started/hello-triangle-3.html), [hello-triangle-4](https://hiddentale.github.io/vulkan_rust/getting-started/hello-triangle-4.html).

How-to: [double-buffering](https://hiddentale.github.io/vulkan_rust/how-to/double-buffering.html), [resize](https://hiddentale.github.io/vulkan_rust/how-to/resize.html), [push-constants](https://hiddentale.github.io/vulkan_rust/how-to/push-constants.html), [textures](https://hiddentale.github.io/vulkan_rust/how-to/textures.html).

Concepts: [object-model](https://hiddentale.github.io/vulkan_rust/concepts/object-model.html), [memory](https://hiddentale.github.io/vulkan_rust/concepts/memory.html), [command-buffers](https://hiddentale.github.io/vulkan_rust/concepts/command-buffers.html), [synchronization](https://hiddentale.github.io/vulkan_rust/concepts/synchronization.html), [render-passes](https://hiddentale.github.io/vulkan_rust/concepts/render-passes.html), [pipelines](https://hiddentale.github.io/vulkan_rust/concepts/pipelines.html), [descriptors](https://hiddentale.github.io/vulkan_rust/concepts/descriptors.html), [validation](https://hiddentale.github.io/vulkan_rust/concepts/validation.html).

Examples: [vulkan-rust/examples](https://github.com/Hiddentale/vulkan_rust/tree/main/vulkan-rust/examples) — also `migration_check.rs`, `assets/`, `shaders/`.

### Gaps `n_vrgaps`

- No first-party MSAA/FXAA/TAA tutorial; only the pipeline multisample knob (default off in triangle-3).
- Depth testing is mentioned after triangle-4 in the guide but has no named example in this ladder.
- This file supersedes the earlier identity-card version at the same path.

Linked tags: tag_vrsrc
