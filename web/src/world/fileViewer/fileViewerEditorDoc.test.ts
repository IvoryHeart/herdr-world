import { describe, expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { editorText, lineSeparatorOf } from "./fileViewerEditorDoc";

const stateFor = (text: string) =>
  EditorState.create({
    doc: text,
    extensions: [EditorState.lineSeparator.of(lineSeparatorOf(text))],
  });

describe("file viewer editor text", () => {
  test("a CRLF file stays CRLF after an edit", () => {
    const state = stateFor("first\r\nsecond\r\n");
    const next = state.update({
      changes: { from: state.doc.length, insert: "third" },
    }).state;
    const typed = next.update({
      changes: { from: next.doc.line(2).to, insert: "\r\nmiddle" },
    }).state;
    expect(editorText(typed)).toBe("first\r\nsecond\r\nmiddle\r\nthird");
    // The plain join CodeMirror offers would have turned every break to LF.
    expect(typed.doc.toString()).toBe("first\nsecond\nmiddle\nthird");
  });

  test("an LF file stays LF", () => {
    const state = stateFor("one\ntwo");
    const next = state.update({
      changes: { from: state.doc.length, insert: "\nthree" },
    }).state;
    expect(editorText(next)).toBe("one\ntwo\nthree");
  });

  test("the separator follows the file", () => {
    expect(lineSeparatorOf("a\r\nb")).toBe("\r\n");
    expect(lineSeparatorOf("a\nb")).toBe("\n");
    expect(lineSeparatorOf("")).toBe("\n");
  });
});
