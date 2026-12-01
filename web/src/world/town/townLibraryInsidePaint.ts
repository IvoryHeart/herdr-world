/**
 * The Library's inside (town-library-inside D3, D5, D6), painted at the
 * in-place density (four art pixels per Town pixel) in the house's palette:
 * a cream reading room with bookcases on the back wall, a cork board of what
 * agents made, long reading tables with agents in the read pose, and the
 * floors of All shelves above. Real files are bright spines in the same
 * colours as the house's windows; filler books are muted. The art paints no
 * names or counts, which are the DOM's (TownLibraryInPlace.tsx).
 */

import { TOWN_LIBRARY_SPINES } from "./townLibraryPaint";
import { townCloseupFrame } from "./townCloseup";
import { TOWN_IN_PLACE_DENSITY as D, type TownBox } from "./townInPlace";
import { libraryBookSlots } from "./townLibraryInside";
import type { TownLook } from "./townSprites";
import { townShade } from "./townSprites";

const WALL = "#efe0c0";
const WALL_SHADE = "#dcc8a0";
const WAINSCOT = "#8a5a34";
const WAINSCOT_DARK = "#6a4426";
const FLOOR = "#b98552";
const FLOOR_DARK = "#9a6a3e";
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
const ROOF = "#4f9a86";
const ROOF_DARK = "#2f6b5c";
/** Each floor's wall, from the bottom, as the screens tint them. */
const FLOOR_WALLS = ["#f2e4c8", "#dcefe8", "#e6e0f2", "#f2e0e6", "#e0ecf6"];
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

/** A bookcase with `books` real spines first and muted filler after. */
function paintCase(rect: Rect, box: TownBox, books: number, seed: number) {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  rect(box.x0, box.y0, w, h, CASE);
  rect(box.x0 + 1, box.y0 + 2, w - 2, h - 3, CASE_BACK);
  rect(box.x0, box.y0, w, 1, CASE_DARK);
  const slots = libraryBookSlots(box);
  const rows = new Set(slots.map((slot) => slot.y1));
  for (const y of rows) rect(box.x0 + 1, y, w - 2, 1, CASE_DARK);
  slots.forEach((slot, index) => {
    const real = index < books;
    // Filler leaves a gap now and then, so the case reads as a library.
    if (!real && (index * 7 + seed) % 5 === 0) return;
    const pick = (index * 5 + seed) % TOWN_LIBRARY_SPINES.length;
    const tall = slot.y1 - slot.y0 - ((index * 3 + seed) % 3) * 0.5;
    rect(
      slot.x0,
      slot.y1 - tall,
      slot.x1 - slot.x0,
      tall,
      real ? TOWN_LIBRARY_SPINES[pick]! : MUTED[pick]!,
    );
    if (real)
      rect(slot.x0, slot.y1 - tall + 0.75, slot.x1 - slot.x0, 0.25, GLOW);
  });
}

/** What the reading room shows, beyond the boxes. */
export type LibraryRoomArt = {
  wall: TownBox;
  board: TownBox;
  /** Each back-wall case and its count of real books. */
  cases: readonly { box: TownBox; books: number }[];
  tables: readonly TownBox[];
  /** Each seated agent's box and look. */
  seats: readonly { box: TownBox; look: TownLook }[];
  more: TownBox | null;
  /** Made things pinned on the board (at most six drawn). */
  made: number;
};

