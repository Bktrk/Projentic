import type { Note, Outline } from "../types";
import { groupName, taskName } from "../types";

interface NotesViewProps {
  outline: Outline;
  selectedNoteId: string | null;
  onSelect: (noteId: string) => void;
  onTitle: (title: string) => void;
  onContent: (content: string) => void;
}

export function NotesView({ outline, selectedNoteId, onSelect, onTitle, onContent }: NotesViewProps) {
  const note = outline.notes.find((item) => item.id === selectedNoteId) ?? null;
  return (
    <div className="notes">
      <ul className="note-list">
        {outline.notes.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={item.id === note?.id ? "note-button selected" : "note-button"}
              onClick={() => onSelect(item.id)}
            >
              <span>{item.title || "Untitled note"}</span>
              <small>{item.id}</small>
            </button>
          </li>
        ))}
        {outline.notes.length === 0 ? <li className="empty">No notes in this outline.</li> : null}
      </ul>
      {note ? (
        <NoteEditor outline={outline} note={note} onTitle={onTitle} onContent={onContent} />
      ) : (
        <p className="empty">Select a note.</p>
      )}
    </div>
  );
}

function NoteEditor({
  outline,
  note,
  onTitle,
  onContent,
}: {
  outline: Outline;
  note: Note;
  onTitle: (title: string) => void;
  onContent: (content: string) => void;
}) {
  return (
    <div className="note-editor">
      <input className="title-input" value={note.title} onChange={(event) => onTitle(event.target.value)} />
      <div className="note-links">
        {note.groupIds.length > 0 ? (
          <span>Groups: {note.groupIds.map((id) => groupName(outline, id)).join(", ")}</span>
        ) : null}
        {note.taskIds.length > 0 ? (
          <span>Tasks: {note.taskIds.map((id) => taskName(outline, id)).join(", ")}</span>
        ) : null}
        {note.tagIds.length > 0 ? <span>Tags: {note.tagIds.join(", ")}</span> : null}
      </div>
      <textarea value={note.content} onChange={(event) => onContent(event.target.value)} spellCheck={false} />
    </div>
  );
}
