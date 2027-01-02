/**
 * The file viewer's light editor, CodeMirror 6 in its own lazy chunk: it
 * downloads only when a file is first edited, never at startup. Keys follow
 * VS Code where CodeMirror allows: Ctrl/Cmd+F find, Ctrl/Cmd+H or
 * Ctrl/Cmd+Alt+F replace, Ctrl+G go to line, Ctrl/Cmd+D add the next
 * match, Ctrl/Cmd+Shift+L select every match, Ctrl/Cmd+Alt+Up/Down add a
 * cursor, Ctrl/Cmd+click add a cursor, Alt+drag a column, Ctrl/Cmd+Z and
 * Ctrl/Cmd+Shift+Z (or Ctrl+Y) undo and redo, Ctrl/Cmd+S save.
 *
 * The editor owns the text while it is open and reports each change; the
 * viewer keeps the draft in page memory so it survives a tab switch.
 */
import { basicSetup } from "codemirror";
import { indentWithTab, redo } from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import {
  gotoLine,
  openSearchPanel,
  search,
  selectSelectionMatches,
} from "@codemirror/search";
import { EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { useEffect, useRef } from "react";

const highlightStyle = HighlightStyle.define([
  { tag: t.comment, color: "var(--syntax-comment)", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword], color: "var(--syntax-keyword)" },
  { tag: [t.string, t.special(t.string)], color: "var(--syntax-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--syntax-number)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--syntax-property)" },
  { tag: [t.variableName], color: "var(--syntax-variable)" },
  { tag: [t.operator, t.compareOperator], color: "var(--syntax-operator)" },
  {
    tag: [t.punctuation, t.separator, t.bracket],
    color: "var(--syntax-punctuation)",
  },
]);

const theme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--input-bg)",
    color: "var(--text-code)",
  },
  ".cm-scroller": {
    fontFamily: "var(--mono-font)",
    fontSize: "12px",
    lineHeight: "1.45",
  },
  ".cm-content": { padding: "10px 0", caretColor: "var(--text)" },
  ".cm-line": { padding: "0 12px" },
  ".cm-gutters": {
    backgroundColor: "var(--input-bg)",
    color: "var(--muted)",
    borderRight: "1px solid var(--border-soft)",
  },
  ".cm-activeLineGutter, .cm-activeLine": {
    backgroundColor: "color-mix(in srgb, var(--accent) 10%, transparent)",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor:
      "color-mix(in srgb, var(--accent) 32%, transparent) !important",
  },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--text)" },
  ".cm-panels": {
    backgroundColor: "var(--panel)",
    color: "var(--text)",
    borderColor: "var(--border-soft)",
  },
  ".cm-panel input, .cm-panel button": {
    font: "inherit",
    color: "var(--text)",
    backgroundColor: "var(--input-bg)",
    border: "1px solid var(--border)",
    borderRadius: "6px",
    backgroundImage: "none",
  },
  ".cm-searchMatch": {
    backgroundColor: "color-mix(in srgb, var(--yellow) 36%, transparent)",
  },
  ".cm-searchMatch-selected": {
    backgroundColor: "color-mix(in srgb, var(--yellow) 58%, transparent)",
  },
});

/** The line separator the file uses, so a save keeps its line endings. */
function lineSeparatorOf(text: string) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

export type FileViewerEditorProps = {
  /** The text the editor opens with; a new `revision` replaces it. */
  text: string;
  revision: string;
  path: string;
  /** The line to show first, from the link that opened the file. */
  line?: number;
  onChange(text: string): void;
  onSave(): void;
};

export default function FileViewerEditor({
  text,
  revision,
  path,
  line,
  onChange,
  onSave,
}: FileViewerEditorProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const latest = useRef({ onChange, onSave });
  latest.current = { onChange, onSave };
  const textRef = useRef(text);
  textRef.current = text;
  const lineRef = useRef(line);
  lineRef.current = line;

  useEffect(() => {
    const parent = parentRef.current;
    if (!parent) return;
    const initial = textRef.current;
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: initial,
        extensions: [
          EditorState.lineSeparator.of(lineSeparatorOf(initial)),
          Prec.highest(
            keymap.of([
              {
                key: "Mod-s",
                preventDefault: true,
                run: () => {
                  latest.current.onSave();
                  return true;
                },
              },
              { key: "Ctrl-g", run: gotoLine, preventDefault: true },
              {
                key: "Mod-h",
                run: openSearchPanel,
                preventDefault: true,
              },
              {
                key: "Mod-Alt-f",
                run: openSearchPanel,
                preventDefault: true,
              },
              { key: "Mod-Shift-l", run: selectSelectionMatches },
              { key: "Ctrl-y", run: redo, preventDefault: true },
            ]),
          ),
          basicSetup,
          keymap.of([indentWithTab]),
          search({ top: true }),
          /\.(json|jsonc|json5)$/i.test(path) ? json() : [],
          syntaxHighlighting(highlightStyle),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            "aria-label": `Edit ${path.split(/[\\/]/).pop() || path}`,
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged)
              latest.current.onChange(update.state.doc.toString());
          }),
          theme,
        ],
      }),
    });
    const target = lineRef.current;
    if (target && target > 0 && target <= view.state.doc.lines) {
      const at = view.state.doc.line(target).from;
      view.dispatch({
        selection: { anchor: at },
        effects: EditorView.scrollIntoView(at, { y: "center" }),
      });
    }
    view.focus();
    // A key the editor handled is its own: World's window shortcuts must
    // not act on it too.
    const keep = (event: KeyboardEvent) => {
      if (event.defaultPrevented) event.stopPropagation();
    };
    parent.addEventListener("keydown", keep);
    return () => {
      parent.removeEventListener("keydown", keep);
      view.destroy();
    };
    // The editor is rebuilt for another file or a reloaded text only.
  }, [path, revision]);

  return (
    <div
      ref={parentRef}
      className="file-viewer-editor"
      data-file-viewer-editor={path}
    />
  );
}
