import { indentLess } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import { EditorView, keymap } from "@codemirror/view";

const LIST_LINE = /^(\s*)([-+*]|\d+[.)])(\s+)/;
const INDENT = "  ";

function lineAtSelection(view: EditorView) {
  return view.state.doc.lineAt(view.state.selection.main.from);
}

function indentListLine(view: EditorView): boolean {
  const line = lineAtSelection(view);
  if (!LIST_LINE.test(line.text)) return false;
  const { main } = view.state.selection;
  view.dispatch({
    changes: { from: line.from, insert: INDENT },
    selection: { anchor: main.anchor + INDENT.length, head: main.head + INDENT.length },
  });
  return true;
}

function outdentListLine(view: EditorView): boolean {
  const line = lineAtSelection(view);
  const m = line.text.match(/^(\s+)([-+*]|\d+[.)])\s/);
  if (!m) return indentLess(view);
  const remove = Math.min(INDENT.length, m[1].length);
  if (remove <= 0) return false;
  const { main } = view.state.selection;
  view.dispatch({
    changes: { from: line.from, to: line.from + remove },
    selection: {
      anchor: Math.max(line.from, main.anchor - remove),
      head: Math.max(line.from, main.head - remove),
    },
  });
  return true;
}

/** Tab / Shift-Tab list indent; Enter continues lists via markdownKeymap. */
export const markdownListKeymap = keymap.of([
  { key: "Tab", run: indentListLine },
  { key: "Shift-Tab", run: outdentListLine },
]);

export function cursorInListItem(state: EditorView["state"]): boolean {
  const pos = state.selection.main.from;
  let found = false;
  syntaxTree(state).iterate({
    from: pos,
    to: pos,
    enter(ref) {
      if (ref.type.name === "ListItem") found = true;
    },
  });
  return found;
}

export { LIST_LINE, indentListLine, outdentListLine };
