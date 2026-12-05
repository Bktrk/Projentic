import { RangeSetBuilder } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  WidgetType,
  type ViewUpdate,
} from "@codemirror/view";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";

const MARKER_NODES = new Set([
  "HeaderMark",
  "EmphasisMark",
  "CodeMark",
  "QuoteMark",
  "StrikethroughMark",
]);

const HEADING_CLASS: Record<string, string> = {
  ATXHeading1: "cm-md-h1",
  ATXHeading2: "cm-md-h2",
  ATXHeading3: "cm-md-h3",
  ATXHeading4: "cm-md-h4",
  ATXHeading5: "cm-md-h5",
  ATXHeading6: "cm-md-h6",
  SetextHeading1: "cm-md-h1",
  SetextHeading2: "cm-md-h2",
};

const STYLE_NODES: Record<string, string> = {
  StrongEmphasis: "cm-md-strong",
  Emphasis: "cm-md-em",
  Strikethrough: "cm-md-strike",
  InlineCode: "cm-md-inline-code",
  FencedCode: "cm-md-fenced-code",
};

function selectionOverlaps(
  from: number,
  to: number,
  state: EditorState,
): boolean {
  for (const range of state.selection.ranges) {
    if (range.from <= to && range.to >= from) return true;
  }
  return false;
}

function listItemDepth(node: SyntaxNode): number {
  let depth = 0;
  let cur: SyntaxNode | null = node;
  while (cur) {
    if (cur.type.name === "ListItem") depth += 1;
    cur = cur.parent;
  }
  return Math.max(0, depth - 1);
}

function isOrderedListMark(text: string): boolean {
  return /^\d+[.)]$/.test(text.trim());
}

class BulletWidget extends WidgetType {
  constructor(
    readonly depth: number,
    readonly ordered: boolean,
    readonly label: string,
  ) {
    super();
  }

  eq(other: BulletWidget) {
    return (
      this.depth === other.depth &&
      this.ordered === other.ordered &&
      this.label === other.label
    );
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = `cm-md-bullet cm-md-bullet-d${Math.min(this.depth, 6)}`;
    span.textContent = this.ordered ? `${this.label} ` : "• ";
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  ignoreEvent() {
    return false;
  }
}

class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  eq(other: TaskWidget) {
    return this.checked === other.checked;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-md-task";
    span.textContent = this.checked ? "☑ " : "☐ ";
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  ignoreEvent() {
    return false;
  }
}

class HrWidget extends WidgetType {
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-md-hr";
    span.textContent = "────────────";
    return span;
  }
  eq() {
    return true;
  }
}

/** Content bounds with marker tokens excluded. */
function innerContentRange(node: SyntaxNode): { from: number; to: number } {
  let from = node.from;
  let to = node.to;
  const cur = node.cursor();
  if (cur.firstChild()) {
    do {
      if (
        MARKER_NODES.has(cur.type.name) ||
        cur.type.name === "ListMark" ||
        cur.type.name === "LinkMark" ||
        cur.type.name === "TaskMarker" ||
        cur.type.name === "URL"
      ) {
        if (cur.from <= from) from = Math.max(from, cur.to);
        if (cur.to >= to) to = Math.min(to, cur.from);
      }
    } while (cur.nextSibling());
  }
  return { from, to };
}

type Pending = { from: number; to: number; dec: Decoration };

function buildDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const pending: Pending[] = [];
  const add = (from: number, to: number, dec: Decoration) => {
    if (from > to) return;
    pending.push({ from, to, dec });
  };

  syntaxTree(state).iterate({
    enter(ref: SyntaxNodeRef) {
      const name = ref.type.name;

      if (name === "ListMark") {
        const item = ref.node.parent;
        if (!item || item.type.name !== "ListItem") return;
        if (selectionOverlaps(item.from, item.to, state)) return;

        const line = state.doc.lineAt(ref.from);
        const markText = state.doc.sliceString(ref.from, ref.to);
        const ordered = isOrderedListMark(markText);
        const depth = listItemDepth(item);
        const before = state.doc.sliceString(line.from, ref.from);
        const hideFrom = /^\s*$/.test(before) ? line.from : ref.from;
        let hideTo = ref.to;
        if (
          hideTo < line.to &&
          state.doc.sliceString(hideTo, hideTo + 1) === " "
        ) {
          hideTo += 1;
        }
        add(
          hideFrom,
          hideTo,
          Decoration.replace({
            widget: new BulletWidget(depth, ordered, markText.trim()),
          }),
        );
        return;
      }

      if (name === "TaskMarker") {
        const scope = ref.node.parent ?? ref.node;
        if (selectionOverlaps(scope.from, scope.to, state)) return;
        const raw = state.doc.sliceString(ref.from, ref.to);
        const checked = /\[[xX]\]/.test(raw);
        add(
          ref.from,
          ref.to,
          Decoration.replace({ widget: new TaskWidget(checked) }),
        );
        return;
      }

      if (name === "Link" || name === "Image") {
        if (selectionOverlaps(ref.from, ref.to, state)) return;
        const cur = ref.node.cursor();
        let labelFrom = -1;
        let labelTo = -1;
        if (cur.firstChild()) {
          do {
            if (cur.type.name === "LinkMark" || cur.type.name === "URL") {
              add(cur.from, cur.to, Decoration.replace({}));
            } else if (labelFrom < 0 && cur.type.name !== "LinkMark") {
              labelFrom = cur.from;
              labelTo = cur.to;
            }
          } while (cur.nextSibling());
        }
        if (labelFrom >= 0 && labelFrom < labelTo) {
          add(
            labelFrom,
            labelTo,
            Decoration.mark({
              class: name === "Image" ? "cm-md-image" : "cm-md-link",
            }),
          );
        }
        return;
      }

      if (MARKER_NODES.has(name)) {
        const parent = ref.node.parent ?? ref.node;
        if (!selectionOverlaps(parent.from, parent.to, state)) {
          add(ref.from, ref.to, Decoration.replace({}));
        }
        return;
      }

      if (selectionOverlaps(ref.from, ref.to, state)) return;

      const headingCls = HEADING_CLASS[name];
      if (headingCls) {
        const inner = innerContentRange(ref.node);
        if (inner.from < inner.to) {
          add(inner.from, inner.to, Decoration.mark({ class: headingCls }));
        }
        return;
      }

      if (name === "Blockquote") {
        add(ref.from, ref.to, Decoration.mark({ class: "cm-md-blockquote" }));
        return;
      }

      if (name === "HorizontalRule") {
        add(
          ref.from,
          ref.to,
          Decoration.replace({ widget: new HrWidget() }),
        );
        return;
      }

      const styleCls = STYLE_NODES[name];
      if (styleCls) {
        const inner = innerContentRange(ref.node);
        if (inner.from < inner.to) {
          add(inner.from, inner.to, Decoration.mark({ class: styleCls }));
        }
      }
    },
  });

  pending.sort((a, b) => a.from - b.from || a.to - b.to);
  const builder = new RangeSetBuilder<Decoration>();
  let lastTo = -1;
  for (const p of pending) {
    if (p.from < lastTo) continue;
    builder.add(p.from, p.to, p.dec);
    lastTo = p.to;
  }
  return builder.finish();
}

export const markdownLivePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

export function markdownLivePreviewExtension(enabled: boolean) {
  return enabled ? [markdownLivePreviewPlugin] : [];
}
