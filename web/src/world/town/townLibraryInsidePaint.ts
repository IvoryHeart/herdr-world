/**
 * The Library's inside (town-library-inside), painted at the in-place
 * density (four art pixels per Town pixel) in the house's palette: a beam
 * for the plaques over full bookcases, the Made by agents board, a panelled
 * wainscot behind the reading table and a parquet floor of short planks in
 * brick-bond rows, as the spec stage drew it. Real files are bright spines
 * in the colours of the house's windows; in the reading room the rest of a
 * case is muted filler, and a skipped file is a grey book lying flat. A
 * project floor holds only real files, and a source with no file yet is a
 * dashed outline. The art paints no names or counts, which are the DOM's
 * (TownLibraryInPlace.tsx).
 */

import { TOWN_LIBRARY_SPINES } from "./townLibraryPaint";
import { townCloseupFrame } from "./townCloseup";
import { TOWN_IN_PLACE_DENSITY as D, type TownBox } from "./townInPlace";
import {
  libraryBookBoxes,
  libraryBookSlots,
  type LibraryLayout,
} from "./townLibraryInside";
import type { TownLook } from "./townSprites";
import { townShade } from "./townSprites";

const WALL = "#efe0c0";
const FLOOR_WALL = "#e4ecea";
const WALL_SHADE = "#dcc8a0";
const BEAM = "#4a2c18";
const BEAM_DARK = "#2e1a0c";
const WAINSCOT = "#8a5a34";
const WAINSCOT_DARK = "#6a4426";
const SKIRTING = "#5f3816";
/** The spec stage's parquet: three plank tones and the seams between. */
const PLANKS = ["#a9744a", "#9e6c40", "#b0784c"];
const SEAM = "#87562a";
const CASE = "#5b3a24";
const CASE_DARK = "#3c2616";
const CASE_BACK = "#2a1a10";
const CORK = "#b08850";
const CORK_DARK = "#7c5a30";
const PAPER = "#f6f0e0";
const INK = "#6a6a7a";
const TABLE = "#a9733f";
const TABLE_DARK = "#6e4a2e";
const LAMP = "#3f7a4a";
const GLOW = "#ffe0a0";
const SKIPPED = "#b4b0a8";
const SKIPPED_DARK = "#86827a";
const DASH = "#9a8a70";
const MUTED = TOWN_LIBRARY_SPINES.map((colour) => townShade(colour, -0.55));

type Rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
) => void;

