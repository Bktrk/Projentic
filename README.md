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

Outline, board, notes, and graph. The window opens `examples/engine-direction.md` (the old `Data/` outlines and `bpproj.md` are in `examples/` too). Keys `1`–`4` switch views. Ctrl+S saves. If the file changes on disk while you have unsaved edits, the app asks before replacing them.

![Board](docs/screenshots/board.png)

![Notes](docs/screenshots/notes.png)

![Graph](docs/screenshots/graph.png)

Dragging a card between board columns, checking a task, and editing a note or description stay in memory until you save. The save rewrites the markdown file.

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
| `bpp-model` | Groups, tasks, notes, edges, and a `FlowProgram` slot |
| `bpp-markdown` | Parse and serialize `bpmanager-outline v2` |
| `bpp-store` | Atomic writes and the settled watcher |
| `src-tauri` | Open, save, and one `project-settled` event |
| `ui` | React views. It does not watch the disk |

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

Pomodoro, gallery, stories and timelines, custom checklists, calendar, and merging layers. The graph is laid out in the view; positions are not written back into the file. The flow designer is only the model slot described above.
