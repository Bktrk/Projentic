import { useCallback, useEffect, useRef, useState } from "react";
import { onProjectSettled, openOutline, pickMarkdownFile, saveOutline, workspaceSnapshot } from "./api";
import type { ExampleFile, KanbanColumn, Outline, ViewName } from "./types";
import { mapTask, preferNote, preferTask, withColumn } from "./types";
import { BoardView } from "./views/BoardView";
import { GraphView } from "./views/GraphView";
import { NotesView } from "./views/NotesView";
import { OutlineView, TaskDetail } from "./views/OutlineView";

const VIEWS: { id: ViewName; label: string; key: string }[] = [
  { id: "outline", label: "Outline", key: "1" },
  { id: "board", label: "Board", key: "2" },
  { id: "notes", label: "Notes", key: "3" },
  { id: "graph", label: "Graph", key: "4" },
];

type Banner =
  | { kind: "conflict"; path: string; outline: Outline }
  | { kind: "switch"; path: string };

export function App() {
  const [view, setView] = useState<ViewName>("outline");
  const [examples, setExamples] = useState<ExampleFile[]>([]);
  const [path, setPath] = useState<string | null>(null);
  const [outline, setOutline] = useState<Outline | null>(null);
  const [dirty, setDirty] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const live = useRef({ path, dirty });
  live.current = { path, dirty };

  const applyLoaded = useCallback((nextPath: string, next: Outline, message: string | null) => {
    setPath(nextPath);
    setOutline(next);
    setDirty(false);
    setBanner(null);
    setError(null);
    setSelectedTaskId((current) => preferTask(next, current));
    setSelectedNoteId((current) => preferNote(next, current));
    if (message) setFlash(message);
  }, []);

  const loadPath = useCallback(
    async (nextPath: string, message: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const opened = await openOutline(nextPath);
        applyLoaded(opened.path, opened.outline, message);
        setExamples((current) => ensureExample(current, opened.path));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : String(caught));
      } finally {
        setLoading(false);
      }
    },
    [applyLoaded],
  );

  useEffect(() => {
    let cancelled = false;
    workspaceSnapshot()
      .then((snapshot) => {
        if (cancelled) return;
        setExamples(snapshot.examples);
        if (snapshot.suggestedPath) {
          return loadPath(snapshot.suggestedPath, null);
        }
        setLoading(false);
      })
      .catch((caught) => {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : String(caught));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadPath]);

  useEffect(() => {
    const pending = onProjectSettled((event) => {
      if (event.path !== live.current.path) return;
      if (live.current.dirty) {
        setBanner({ kind: "conflict", path: event.path, outline: event.outline });
        return;
      }
      applyLoaded(event.path, event.outline, "Updated from disk");
    });
    return () => {
      void pending.then((stop) => stop());
    };
  }, [applyLoaded]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 2400);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const edit = useCallback((update: (current: Outline) => Outline) => {
    setOutline((current) => (current ? update(current) : current));
    setDirty(true);
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (!path || !outline) return false;
    try {
      await saveOutline(path, outline);
      setDirty(false);
      setBanner(null);
      setFlash("Saved");
      setError(null);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      return false;
    }
  }, [path, outline]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target?.closest("input, textarea, select");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
        return;
      }
      if (typing) return;
      const next = VIEWS.find((item) => item.key === event.key);
      if (next) setView(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const requestPath = (nextPath: string) => {
    if (nextPath === path) return;
    if (dirty) {
      setBanner({ kind: "switch", path: nextPath });
      return;
    }
    void loadPath(nextPath, null);
  };

  const openOther = async () => {
    const picked = await pickMarkdownFile();
    if (picked) requestPath(picked);
  };

  const doneCount = outline?.tasks.filter((task) => task.status === "completed").length ?? 0;
  const totalCount = outline?.tasks.length ?? 0;
  const fileName = path ? path.split(/[/\\]/).pop() ?? path : "No file";

  return (
    <div className="shell" data-flash={flash === "Updated from disk" ? "disk" : undefined}>
      <header className="topbar">
        <div className="brand">
          <span className="wordmark">BPP</span>
          <div className="project">
            <strong>{outline?.projectName ?? "Outline"}</strong>
            <span>{fileName}</span>
          </div>
        </div>
        <nav className="views">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              id={`view-${item.id}`}
              type="button"
              className={view === item.id ? "active" : ""}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <span className="stat">
            {doneCount}/{totalCount} done
          </span>
          <select
            id="file-select"
            value={path ?? ""}
            onChange={(event) => requestPath(event.target.value)}
          >
            {examples.map((example) => (
              <option key={example.path} value={example.path}>
                {example.fileName}
              </option>
            ))}
            {path && !examples.some((example) => example.path === path) ? (
              <option value={path}>{fileName}</option>
            ) : null}
          </select>
          <button type="button" className="ghost" onClick={() => void openOther()}>
            Open
          </button>
          <button id="save-button" type="button" className="primary" onClick={() => void save()} disabled={!outline}>
            Save
          </button>
          <span id="disk-flash" className={statusClass(dirty, flash)}>
            {dirty ? "Unsaved" : flash ?? "Watching"}
          </span>
        </div>
      </header>

      {banner ? (
        <div className="banner" role="status">
          {banner.kind === "conflict" ? (
            <>
              <p>The file changed on disk while you have unsaved edits.</p>
              <div>
                <button type="button" onClick={() => applyLoaded(banner.path, banner.outline, "Loaded disk version")}>
                  Load disk version
                </button>
                <button type="button" className="ghost" onClick={() => setBanner(null)}>
                  Keep mine
                </button>
              </div>
            </>
          ) : (
            <>
              <p>Save or discard edits before opening another outline.</p>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    void save().then((saved) => {
                      if (saved) return loadPath(banner.path, null);
                      return undefined;
                    });
                  }}
                >
                  Save and switch
                </button>
                <button type="button" className="ghost" onClick={() => void loadPath(banner.path, null)}>
                  Discard
                </button>
                <button type="button" className="ghost" onClick={() => setBanner(null)}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
      {error ? <div className="banner error">{error}</div> : null}

      <main className={view === "outline" ? "workspace split" : "workspace"}>
        {loading && !outline ? <p className="empty">Opening outline…</p> : null}
        {!loading && !outline ? (
          <p className="empty">Open a markdown outline. Sample files live in examples/.</p>
        ) : null}
        {outline && view === "outline" ? (
          <>
            <OutlineView
              outline={outline}
              selectedTaskId={selectedTaskId}
              onSelect={setSelectedTaskId}
              onToggle={(taskId) =>
                edit((current) =>
                  mapTask(current, taskId, (task) =>
                    withColumn(task, task.status === "completed" ? "todo" : "done"),
                  ),
                )
              }
            />
            <TaskDetail
              outline={outline}
              taskId={selectedTaskId}
              onRename={(name) => edit((current) => mapTask(current, selectedTaskId ?? "", (task) => ({ ...task, name })))}
              onDescribe={(description) =>
                edit((current) => mapTask(current, selectedTaskId ?? "", (task) => ({ ...task, description })))
              }
              onColumn={(column: KanbanColumn) =>
                edit((current) => mapTask(current, selectedTaskId ?? "", (task) => withColumn(task, column)))
              }
            />
          </>
        ) : null}
        {outline && view === "board" ? (
          <BoardView
            outline={outline}
            selectedTaskId={selectedTaskId}
            onSelect={setSelectedTaskId}
            onMove={(taskId, column) => edit((current) => mapTask(current, taskId, (task) => withColumn(task, column)))}
          />
        ) : null}
        {outline && view === "notes" ? (
          <NotesView
            outline={outline}
            selectedNoteId={selectedNoteId}
            onSelect={setSelectedNoteId}
            onTitle={(title) =>
              edit((current) => ({
                ...current,
                notes: current.notes.map((note) =>
                  note.id === selectedNoteId ? { ...note, title } : note,
                ),
              }))
            }
            onContent={(content) =>
              edit((current) => ({
                ...current,
                notes: current.notes.map((note) =>
                  note.id === selectedNoteId ? { ...note, content } : note,
                ),
              }))
            }
          />
        ) : null}
        {outline && view === "graph" ? (
          <GraphView outline={outline} selectedTaskId={selectedTaskId} onSelect={setSelectedTaskId} />
        ) : null}
      </main>
    </div>
  );
}

function statusClass(dirty: boolean, flash: string | null): string {
  if (dirty) return "status unsaved";
  if (flash === "Updated from disk") return "status disk";
  if (flash) return "status saved";
  return "status";
}

function ensureExample(examples: ExampleFile[], filePath: string): ExampleFile[] {
  if (examples.some((example) => example.path === filePath)) return examples;
  const fileName = filePath.split(/[/\\]/).pop() ?? filePath;
  return [...examples, { fileName, path: filePath }];
}
