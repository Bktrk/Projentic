# Game engine framework

_Exported: 2026-09-03T02:45:03.000Z_
_Format: bpmanager-outline v2_
_Version: 1.0 · supersedes game-engine-architecture.md_

Read top to bottom. Finish each section’s exit before moving on. Prefer one working vertical slice over completing every subsystem in theory. Tasks are actions. Notes hold durable detail.

## Purpose `g_gefpurpose`

### Assign every problem to a layer `active` `t_gefplace`

A game engine framework is a reusable runtime: platform services, core utilities, a game loop, subsystem hosts, resource loading, and a defined way for game code to plug in. The graphics API (Vulkan, D3D12, Metal, and similar) is not the engine; it sits behind a thin backend.

An **engine** owns the main loop and calls into game code. A **library** is called from a loop you own (Nystrom, Game Programming Patterns — Game Loop).

Exit: any failure can be assigned to a layer.

## Layering `g_geflayers`

### Keep dependencies pointing down `active` `t_gefdeps`

```text
Game / scripts
  → Engine API (world, entities, components)
  → Subsystems (render, physics, audio, input, animation, net, AI, …)
  → Resources / assets
  → Core (memory, math, jobs, log, containers)
  → Platform (window, files, threads, time)
  → OS / drivers / graphics API
```

Subsystems communicate through the Engine API or explicit channels (events, shared world data). They do not reach across each other’s internals.

Depends: t_gefplace

## Floor `g_geffloor`

### Build the platform layer `active` `t_gefplat`

Window, clock, raw input, files, threads. Exit: open a window and read time and input with no game logic.

Depends: t_gefdeps

### Stand up core `active` `t_gefcore`

Math, containers, allocators, logging, asserts, job-pool stubs. Exit: core builds and runs alone.

Depends: t_gefplat

### Wrap the graphics backend `active` `t_gefbackend`

Hide the native GPU API behind a thin interface. Game code does not call the API directly. Exit: one clearable surface is available through the wrapper.

Depends: t_gefcore

### Return to Floor when stuck `active` `t_geffloorret`

If later work fails on window, time, memory, or API ownership, return here. Otherwise advance to Thin runtime.

Depends: t_gefbackend

## Thin runtime `g_gefthin`

### Own the game loop `active` `t_gefloop`

Phases: process input (non-blocking) → fixed simulation steps → render. Prefer a fixed update timestep for physics and gameplay stability; render at a variable rate. Pass residual lag into render for interpolation between simulation states when motion must look smooth (Nystrom).

Exit: the loop runs at a known cadence with explicit phases.

Depends: t_geffloorret

### Draw one object through the backend `active` `t_gefdraw`

Clear and draw one mesh through the graphics wrapper. Exit: something visible every frame.

Depends: t_gefloop

### Open one resource path `active` `t_gefres`

File → CPU data → GPU or runtime object with a handle and lifetime rules. Exit: replace or reload that asset without rewriting the loop.

Depends: t_gefdraw

### Leave Thin runtime `active` `t_gefthinexit`

Exit condition for this walk: platform + core + loop + backend + one resource path.

Depends: t_gefres

## Subsystems `g_gefsub`

### Follow the add-module process `active` `t_gefmodproc`

For each subsystem: define the interface, initialization order, tick phase, and reverse shutdown. The module must be replaceable.

Depends: t_gefthinexit

### Add input `active` `t_gefinput`

Device state maps to named actions. Gameplay reads actions only. Exit: no scattered raw key checks in game rules.

Depends: t_gefmodproc

### Add world and scene `active` `t_gefscene`

Entities and components (or an equivalent model), spawn and despawn. Systems query shared world data. Exit: adding an entity with data causes systems to react.

Depends: t_gefinput

### Add physics `active` `t_gefphys`

Collision first, then dynamics. Step on the fixed update. Exit: one body moves or collides from the loop, not ad-hoc math in draw.

Depends: t_gefscene
Uses: t_gefloop

### Add audio `active` `t_gefaudio`

Play, stop, and mix. Spatial audio later. Exit: a sound fires from an event without touching render.

May use: t_gefinput

### Add animation `active` `t_gefanim`

Clips produce poses that feed render. Exit: a pose updates each frame from data.

May use: t_gefphys, t_gefdraw

### Defer net and AI `active` `t_gefdefer`

