/**
 * Where the desks' work bubbles stand across the stage, as the prototype's
 * do: each leans away from its room's middle (86% of its width on that
 * side), back in where it would cross the stage's edge, and clear of its
 * neighbours on the same row, so no bubble covers another's words.
 */

export type IslesBubble = {
  key: string;
  /** Its desk's screen point (CSS pixels), where its tail points. */
  x: number;
  y: number;
  /** Its width (CSS pixels). */
  w: number;
  lean: "left" | "right";
};

/** The prototype's lean: 86% of a bubble's width on its side. */
const LEAN = 0.86;
/** Room kept from the stage's edges and between two bubbles (px). */
const MARGIN = 4;
const GAP = 6;
/** Bubbles this close in height stand on one row (px). */
const ROW = 44;

/**
 * Each bubble's left edge (CSS pixels) and the side it ends up on, for a
 * stage `width` wide.
 */
export function islesLayBubbles(
  bubbles: readonly IslesBubble[],
  width: number,
): Map<string, { left: number; side: "left" | "right" }> {
  const lefts = new Map<string, number>();
  for (const bubble of bubbles) {
    const leaning =
      bubble.lean === "right"
        ? bubble.x - (1 - LEAN) * bubble.w
        : bubble.x - LEAN * bubble.w;
    lefts.set(bubble.key, clampTo(leaning, bubble.w, width));
  }
  // Row by row, from the right: a bubble that runs into the next steps left
  // of it; then from the left, one pushed off the edge steps back right.
  const sorted = [...bubbles].sort((a, b) => a.y - b.y);
  const rows: IslesBubble[][] = [];
  for (const bubble of sorted) {
    const row = rows.at(-1);
    if (row && bubble.y - row[0]!.y < ROW) row.push(bubble);
    else rows.push([bubble]);
  }
  for (const row of rows) {
    row.sort((a, b) => lefts.get(a.key)! - lefts.get(b.key)!);
    for (let i = row.length - 2; i >= 0; i -= 1) {
      const here = row[i]!;
      const next = row[i + 1]!;
      const limit = lefts.get(next.key)! - GAP - here.w;
      if (lefts.get(here.key)! > limit) lefts.set(here.key, limit);
    }
    for (let i = 0; i < row.length; i += 1) {
      const here = row[i]!;
      const floor =
        i === 0 ? MARGIN : lefts.get(row[i - 1]!.key)! + row[i - 1]!.w + GAP;
      if (lefts.get(here.key)! < floor) lefts.set(here.key, floor);
    }
  }
  const laid = new Map<string, { left: number; side: "left" | "right" }>();
  for (const bubble of bubbles) {
    const left = lefts.get(bubble.key)!;
    laid.set(bubble.key, {
      left,
      side: left + bubble.w / 2 < bubble.x ? "left" : "right",
    });
  }
  return laid;
}

function clampTo(left: number, w: number, width: number) {
  return Math.min(Math.max(left, MARGIN), Math.max(MARGIN, width - MARGIN - w));
}
