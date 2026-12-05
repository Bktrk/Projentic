import { EditorView } from "@codemirror/view";

/** Theme for in-app markdown editors — Live Preview + app tokens. */
export const markdownEditorTheme = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    fontSize: "0.875rem",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-scroller": {
    fontFamily: "inherit",
    lineHeight: "1.625",
  },
  ".cm-content": {
    caretColor: "var(--foreground)",
    padding: "0.25rem 0",
    minHeight: "inherit",
  },
  ".cm-line": {
    padding: "0 0.125rem",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--foreground)",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "color-mix(in oklab, var(--primary) 25%, transparent)",
  },
  ".cm-gutters": {
    display: "none",
  },
  ".cm-activeLine": {
    backgroundColor: "transparent",
  },

  /* Headings */
  ".cm-md-h1": { fontSize: "1.125rem", fontWeight: "600", lineHeight: "1.4" },
  ".cm-md-h2": { fontSize: "1rem", fontWeight: "600", lineHeight: "1.4" },
  ".cm-md-h3": { fontSize: "0.9375rem", fontWeight: "600" },
  ".cm-md-h4, .cm-md-h5, .cm-md-h6": { fontWeight: "600" },

  /* Inline */
  ".cm-md-strong": { fontWeight: "700" },
  ".cm-md-em": { fontStyle: "italic" },
  ".cm-md-strike": { textDecoration: "line-through", opacity: "0.85" },
  ".cm-md-inline-code": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: "0.8125rem",
    backgroundColor: "var(--secondary)",
    borderRadius: "0.25rem",
    padding: "0.05rem 0.25rem",
  },
  ".cm-md-fenced-code": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: "0.8125rem",
    backgroundColor: "color-mix(in oklab, var(--secondary) 80%, transparent)",
  },
  ".cm-md-link, .cm-md-image": {
    color: "var(--primary)",
    textDecoration: "underline",
    textUnderlineOffset: "2px",
  },
  ".cm-md-blockquote": {
    color: "var(--muted-foreground)",
    borderLeft: "3px solid var(--border)",
    paddingLeft: "0.5rem",
  },
  ".cm-md-hr": {
    display: "inline-block",
    width: "100%",
    color: "var(--border)",
    letterSpacing: "-0.1em",
    userSelect: "none",
  },
  ".cm-md-task": {
    display: "inline-block",
    width: "1.25em",
    color: "var(--muted-foreground)",
  },

  /* Nested list bullets — depth → indent */
  ".cm-md-bullet": {
    display: "inline-block",
    color: "var(--muted-foreground)",
    fontWeight: "700",
    userSelect: "none",
  },
  ".cm-md-bullet-d0": { marginLeft: "0" },
  ".cm-md-bullet-d1": { marginLeft: "1.25em" },
  ".cm-md-bullet-d2": { marginLeft: "2.5em" },
  ".cm-md-bullet-d3": { marginLeft: "3.75em" },
  ".cm-md-bullet-d4": { marginLeft: "5em" },
  ".cm-md-bullet-d5": { marginLeft: "6.25em" },
  ".cm-md-bullet-d6": { marginLeft: "7.5em" },
});
