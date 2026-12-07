/**
 * A small, bounded summary of how one text file changes (openspec
 * share-world, task 2.4a), for the preview a person sees before a push or
 * pull: lines added and removed, and the first changed lines themselves.
 * Binary content, or text that isn't UTF-8, has no summary.
 */
import { isBinary } from "./repository-source";

/** Most changed lines a summary shows. */
const MAX_SHOWN_LINES = 40;
/** Longest line a summary shows; longer ones are cut. */
const MAX_LINE_CHARS = 200;
/** Above this many line pairs the middle is summarized without matching lines. */
const MAX_MATCH_CELLS = 1_000_000;

export type TextChange = {
  added: number;
  removed: number;
  /** The first changed lines, each starting with "+ " or "- ". */
  lines: string[];
  /** Whether more changed lines exist than `lines` shows. */
  truncated: boolean;
};

/** The text's lines, or null when it is binary or not UTF-8. */
function linesOf(bytes: Uint8Array): string[] | null {
  if (isBinary(bytes)) return null;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  if (text === "") return [];
  const lines = text.split("\n");
  if (text.endsWith("\n")) lines.pop();
  return lines;
}

type Edit = { sign: "+" | "-"; line: string };

/**
 * The edits turning `before` into `after`: the longest common subsequence
 * when the changed middle is small enough, otherwise the whole middle as
 * removed then added (still correct, only less tight).
 */
function editsBetween(before: string[], after: string[]): Edit[] {
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  )
    start++;
  let endB = before.length;
  let endA = after.length;
  while (endB > start && endA > start && before[endB - 1] === after[endA - 1]) {
    endB--;
    endA--;
  }
  const b = before.slice(start, endB);
  const a = after.slice(start, endA);
  if (b.length * a.length > MAX_MATCH_CELLS)
    return [
      ...b.map((line): Edit => ({ sign: "-", line })),
      ...a.map((line): Edit => ({ sign: "+", line })),
    ];
  // lengths[i][j]: the common subsequence length of b[i..] and a[j..].
  const width = a.length + 1;
  const lengths = new Uint32Array((b.length + 1) * width);
  for (let i = b.length - 1; i >= 0; i--)
    for (let j = a.length - 1; j >= 0; j--)
      lengths[i * width + j] =
        b[i] === a[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(
              lengths[(i + 1) * width + j] ?? 0,
              lengths[i * width + j + 1] ?? 0,
            );
  const edits: Edit[] = [];
  let i = 0;
  let j = 0;
  while (i < b.length || j < a.length) {
    if (i < b.length && j < a.length && b[i] === a[j]) {
      i++;
      j++;
    } else if (
      i < b.length &&
      (j === a.length ||
        (lengths[(i + 1) * width + j] ?? 0) >=
          (lengths[i * width + j + 1] ?? 0))
    )
      edits.push({ sign: "-", line: b[i++] ?? "" });
    else edits.push({ sign: "+", line: a[j++] ?? "" });
  }
  return edits;
}

/** The change from `before` to `after`, or null when either isn't text. */
export function textChange(
  before: Uint8Array,
  after: Uint8Array,
): TextChange | null {
  const old = linesOf(before);
  const next = linesOf(after);
  if (!old || !next) return null;
  const edits = editsBetween(old, next);
  const cut = (line: string) =>
    line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line;
  return {
    added: edits.filter((edit) => edit.sign === "+").length,
    removed: edits.filter((edit) => edit.sign === "-").length,
    lines: edits
      .slice(0, MAX_SHOWN_LINES)
      .map((edit) => `${edit.sign} ${cut(edit.line)}`),
    truncated: edits.length > MAX_SHOWN_LINES,
  };
}
