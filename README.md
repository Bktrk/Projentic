# BPP

BPP is a desktop outline for building a project with an AI agent. You and the agent edit the same markdown file. The app reloads when that edit has finished, not while the file is still being written.

![Outline](docs/screenshots/outline.png)

## Why

The previous app watched files from JavaScript, polled on a timer, and kept a second copy of the outline in `bp-data.json`. A save was a plain write, so a reader could observe a half-written file and treat it as a finished outline.

This rewrite keeps one source of truth: the markdown file.

- A save writes a temporary file in the same directory, calls `fsync`, then renames it over the target. Readers see the previous file or the whole new file.
- A Rust watcher (`notify`) waits out a quiet period (400ms), reads the file twice 150ms apart, and only then accepts it.
- The bytes have to parse as `bpmanager-outline v2`. A torn or nonsense write does not reload the UI.
- Before its own rename, the app records the exact bytes it is about to publish. That save does not come back as a reload. A later edit from outside still does.

An external edit of `examples/engine-direction.md` while the window is open:

![Live refresh](docs/screenshots/live-refresh.gif)

## Views

Outline, board, graph, checklists, calendar, and notes. The window opens `examples/engine-direction.md`. Keys `1`–`6` switch those views. Edits save themselves after a short pause, through the same atomic writer, so the app does not reload its own save.

The look is the old app. Tokens and component rules are in `STYLE.md`. Side-by-side shots of the same Engine direction outline:

| View | Old | New |
| --- | --- | --- |
| Outline | ![Old outline](docs/screenshots/old-outline.png) | ![New outline](docs/screenshots/new-outline.png) |
| Board | ![Old board](docs/screenshots/old-board.png) | ![New board](docs/screenshots/new-board.png) |
| Graph | ![Old graph](docs/screenshots/old-graph.png) | ![New graph](docs/screenshots/new-graph.png) |
| Checklists | ![Old checklists](docs/screenshots/old-checklists.png) | ![New checklists](docs/screenshots/new-checklists.png) |
| Calendar | ![Old calendar](docs/screenshots/old-calendar.png) | ![New calendar](docs/screenshots/new-calendar.png) |
| Notes | ![Old notes](docs/screenshots/old-notes.png) | ![New notes](docs/screenshots/new-notes.png) |

The graph is the old force simulation (push, pull, spacing, center, flow), with the same Forces, Jostle, Edges, and group controls. Pins are kept. A short recording of a jostle:

![Force graph moving](docs/screenshots/new-graph-motion.gif)

Due dates, graph pins, force-slider values, and custom checklists are not in the `bpmanager-outline v2` dialect. They are stored in `name.md.bpp.json` beside the markdown file. That file is written with the same temp, fsync, and rename path, and the watcher only applies it after the JSON parses. It does not repeat task names or descriptions.

## Build and run

Rust 1.92 or newer (current stable), Node 22, and the Tauri 2 Linux libraries: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`, and a C toolchain.

```bash
cd ui && npm install && npm run build
cargo test
cargo run -p bpp
```

On a VM or a machine where WebKit’s GPU path is blank:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 GDK_BACKEND=x11 cargo run -p bpp
```

`cargo run` serves the frontend that `npm run build` embedded. `src-tauri/tauri.conf.json` also has a dev URL on port 1420 for `cargo tauri dev`.

Set `BPP_EXAMPLES` to point the sample list at another directory of `.md` outlines.

## Architecture

| Crate | Job |
| --- | --- |
| `bpp-model` | Groups, tasks, notes, edges, checklists, graph pins, and a `FlowProgram` slot |
| `bpp-markdown` | Parse and serialize `bpmanager-outline v2` (not pins, due dates, or checklists) |
| `bpp-store` | Atomic writes and the settled watcher, for the markdown file and the sidecar |
| `src-tauri` | Open, save, and one `project-settled` event |
| `ui` | The old React views. They do not watch the disk |

The dialect matches the old files: a `#` title, `_Format: bpmanager-outline v2_`, `##` groups, tasks with `` `active` `` or `` `done` `` and a `t_` id, trailing `Depends:` / `Uses:` / `May use:`, and a `## Notes` section with `Linked groups|tasks|tags`. `` `in_progress` `` is an extra status tick so the middle board column survives a round-trip. Theme and window state stay out of the file. Intro text and `_Version:` lines are kept, so a save does not erase them.

`FlowProgram` is reserved for a later visual flow designer: on awake, do something, wait, and if the user says a phrase, ask and continue. The type is on the outline. The markdown dialect does not read or write it yet.

## Tests

`cargo test` covers:

- an atomic replace, including readers that only ever see a complete document
- a chunked external write that produces exactly one settled event, whose text is the finished file
- bytes that do not parse, which do not settle, and a later valid write, which does
- the app’s own save, which does not reload, followed by an external write, which does
- a round-trip of `examples/bpproj.md` and every outline copied from the old `Data/*.md` files: parse, serialize, parse again, same document

## Not in this pass

Relationships, gallery, pomodoro, settings, and the project switcher stay out. Group and tag editor dialogs and the outline-import wizard are still the old buttons, but they do not open a working dialog yet. The flow designer is only the `FlowProgram` slot. Appearance (theme, accent, tint, brightness, chrome) stays out of both the markdown file and the sidecar.
