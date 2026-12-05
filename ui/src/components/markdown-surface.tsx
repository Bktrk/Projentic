import { useEffect, useRef, useState } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownKeymap } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  keymap,
  placeholder as cmPlaceholder,
} from "@codemirror/view";
import { Code2 } from "lucide-react";
import { Markdown, markdownBodyClassName } from "@/components/markdown";
import { markdownLivePreviewExtension } from "@/lib/codemirror/markdown-live-preview";
import { markdownListKeymap } from "@/lib/codemirror/markdown-list-keymap";
import { markdownEditorTheme } from "@/lib/codemirror/markdown-editor-theme";
import { cn } from "@/lib/utils";

export function MarkdownSurface({
  value,
  onChange,
  documentKey,
  placeholder = "Click to write…",
  className,
  bordered = false,
  minHeight = "min-h-[5.5rem]",
}: {
  value: string;
  onChange: (next: string) => void;
  /** Recreate the editor when the backing document changes (note id, task id). */
  documentKey?: string;
  placeholder?: string;
  className?: string;
  bordered?: boolean;
  minHeight?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const livePreviewCompartment = useRef(new Compartment());
  const [sourceMode, setSourceMode] = useState(false);
  /** Reading = unfocused / not editing. Editor mounts only while focused. */
  const [readingMode, setReadingMode] = useState(true);
  const focusAfterMount = useRef(false);

  onChangeRef.current = onChange;

  useEffect(() => {
    setSourceMode(false);
    setReadingMode(true);
  }, [documentKey]);

  useEffect(() => {
    if (readingMode) {
      viewRef.current?.destroy();
      viewRef.current = null;
      return;
    }
    const host = hostRef.current;
    if (!host) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          markdown({ addKeymap: false, extensions: GFM }),
          markdownListKeymap,
          keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap]),
          markdownEditorTheme,
          EditorView.lineWrapping,
          EditorView.editorAttributes.of({
            class: cn("cm-md-surface", bordered && "cm-md-bordered"),
          }),
          cmPlaceholder(placeholder),
          livePreviewCompartment.current.of(
            markdownLivePreviewExtension(!sourceMode),
          ),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
        ],
      }),
      parent: host,
    });

    viewRef.current = view;
    if (focusAfterMount.current) {
      focusAfterMount.current = false;
      view.focus();
    }

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- value at mount; synced below
  }, [documentKey, readingMode, bordered, placeholder]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || readingMode) return;
    const cur = view.state.doc.toString();
    if (cur !== value) {
      view.dispatch({
        changes: { from: 0, to: cur.length, insert: value },
      });
    }
  }, [value, readingMode]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || readingMode) return;
    view.dispatch({
      effects: livePreviewCompartment.current.reconfigure(
        markdownLivePreviewExtension(!sourceMode),
      ),
    });
  }, [sourceMode, readingMode]);

  const enterEdit = (opts?: { source?: boolean }) => {
    focusAfterMount.current = true;
    if (opts?.source != null) setSourceMode(opts.source);
    setReadingMode(false);
  };

  const shellClass = cn(
    "w-full min-w-0",
    bordered && "rounded-md border border-border bg-card",
    minHeight,
    className,
  );

  return (
    <div
      ref={shellRef}
      className={shellClass}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (next && shellRef.current?.contains(next)) return;
        setReadingMode(true);
        setSourceMode(false);
      }}
    >
      <div className="flex items-center justify-end gap-1 px-1 pb-1 pt-0.5">
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors",
            !readingMode && sourceMode
              ? "bg-secondary text-foreground"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
          onClick={() => {
            if (readingMode) {
              enterEdit({ source: true });
              return;
            }
            setSourceMode((v) => !v);
          }}
          title="Toggle raw markdown syntax"
        >
          <Code2 className="h-3 w-3" />
          Source
        </button>
      </div>

      {readingMode ? (
        <div
          role="button"
          tabIndex={0}
          className={cn(
            markdownBodyClassName,
            "cursor-text rounded-md",
            bordered ? "px-2.5 py-2 sm:px-3 sm:py-2.5" : "px-0.5",
            "hover:bg-secondary/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40",
          )}
          onClick={() => enterEdit()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              enterEdit();
            }
          }}
        >
          {value.trim() ? (
            <Markdown content={value} />
          ) : (
            <p className="text-sm text-muted-foreground">{placeholder}</p>
          )}
        </div>
      ) : (
        <div
          ref={hostRef}
          className={cn("w-full min-w-0", minHeight, bordered && "px-1 pb-1")}
        />
      )}
    </div>
  );
}
