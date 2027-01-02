/**
 * The editor's text as the file holds it (#2035). CodeMirror splits lines
 * on any break and `doc.toString()` always joins them with "\n"; the file's
 * own separator is configured on the state, and `sliceDoc()` joins with it,
 * so a CRLF file stays CRLF through edit and save.
 */
import type { EditorState } from "@codemirror/state";

/** The line separator the file uses, so a save keeps its line endings. */
export function lineSeparatorOf(text: string): "\r\n" | "\n" {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

/** The editor's whole text, joined with the file's line separator. */
export function editorText(state: EditorState): string {
  return state.sliceDoc();
}
