# Projentic

Projentic is a desktop app for planning a project with an AI agent. You and the agent work on the same markdown file. The agent edits `project.md`, and the app refreshes once that edit is finished, never halfway through a write.

![Outline view](docs/screenshots/outline.png)

## Features

- **One markdown file per project.** The file is the source of truth, so any editor or agent can change it.
- **Reliable live refresh.** Saves are atomic (temp file, `fsync`, rename). A Rust file watcher waits for a quiet period, reads the file twice, and only reloads when the contents parse. The app's own saves never trigger a reload.
- **Views:** Outline, Board, Graph, Relationships, Checklists, Calendar, Notes and Gallery, plus Settings and a stories timeline.
- **Force-directed graph** of tasks and their dependencies, with Forces, Jostle and Edges controls, pinning, and a depth control (scroll the graph to step through layers).
- **Workspaces with several projects.** Turn project layers on and off, search across all of them, and import or export projects as markdown.
- **Tasks** with status, due date, task group, tags, description, dependencies and an automatic priority.

![Graph view](docs/screenshots/graph.png)

![Task details](docs/screenshots/task-details.png)

![Edit outline](docs/screenshots/edit-outline.png)

![Notes](docs/screenshots/notes.png)

## Quick start

Clone the repo:

```bash
git clone https://github.com/Bktrk/projentic.git && cd projentic
```

Install a C toolchain and the Tauri 2 Linux libraries.

Fedora:

```bash
sudo dnf install webkit2gtk4.1-devel openssl-devel gtk3-devel \
  libappindicator-gtk3-devel librsvg2-devel curl wget file libxdo-devel
sudo dnf group install "c-development"
```

Ubuntu or Debian:

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
  libgtk-3-dev patchelf
```

Install Rust 1.92 or newer with [rustup](https://rustup.rs) and Node 22 (it provides `npm`). Then build the UI and run the app:

```bash
cd ui && npm install && npm run build && cd ..
cargo run -p projentic
```

If the window is blank (common in VMs), turn off WebKit's GPU path:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 GDK_BACKEND=x11 cargo run -p projentic
```

The app opens the sample projects in `examples/`.

### Your own projects

| Variable | Meaning |
| --- | --- |
| `PROJENTIC_EXAMPLES` | Directory of `.md` outlines to load |
| `PROJENTIC_WORKSPACE` | Directory where project files and `projentic-workspace.json` are written |

## Project layout

| Path | Job |
| --- | --- |
| `crates/projentic-model` | Groups, tasks, notes, edges, checklists and graph pins |
| `crates/projentic-markdown` | Parse and serialize the `bpmanager-outline v2` markdown format |
| `crates/projentic-store` | Atomic writes and the settled file watcher |
| `src-tauri` | Tauri shell: workspace loading and saving, file chooser, refresh events |
| `ui` | React and TypeScript interface |

Due dates, graph pins, force settings, custom checklists and colors are stored next to the markdown file in `name.md.projentic.json`. Settings, the project list and stories live in `projentic-workspace.json` in the workspace directory. If those files are missing, the app still reads the old `name.md.bpp.json` and `bpp-workspace.json` names (and copies them to the new names). The `BPP_EXAMPLES` and `BPP_WORKSPACE` environment variables still work as fallbacks.

Agents writing these files should follow [AGENTS.md](AGENTS.md).

## Dev: FPS overlay

While the app is running, another terminal can show or hide a tiny graph FPS readout. Each command writes `~/.config/projentic/fps` and exits immediately:

```bash
cargo run -p projentic -- fps on
cargo run -p projentic -- fps off
cargo run -p projentic -- fps toggle
```

## Tests

```bash
cargo test
```

The tests cover atomic replacement, the settled watcher (a chunked external write produces exactly one event with the finished text, and unparseable bytes never settle), the app's own saves not reloading, and markdown round-trips of every sample outline.

## License

See [LICENSE](LICENSE).
