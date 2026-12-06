# BPP

BPP is a desktop outline for building a project with an AI agent. You and the agent edit the same markdown file. The app reloads when that edit has finished, not while the file is still being written.

![Outline](docs/screenshots/outline.png)

## Quick start

```bash
git clone https://github.com/Bktrk/projentic.git && cd projentic
```

Install a C toolchain and the Tauri 2 Linux libraries, then Rust 1.92 or newer (current stable) with rustup, and Node 22.

Fedora:

```bash
sudo dnf install webkit2gtk4.1-devel \
  openssl-devel \
  gtk3-devel \
  libappindicator-gtk3-devel \
  librsvg2-devel \
  curl \
  wget \
  file \
  libxdo-devel
sudo dnf group install "c-development"
```

Ubuntu or Debian:

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libgtk-3-dev \
  patchelf
```

Arch:

```bash
sudo pacman -Syu
sudo pacman -S --needed \
  webkit2gtk-4.1 \
  base-devel \
  curl \
  wget \
  file \
  openssl \
  appmenu-gtk-module \
  libappindicator-gtk3 \
  librsvg \
  xdotool
```

Rust, via rustup:

```bash
curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf | sh
```

Install Node 22, which provides `npm`. From the repo, build the UI and start the app:

```bash
cd ui && npm install && npm run build && cd ..
cargo run -p bpp
```

On a VM or a machine where WebKit’s GPU path is blank, set `WEBKIT_DISABLE_DMABUF_RENDERER=1`:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 GDK_BACKEND=x11 cargo run -p bpp
```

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

Outline, board, graph, relationships, checklists, calendar, notes, gallery, and pomodoro, plus settings and the stories timeline. Keys `1`–`9` switch the project views. Edits save themselves after a short pause, through the same atomic writer, so the app does not reload its own save.

A workspace can hold several projects. Each one is bound to its own markdown file. The sidebar searches across those projects, and the project switcher turns layers on and off. Edit outline opens the group, task, and tag editors. A task's side panel edits its relationships. Export project writes that project's markdown through the file chooser. Notes and descriptions import and export the same way.

The look is the old app. Tokens and component rules are in `STYLE.md`. Side-by-side shots of the same Engine direction outline:

| View | Old | New |
| --- | --- | --- |
| Outline | ![Old outline](docs/screenshots/old-outline.png) | ![New outline](docs/screenshots/new-outline.png) |
| Board | ![Old board](docs/screenshots/old-board.png) | ![New board](docs/screenshots/new-board.png) |
| Graph | ![Old graph](docs/screenshots/old-graph.png) | ![New graph](docs/screenshots/new-graph.png) |
| Checklists | ![Old checklists](docs/screenshots/old-checklists.png) | ![New checklists](docs/screenshots/new-checklists.png) |
| Calendar | ![Old calendar](docs/screenshots/old-calendar.png) | ![New calendar](docs/screenshots/new-calendar.png) |
| Notes | ![Old notes](docs/screenshots/old-notes.png) | ![New notes](docs/screenshots/new-notes.png) |
| Search | ![Old search](docs/screenshots/old-search.png) | ![New search](docs/screenshots/new-search.png) |
| Projects | ![Old project switcher](docs/screenshots/old-switcher.png) | ![New project switcher](docs/screenshots/new-switcher.png) |
| Relationships | ![Old relationships](docs/screenshots/old-relationships.png) | ![New relationships](docs/screenshots/new-relationships.png) |
| Gallery | ![Old gallery](docs/screenshots/old-gallery.png) | ![New gallery](docs/screenshots/new-gallery.png) |
| Pomodoro | ![Old pomodoro](docs/screenshots/old-pomodoro.png) | ![New pomodoro](docs/screenshots/new-pomodoro.png) |
| Settings | ![Old appearance](docs/screenshots/old-appearance.png) | ![New appearance](docs/screenshots/new-appearance.png) |
| Edit outline | ![Old edit outline](docs/screenshots/old-edit-outline.png) | ![New edit outline](docs/screenshots/new-edit-outline.png) |
| Export | ![Old export](docs/screenshots/old-export.png) | ![New export](docs/screenshots/new-export.png) |
| Stories | ![Old stories](docs/screenshots/old-stories.png) | ![New stories](docs/screenshots/new-stories.png) |

Task relationships open in the side panel. The file chooser used by import and export is the GTK dialog:

![Task relationships](docs/screenshots/new-task-relationships.png)

![File chooser](docs/screenshots/new-file-picker.png)

The graph is the old force simulation (push, pull, spacing, center, flow), with the same Forces, Jostle, Edges, and group controls. Pins are kept. A short recording of a jostle:

![Force graph moving](docs/screenshots/new-graph-motion.gif)

Due dates, graph pins, force-slider values, custom checklists, group and tag colors, completion images, and focus time are not in the `bpmanager-outline v2` dialect. They are stored in `name.md.bpp.json` beside the markdown file. That file is written with the same temp, fsync, and rename path, and the watcher only applies it after the JSON parses. It does not repeat task names or descriptions.

Settings, the project list, pomodoro, and story documents live in `bpp-workspace.json` in the workspace directory (`BPP_WORKSPACE`, or `workspace/` next to the examples). That file is written atomically too. The watcher watches the workspace tree and each bound markdown parent, and the window reloads only after a settled parse. The app's own bytes are ignored.

Story import and export still use the `bpstories-timeline v1` dialect. That dialect does not keep ids, so the open story documents stay in the workspace file rather than being rebuilt from a markdown shadow.

## Build and run

Quick start installs Rust 1.92 or newer (current stable), Node 22, and the Tauri 2 Linux libraries, then builds the UI and runs the app. On a VM or a machine where WebKit’s GPU path is blank, that run is prefixed with `WEBKIT_DISABLE_DMABUF_RENDERER=1` and `GDK_BACKEND=x11`.

```bash
cargo test
```

`cargo run` serves the frontend that `npm run build` embedded. `src-tauri/tauri.conf.json` also has a dev URL on port 1420 for `cargo tauri dev`.

Set `BPP_EXAMPLES` to point the sample list at another directory of `.md` outlines. Set `BPP_WORKSPACE` to choose where project files and `bpp-workspace.json` are written. `BPP_PICK_OPEN` (newline-separated paths) and `BPP_PICK_SAVE` stand in for the file chooser when a dialog cannot be driven.

## Architecture

| Crate | Job |
| --- | --- |
| `bpp-model` | Groups, tasks, notes, edges, checklists, graph pins, and a `FlowProgram` slot |
| `bpp-markdown` | Parse and serialize `bpmanager-outline v2` (not pins, due dates, or checklists) |
| `bpp-store` | Atomic writes and the settled watcher, for the markdown file and the sidecar |
| `src-tauri` | Load and save the workspace, file chooser, and `workspace-settled` |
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
- a workspace round-trip that rebuilds a project from its markdown and sidecar (due date, pin, completion image, focus time, group color, note, tag, checklist) and keeps settings and the story name in the workspace file

## What does not match

The sample outlines have no completion images, so Gallery is the same empty state as the old app. The sidecar can store an image; the workspace test writes one and reads it back.

A task group's prose under its heading is not a field on the editor's group model, so a save of that project can drop it. Names, nesting, colors, tasks, and notes stay.

The flow designer is still only the `FlowProgram` slot. The markdown dialect does not read or write it.
