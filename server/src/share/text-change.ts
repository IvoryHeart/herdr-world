/**
 * A small, bounded summary of how one text file changes (openspec
 * share-world, task 2.4a), for the preview a person sees before a push or
 * pull: lines added and removed, and the first changed lines themselves.
 * Binary content, or text that isn't UTF-8, has no summary.
 *
 * The work is bounded before anything is split (review R3-6): a file whose
 * other side is empty is counted in one pass that keeps only the lines
 * shown; two non-empty sides are split and compared only when each has at
 * most `MAX_COMPARED_LINES` lines, and otherwise the summary says so
 * (`too_large`) with no counts, rather than a guess. Changed lines are
 * counted as they are found; only the first `MAX_SHOWN_LINES` are kept.
 */
import { isBinary } from "./repository-source";

/** Most changed lines a summary shows. */
const MAX_SHOWN_LINES = 40;
/** Longest line a summary shows; longer ones are cut. */
const MAX_LINE_CHARS = 200;
/** Above this many line pairs the middle is summarized without matching lines. */
const MAX_MATCH_CELLS = 1_000_000;
/** @internal Most lines on each side that two non-empty texts are split and compared at. */
export const MAX_COMPARED_LINES = 20_000;

export type TextChange = {
  added: number;
  removed: number;
  /** The first changed lines, each starting with "+ " or "- ". */
  lines: string[];
  /** Whether more changed lines exist than `lines` shows. */
  truncated: boolean;
  /** Set when both sides have too many lines to compare here; then nothing is counted or shown. */
  too_large?: true;
};

/** The text, or null when it is binary or not UTF-8. */
function textOf(bytes: Uint8Array): string | null {
  if (isBinary(bytes)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** How many lines a text has (a last line without a newline counts). */
function lineCount(text: string): number {
  if (text === "") return 0;
  let count = 0;
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1))
    count += 1;
  return text.endsWith("\n") ? count : count + 1;
}

/** The text's lines; only for texts of at most `MAX_COMPARED_LINES` lines. */
function linesOf(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (text.endsWith("\n")) lines.pop();
  return lines;
}

/** The first `max` lines of a text, without splitting the rest. */
function firstLines(text: string, max: number): string[] {
  const lines: string[] = [];
  let start = 0;
  while (lines.length < max && start < text.length) {
    const end = text.indexOf("\n", start);
    lines.push(text.slice(start, end < 0 ? text.length : end));
    start = end < 0 ? text.length : end + 1;
  }
  return lines;
}

const cut = (line: string) =>
  line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line;

/** Counts changed lines as they come and keeps the first few. */
function summary() {
  const change = { added: 0, removed: 0, lines: [] as string[] };
  return {
    push(sign: "+" | "-", line: string) {
      if (sign === "+") change.added += 1;
      else change.removed += 1;
      if (change.lines.length < MAX_SHOWN_LINES)
        change.lines.push(`${sign} ${cut(line)}`);
    },
    done(): TextChange {
      return {
        ...change,
        truncated: change.added + change.removed > change.lines.length,
      };
    },
  };
}

type Sink = ReturnType<typeof summary>;

/**
 * The edits turning `before` into `after`, into `sink`: the longest common
 * subsequence when the changed middle is small enough, otherwise the whole
 * middle as removed then added (still correct, only less tight).
 */
function editsBetween(before: string[], after: string[], sink: Sink): void {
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
  if (b.length * a.length > MAX_MATCH_CELLS) {
    for (const line of b) sink.push("-", line);
    for (const line of a) sink.push("+", line);
    return;
  }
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
      sink.push("-", b[i++] ?? "");
    else sink.push("+", a[j++] ?? "");
  }
}

/** The change from `before` to `after`, or null when either isn't text. */
export function textChange(
  before: Uint8Array,
  after: Uint8Array,
): TextChange | null {
  const old = textOf(before);
  const next = textOf(after);
  if (old === null || next === null) return null;
  // One side empty: every line of the other is the change, counted in one
  // pass, with only the lines shown taken out.
  if (old === "" || next === "") {
    const [text, sign] =
      old === "" ? ([next, "+"] as const) : ([old, "-"] as const);
    const count = lineCount(text);
    const lines = firstLines(text, MAX_SHOWN_LINES).map(
      (line) => `${sign} ${cut(line)}`,
    );
    return {
      added: sign === "+" ? count : 0,
      removed: sign === "-" ? count : 0,
      lines,
      truncated: count > lines.length,
    };
  }
  if (
    lineCount(old) > MAX_COMPARED_LINES ||
    lineCount(next) > MAX_COMPARED_LINES
  )
    return {
      added: 0,
      removed: 0,
      lines: [],
      truncated: false,
      too_large: true,
    };
  const sink = summary();
  editsBetween(linesOf(old), linesOf(next), sink);
  return sink.done();
}