/** The reading room, behind the faded front wall. */
export function paintLibraryRoom(
  context: CanvasRenderingContext2D,
  art: LibraryRoomArt,
) {
  const rect = rects(context);
  const { wall } = art;
  const w = wall.x1 - wall.x0;
  const h = wall.y1 - wall.y0;
  rect(wall.x0, wall.y0, w, h, WALL);
  rect(wall.x0, wall.y0, w, 2, WALL_SHADE);
  // Wainscot below the shelves, then the floor the tables stand on.
  const dado = wall.y0 + 31;
  rect(wall.x0, dado, w, h - (dado - wall.y0), WAINSCOT);
  for (let x = wall.x0 + 6; x < wall.x1; x += 12)
    rect(x, dado + 1, 0.5, 8, WAINSCOT_DARK);
  const floor = wall.y1 - 9;
  rect(wall.x0, floor, w, 9, FLOOR);
  for (let y = floor + 2; y < wall.y1; y += 2.5)
    rect(wall.x0, y, w, 0.25, FLOOR_DARK);
  // The Made by agents board: cork with papers pinned on it.
  const { board } = art;
  const bw = board.x1 - board.x0;
  const bh = board.y1 - board.y0;
  rect(board.x0 - 1, board.y0 - 1, bw + 2, bh + 2, CORK_DARK);
  rect(board.x0, board.y0, bw, bh, CORK);
  const pinned = Math.min(6, art.made);
  for (let index = 0; index < pinned; index += 1) {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const x = board.x0 + 2 + col * 12;
    const y = board.y0 + 2 + row * 10;
    rect(x, y, 10, 8, PAPER);
    for (let line = 0; line < 3; line += 1)
      rect(x + 1.5, y + 2 + line * 2, 7 - (line % 2) * 2, 0.5, INK);
    rect(x + 4.5, y - 0.5, 1, 1, TOWN_LIBRARY_SPINES[index % 6]!);
  }
  art.cases.forEach((one, index) =>
    paintCase(rect, one.box, one.books, index * 3),
  );
  // Tables with green reading lamps, then the agents reading at them.
  for (const table of art.tables) {
    rect(table.x0 + 2, table.y1, 1, floor - table.y1 + 1, TABLE_DARK);
    rect(table.x1 - 3, table.y1, 1, floor - table.y1 + 1, TABLE_DARK);
  }
  context.imageSmoothingEnabled = false;
  for (const seat of art.seats)
    context.drawImage(
      townCloseupFrame(seat.look, "down", 0, "read", false),
      seat.box.x0,
      seat.box.y0,
      seat.box.x1 - seat.box.x0,
      seat.box.y1 - seat.box.y0,
    );
  for (const table of art.tables) {
    const tw = table.x1 - table.x0;
    rect(table.x0, table.y0, tw, table.y1 - table.y0, TABLE);
    rect(table.x0, table.y1 - 1, tw, 1, TABLE_DARK);
    for (let x = table.x0 + 8; x < table.x1 - 4; x += 30) {
      rect(x, table.y0 - 4, 0.5, 4, TABLE_DARK);
      rect(x - 1.5, table.y0 - 5, 3.5, 1.5, LAMP);
    }
  }
  if (art.more) {
    // Empty chairs stacked by the wall: more readers than seats.
    const { x0, y1 } = art.more;
    for (let n = 0; n < 3; n += 1)
      rect(x0 + 3, y1 - 9 - n * 2, 8, 1.5, n % 2 ? TABLE : TABLE_DARK);
    rect(x0 + 3, y1 - 9, 1, 9, TABLE_DARK);
    rect(x0 + 10, y1 - 9, 1, 9, TABLE_DARK);
  }
}

/** What All shelves shows: each floor's box and its bookcases. */
export type LibraryFloorsArt = {
  upper: TownBox;
  floors: readonly {
    box: TownBox;
    cases: readonly { box: TownBox; books: number }[];
  }[];
};

/** The floors grown above the house, with a roof on top. */
export function paintLibraryFloors(
  context: CanvasRenderingContext2D,
  art: LibraryFloorsArt,
) {
  const rect = rects(context);
  const { upper } = art;
  const w = upper.x1 - upper.x0;
  // Sandstone sides, as the house's walls.
  rect(upper.x0, upper.y0, w, upper.y1 - upper.y0, "#e6cf9f");
  for (let y = upper.y0 + 6; y < upper.y1; y += 6)
    rect(upper.x0, y, w, 0.5, "#c9ad78");
  // The roof the house wears, now on top of its floors.
  rect(upper.x0 + 2, upper.y0 + 4, w - 4, 10, ROOF);
  rect(upper.x0 + 2, upper.y0 + 13, w - 4, 2, ROOF_DARK);
  rect(upper.x0 + 6, upper.y0 + 2, w - 12, 2, ROOF_DARK);
  art.floors.forEach((floor, index) => {
    const { box } = floor;
    const fw = box.x1 - box.x0;
    const fh = box.y1 - box.y0;
    rect(box.x0, box.y0, fw, fh, FLOOR_WALLS[index % FLOOR_WALLS.length]!);
    rect(box.x0, box.y0 + 28, fw, 8, WAINSCOT);
    rect(box.x0, box.y0 + 36, fw, 3, FLOOR);
    rect(box.x0, box.y0 + 39, fw, 1, FLOOR_DARK);
    rect(box.x0, box.y1 - 2, fw, 2, "#c9ad78");
    floor.cases.forEach((one, at) =>
      paintCase(rect, one.box, one.books, index * 5 + at),
    );
  });
}