/** Fill in world pixels, snapped to whole art pixels. */
function rects(context: CanvasRenderingContext2D): Rect {
  return (x, y, w, h, colour) => {
    context.fillStyle = colour;
    const x0 = Math.round(x * D) / D;
    const y0 = Math.round(y * D) / D;
    const x1 = Math.round((x + w) * D) / D;
    const y1 = Math.round((y + h) * D) / D;
    if (x1 > x0 && y1 > y0) context.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
}

/** One bookcase as painted: its books in order, or a source with no file. */
export type LibraryCaseArt = {
  books: readonly { skipped: boolean }[];
  missing: boolean;
};

/**
 * A bookcase: its real books first (a skipped one lies flat, two slots
 * wide), then, with `filler`, muted books to fill it.
 */
function paintCase(
  rect: Rect,
  box: TownBox,
  art: LibraryCaseArt,
  filler: boolean,
  seed: number,
) {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  if (art.missing) {
    rect(box.x0, box.y0, w, h, "#f4f6f4");
    for (let x = box.x0; x < box.x1 - 0.5; x += 1.5) {
      rect(x, box.y0, 0.75, 0.25, DASH);
      rect(x, box.y1 - 0.25, 0.75, 0.25, DASH);
    }
    for (let y = box.y0; y < box.y1 - 0.5; y += 1.5) {
      rect(box.x0, y, 0.25, 0.75, DASH);
      rect(box.x1 - 0.25, y, 0.25, 0.75, DASH);
    }
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    rect(cx - 1.5, cy - 0.25, 3, 0.5, DASH);
    rect(cx - 0.25, cy - 1.5, 0.5, 3, DASH);
    return;
  }
  rect(box.x0, box.y0, w, h, CASE);
  rect(box.x0 + 1, box.y0 + 1, w - 2, h - 2, CASE_BACK);
  const slots = libraryBookSlots(box);
  const rows = new Set(slots.map((slot) => slot.y1));
  for (const y of rows) rect(box.x0 + 1, y, w - 2, 1, CASE_DARK);
  const { boxes, used } = libraryBookBoxes(box, art.books);
  boxes.forEach((book, index) => {
    const bw = book.x1 - book.x0;
    if (art.books[index]!.skipped) {
      rect(book.x0, book.y0, bw, book.y1 - book.y0, SKIPPED);
      rect(book.x0, book.y0, bw, 0.25, SKIPPED_DARK);
      return;
    }
    const pick = (index * 5 + seed) % TOWN_LIBRARY_SPINES.length;
    const tall = book.y1 - book.y0 - ((index * 3 + seed) % 3) * 0.5;
    rect(book.x0, book.y1 - tall, bw, tall, TOWN_LIBRARY_SPINES[pick]!);
    rect(book.x0, book.y1 - tall + 0.75, bw, 0.25, GLOW);
  });
  if (!filler) return;
  for (let index = used; index < slots.length; index += 1) {
    // Filler leaves a gap now and then, so the case reads as a library.
    if ((index * 7 + seed) % 5 === 0) continue;
    const slot = slots[index]!;
    const pick = (index * 5 + seed) % TOWN_LIBRARY_SPINES.length;
    const tall = slot.y1 - slot.y0 - ((index * 3 + seed) % 3) * 0.5;
    rect(slot.x0, slot.y1 - tall, slot.x1 - slot.x0, tall, MUTED[pick]!);
  }
}

/** The spec stage's floor: short planks in brick-bond rows, then skirting. */
function paintParquet(rect: Rect, box: TownBox) {
  const w = box.x1 - box.x0;
  rect(box.x0, box.y0, w, box.y1 - box.y0, PLANKS[0]!);
  const row = 1.25;
  const plank = 3;
  for (let y = box.y0, r = 0; y < box.y1; y += row, r += 1) {
    const offset = (r % 2) * (plank / 2);
    for (let x = box.x0 - offset, p = 0; x < box.x1; x += plank, p += 1) {
      const x0 = Math.max(box.x0, x);
      const tone = PLANKS[(p + r * 2) % PLANKS.length]!;
      rect(x0, y, Math.min(box.x1, x + plank) - x0, row, tone);
      if (x > box.x0) rect(x, y, 0.25, row, SEAM);
    }
    rect(box.x0, y + row - 0.25, w, 0.25, SEAM);
  }
  rect(box.x0, box.y0, w, 0.5, SKIRTING);
}

/** What one level of the inside shows, beyond its layout's boxes. */
export type LibraryInsideArt = {
  /** The reading room (1) or a project floor (2). */
  level: 1 | 2;
  wall: TownBox;
  layout: LibraryLayout;
  /** Each case in the layout's order. */
  cases: readonly LibraryCaseArt[];
  /** Each table's seated agents' looks, in the layout's seat order. */
  seats: readonly (readonly TownLook[])[];
  /** Made things pinned on the board (at most six drawn). */
  made: number;
};

/** One level of the inside, behind the faded front wall. */
export function paintLibraryInside(
  context: CanvasRenderingContext2D,
  art: LibraryInsideArt,
) {
  const rect = rects(context);
  const { wall, layout } = art;
  const w = wall.x1 - wall.x0;
  rect(
    wall.x0,
    wall.y0,
    w,
    wall.y1 - wall.y0,
    art.level === 1 ? WALL : FLOOR_WALL,
  );
  rect(wall.x0, layout.beam.y1, w, 1, WALL_SHADE);
  // The plain beam the plaques sit on.
  const { beam, table } = layout;
  rect(beam.x0, beam.y0, w, beam.y1 - beam.y0, BEAM);
  rect(beam.x0, beam.y1 - 0.5, w, 0.5, BEAM_DARK);
  // A panelled wainscot behind the table, then the parquet floor.
  const dado = table.y0 - 3;
  rect(wall.x0, dado, w, table.y1 - dado, WAINSCOT);
  for (let x = wall.x0 + 4; x < wall.x1; x += 8)
    rect(x, dado + 0.5, 0.5, table.y1 - dado - 0.5, WAINSCOT_DARK);
  rect(wall.x0, dado, w, 0.5, WAINSCOT_DARK);
  paintParquet(rect, { ...wall, y0: table.y1 });
  if (layout.board) {
    // The Made by agents board: cork with papers pinned on it.
    const { board } = layout;
    const bw = board.x1 - board.x0;
    const bh = board.y1 - board.y0;
    rect(board.x0 - 1, board.y0 - 1, bw + 2, bh + 2, CORK_DARK);
    rect(board.x0, board.y0, bw, bh, CORK);
    const pinned = Math.min(6, art.made);
    for (let index = 0; index < pinned; index += 1) {
      const col = index % 3;
      const row = Math.floor(index / 3);
      const x = board.x0 + 1.5 + col * 10;
      const y = board.y0 + 1.5 + row * 7;
      rect(x, y, 8.5, 6, PAPER);
      for (let line = 0; line < 3; line += 1)
        rect(x + 1.25, y + 1.5 + line * 1.5, 6 - (line % 2) * 2, 0.5, INK);
      rect(x + 3.75, y - 0.5, 1, 1, TOWN_LIBRARY_SPINES[index % 6]!);
    }
  }
  layout.cases.forEach((box, index) =>
    paintCase(
      rect,
      box,
      art.cases[index] ?? { books: [], missing: false },
      art.level === 1,
      index * 3,
    ),
  );
  // The agents reading behind the table, then the table with its lamps.
  context.imageSmoothingEnabled = false;
  layout.seats.forEach((table, at) =>
    table.forEach((seat, index) => {
      const look = art.seats[at]?.[index];
      if (!look) return;
      context.drawImage(
        townCloseupFrame(look, "down", 0, "read", false),
        seat.agent.x0,
        seat.agent.y0,
        seat.agent.x1 - seat.agent.x0,
        seat.agent.y1 - seat.agent.y0,
      );
    }),
  );
  const tw = table.x1 - table.x0;
  rect(table.x0, table.y0, tw, 1, TABLE);
  rect(table.x0, table.y0 + 1, tw, table.y1 - table.y0 - 1, TABLE_DARK);
  rect(table.x0, table.y0 + 0.75, tw, 0.25, townShade(TABLE, 0.25));
  for (let x = table.x0 + 10; x < table.x1 - 4; x += 36) {
    rect(x, table.y0 - 2, 0.5, 2, TABLE_DARK);
    rect(x - 1, table.y0 - 2.5, 2.5, 1, LAMP);
  }
}