Networking and AI are optional modules. Know where they would tick; do not build them before a vertical slice needs them.

May use: t_gefscene

### Subsystem return loop `active` `t_gefsubloop`

After each module: confirm interface, init, tick, and shutdown. Then either add the next subsystem or advance to Content when input + scene + at least one of physics or audio are in place.

Depends: t_gefscene
May use: t_gefphys, t_gefaudio, t_gefanim

## Content `g_gefcontent`

### Separate tools from runtime `active` `t_geftools`

Tools author data. Runtime loads cooked or imported assets. Exit: content can change without recompiling engine core (even if import is still manual).

Depends: t_gefsubloop

### Build one import path `active` `t_gefcook`

One asset type with a repeatable source → engine format path. Exit: that type has a documented cook or import story.

Depends: t_geftools
Uses: t_gefres

### Drive one behaviour from data or script `active` `t_gefscript`

Gameplay calls only the Engine API, not platform or GPU APIs. Exit: one behaviour lives outside the engine binary.

Depends: t_gefcook
Uses: t_gefscene

### Leave Content `active` `t_gefcontentexit`

Exit: tools/runtime split, one import path, one data-driven or scripted behaviour.

Depends: t_gefscript

## Full framework `g_geffull`

### Split core, game, and middleware `active` `t_gefbounds`

Engine core owns the loop, platform, core utilities, resources, and subsystem hosts. Game owns title-specific rules and content. Middleware (physics, audio, and similar libraries) is wrapped, not rewritten.

Depends: t_gefplace

### Fix init and shutdown order `active` `t_geforder`

Typical bring-up: core → platform → graphics → audio → physics → resources → scene → scripting → game. Shutdown in reverse. Exit: clean boot and exit with no leaked subsystems.

Depends: t_gefbounds
Uses: t_gefsubloop

### Run one vertical slice `active` `t_gefslice`

One playable path using real subsystems: input → simulation → present → asset. Exit: the framework carries a small demo game, not only a triangle.

Depends: t_geforder, t_gefcontentexit

### Grow by slice `active` `t_gefgrow`

Standing loop: finish a slice → identify a missing service → add it via the subsystem process → improve import and tools → next slice.

Depends: t_gefslice
May use: t_gefsubloop, t_gefcook

## Notes

### Default frame order `n_gefframe`

```text
pump platform events
read input
while fixed timestep available:
  physics / simulation step
animation and other variable updates
build render work and submit
present
audio tick as required
```

Exact order varies by title. Fixed simulation with variable rendering is the common professional pattern. Residual time between simulation steps can drive render interpolation (Nystrom).

### Defer until a slice needs them `n_gefdefer`

Full material and pass systems, networking, editor UI polish, and large-scale streaming. Add them when a vertical slice fails without them.

### Related discipline `n_gefcs`

From the modern computer scientist outline: choose data structures by cost; state invariants across a frame and across resource lifetime; treat memory and concurrency as first-class; apply version control, behaviour tests, and small reviewable changes to the engine itself.

See `modern-computer-scientist.md` in this folder.

### References `n_gefrefs`

- Jason Gregory, *Game Engine Architecture* — subsystem and pipeline survey for real engines.
- Robert Nystrom, [Game Loop](https://gameprogrammingpatterns.com/game-loop.html) — engine versus library; fixed update with variable render; interpolation.
- Eric Lengyel, [An Overview of Game Engine Architecture](http://terathon.com/vtgame_lengyel.pdf) — platform and manager layering sketch.
- Vulkan Documentation Project, [Architectural Patterns](https://docs.vulkan.org/tutorial/latest/Building_a_Simple_Engine/Engine_Architecture/02_architectural_patterns.html) — rendering engine versus full game engine; layered and component patterns.

Linked tags: tag_geframework

### Exit cheat sheet `n_gefexit`

| Walk | Leave when |
| --- | --- |
| Purpose / Layering | Problems map to a layer; dependencies point down |
| Floor | Window, core, and graphics backend wrapper exist |
| Thin runtime | Loop, first draw, and one resource path work |
| Subsystems | Input + scene + physics or audio; add-module process is clear |
| Content | Tools/runtime split, one import path, one external behaviour |
| Full framework | Bounds clear, init order solid, one vertical slice runs |

Linked groups: g_geffloor, g_gefthin, g_gefsub, g_gefcontent, g_geffull
