import {
  PULL_REQUEST_BAYS,
  type PullRequestBay,
} from "../../../../shared/worldSources";
import { townProjectColor } from "./townHarbour";
import {
  TOWN_WAREHOUSE_HOUSE_ROWS,
  TOWN_WAREHOUSE_YARD_ROWS,
  type TownWarehouseLot,
} from "./townHarbourLot";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townInPlaceUpper,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";
import { TOWN_TILE as T } from "./townLayout";
import type { TownWarehouseState } from "./townWarehouseModel";

/**
 * The warehouse inside (town-warehouse-inside): where its levels lie and
 * their close-up art, drawn at TOWN_IN_PLACE_DENSITY art pixels per Town
 * pixel (style guide "Town art at every zoom"), never Town's pixels
 * enlarged. The first level is the loading floor: six bays behind the faded
 * front wall, their crates on the floor and their lists on the yard. The
 * second grows above it: Merged this week by day, and an aisle per
 * repository.
 *
 * Pure: geometry and painting for TownWarehouseInside.tsx and tests.
 */

/** How far the aisles grow the building upward, in Town pixels. */
const RISE = 7 * T;
/** Where the front wall starts below the roof's eave (townHarbourArt.ts). */
const EAVE = 30;
/** The room kept above the building for the filter board. */
const BOARD_ROOM = 2 * T;
/** The room kept right of the building for the docked card (desktop). */
const CARD_ROOM = 6 * T;
/** A phone's stacked bay list below the yard. */
const PHONE_APRON = 11 * T;

const BAY_W = 29;
const BAY_GAP = 2;
/** Crates per bay row, rows per bay and one crate's size. */
const TOWN_WAREHOUSE_BAY_COLUMNS = 2;
const TOWN_WAREHOUSE_BAY_ROWS = 4;
const CRATE = { w: 12, h: 10 } as const;
/** Rows a bay's list shows on the yard; "+N more" pages the rest. */
export const TOWN_WAREHOUSE_LIST_ROWS = 4;
/** Rows each bay's list shows in a phone's stacked list. */
export const TOWN_WAREHOUSE_PHONE_ROWS = 2;
/** Rows an aisle shows; "+N more" pages the rest. */
export const TOWN_WAREHOUSE_AISLE_ROWS = 4;
/** Aisles on the upper floor; more repositories are reached by the filter. */
export const TOWN_WAREHOUSE_AISLES = 6;
/** Days Merged this week shows side by side, newest first. */
export const TOWN_WAREHOUSE_DAYS = 7;
/** Rows the open day shows. */
export const TOWN_WAREHOUSE_DAY_ROWS = 3;

export type TownWarehouseInside = {
  shape: TownInPlaceShape;
  house: TownBox;
  /** The front wall that fades; the loading floor lies behind it. */
  wall: TownBox;
  /** The yard, and on a phone the apron below it: the bays' lists. */
  yard: TownBox;
  upper: TownBox;
  phone: boolean;
};

/** The warehouse's inside over its lot, on a phone or a wider screen. */
export function townWarehouseInside(
  lot: TownWarehouseLot,
  phone: boolean,
): TownWarehouseInside {
  const house = {
    x0: lot.x * T,
    y0: lot.y * T,
    x1: (lot.x + lot.w) * T,
    y1: (lot.y + TOWN_WAREHOUSE_HOUSE_ROWS) * T,
  };
  const yard = {
    x0: house.x0,
    y0: lot.yardY * T,
    x1: house.x1,
    y1: (lot.yardY + TOWN_WAREHOUSE_YARD_ROWS) * T + (phone ? PHONE_APRON : 0),
  };
  const wall = {
    x0: house.x0 + 2,
    y0: house.y0 + EAVE,
    x1: house.x1 - 2,
    y1: house.y1,
  };
  const shape: TownInPlaceShape = {
    box: { ...house, y1: yard.y1 },
    wall,
    keep: null,
    rise: RISE,
    artPixel: 1 / D,
    door: { x: (house.x0 + house.x1) / 2, y: house.y1 },
    room: phone ? { top: T } : { top: BOARD_ROOM, right: CARD_ROOM },
  };
  return { shape, house, wall, yard, upper: townInPlaceUpper(shape)!, phone };
}

/** Bay `index`'s column on the loading floor (and its list on the yard). */
function townWarehouseBay(inside: TownWarehouseInside, index: number) {
  const x0 = inside.wall.x0 + BAY_GAP + index * (BAY_W + BAY_GAP);
  return { x0, x1: x0 + BAY_W };
}

/** The bay's board under its window: its name and count go over it. */
export function townWarehouseBayBoard(
  inside: TownWarehouseInside,
  index: number,
): TownBox {
  const { x0, x1 } = townWarehouseBay(inside, index);
  const y0 = inside.wall.y0 + 12;
  return { x0, y0, x1, y1: y0 + 6 };
}

/** Crate `slot` of a bay, stacked up from the floor, front row first. */
export function townWarehouseCrate(
  inside: TownWarehouseInside,
  bay: number,
  slot: number,
): TownBox {
  const { x0, x1 } = townWarehouseBay(inside, bay);
  const column = slot % TOWN_WAREHOUSE_BAY_COLUMNS;
  const row = Math.floor(slot / TOWN_WAREHOUSE_BAY_COLUMNS);
  const left = x0 + (x1 - x0 - 2 * CRATE.w - 1) / 2 + column * (CRATE.w + 1);
  const y1 = inside.wall.y1 - 4 - row * CRATE.h;
  return { x0: left, y0: y1 - CRATE.h, x1: left + CRATE.w, y1 };
}

/** Crates a bay shows; more show as "+N" on its last. */
export const TOWN_WAREHOUSE_BAY_CRATES =
  TOWN_WAREHOUSE_BAY_COLUMNS * TOWN_WAREHOUSE_BAY_ROWS;

const LIST_HEAD = 6;
const LIST_ROW = 9;
const LIST_MORE = 5;
const PHONE_HEAD = 7;
const PHONE_ROW = 11;
const PHONE_MORE = 6;

export type TownWarehouseListBox = {
  head: TownBox;
  rows: TownBox[];
  more: TownBox;
  /** The list's card on the yard. */
  card: TownBox;
};

/**
 * Where each bay's list lies: on a wide screen under its bay on the yard; on
 * a phone stacked as one list across the yard and its apron. `rows[bay]` is
 * how many rows each bay shows (a phone's empty bays take no rows).
 */
export function townWarehouseLists(
  inside: TownWarehouseInside,
  rows: readonly number[],
  more: readonly boolean[],
): TownWarehouseListBox[] {
  if (!inside.phone)
    return PULL_REQUEST_BAYS.map((_, index) => {
      const { x0, x1 } = townWarehouseBay(inside, index);
      const y0 = inside.yard.y0 + 2;
      const head = { x0, y0, x1, y1: y0 + LIST_HEAD };
      const list = Array.from({ length: rows[index] ?? 0 }, (_, row) => ({
        x0: x0 + 1,
        y0: head.y1 + row * LIST_ROW,
        x1: x1 - 1,
        y1: head.y1 + (row + 1) * LIST_ROW,
      }));
      const end = head.y1 + TOWN_WAREHOUSE_LIST_ROWS * LIST_ROW;
      const tail = { x0: x0 + 1, y0: end, x1: x1 - 1, y1: end + LIST_MORE };
      return {
        head,
        rows: list,
        more: tail,
        card: { x0, y0, x1, y1: tail.y1 + 1 },
      };
    });
  const x0 = inside.yard.x0 + 4;
  const x1 = inside.yard.x1 - 4;
  let y = inside.yard.y0 + 2;
  return PULL_REQUEST_BAYS.map((_, index) => {
    const top = y;
    const head = { x0, y0: y, x1, y1: y + PHONE_HEAD };
    y = head.y1;
    const list = Array.from({ length: rows[index] ?? 0 }, () => {
      const row = { x0: x0 + 2, y0: y, x1: x1 - 2, y1: y + PHONE_ROW };
      y = row.y1;
      return row;
    });
    const tail = { x0: x0 + 2, y0: y, x1: x1 - 2, y1: y + PHONE_MORE };
    if (more[index]) y = tail.y1;
    y += 1;
    return { head, rows: list, more: tail, card: { x0, y0: top, x1, y1: y } };
  });
}

/** "Up to the aisles", at the yard's foot. */
export function townWarehouseUp(inside: TownWarehouseInside): TownBox {
  const mid = (inside.yard.x0 + inside.yard.x1) / 2;
  return {
    x0: mid - 26,
    y0: inside.yard.y1 - 9,
    x1: mid + 26,
    y1: inside.yard.y1 - 2,
  };
}

/** The docked card's hook on the building's right, at `level`. */
export function townWarehouseDock(
  inside: TownWarehouseInside,
  level: 1 | 2,
): TownBox {
  const top = level === 2 ? inside.upper.y0 + 2 : inside.wall.y0;
  return { x0: inside.house.x1 - 4, y0: top, x1: inside.house.x1, y1: top + 8 };
}

/** The filter board above the building at `level` (the room kept for it). */
export function townWarehouseBoard(
  inside: TownWarehouseInside,
  level: 1 | 2,
): TownBox {
  const top = level === 2 ? inside.upper.y0 : inside.house.y0;
  const room = inside.shape.room?.top ?? 0;
  return {
    x0: inside.house.x0,
    y0: top - room,
    x1: inside.house.x1 + (inside.shape.room?.right ?? 0),
    y1: top - 1,
  };
}

/* ---------- the second level ---------- */

const UPPER_TITLE = 6;
const DAY_W = 26;
const DAY_HEAD = 7;
const DAY_ROW = 7;
const AISLE_TOP = 58;

/** The upper floor's two titles: Merged this week, then By repository. */
export function townWarehouseUpperTitles(inside: TownWarehouseInside) {
  const { upper } = inside;
  return {
    merged: {
      x0: upper.x0 + 4,
      y0: upper.y0 + 3,
      x1: upper.x1 - 8,
      y1: upper.y0 + 3 + UPPER_TITLE,
    },
    aisles: {
      x0: upper.x0 + 4,
      y0: upper.y0 + AISLE_TOP - UPPER_TITLE - 1,
      x1: upper.x1 - 4,
      y1: upper.y0 + AISLE_TOP - 1,
    },
  };
}

/** Day `index`'s board (newest first) on Merged this week. */
export function townWarehouseDay(inside: TownWarehouseInside, index: number) {
  const x0 = inside.upper.x0 + 3 + index * (DAY_W + 1);
  const y0 = inside.upper.y0 + 3 + UPPER_TITLE + 2;
  return { x0, y0, x1: x0 + DAY_W, y1: y0 + DAY_HEAD };
}

/** The open day's row `index`, under the day boards and their shelf. */
export function townWarehouseDayRow(
  inside: TownWarehouseInside,
  index: number,
) {
  const y0 = townWarehouseDay(inside, 0).y1 + 10 + index * DAY_ROW;
  return {
    x0: inside.upper.x0 + 4,
    y0,
    x1: inside.upper.x1 - 4,
    y1: y0 + DAY_ROW,
  };
}

/** Aisle `index`'s column: its head, rows and "+N more". */
export function townWarehouseAisle(
  inside: TownWarehouseInside,
  index: number,
): TownWarehouseListBox {
  const x0 = inside.upper.x0 + 2 + index * (BAY_W + BAY_GAP) + 1;
  const x1 = x0 + BAY_W;
  const y0 = inside.upper.y0 + AISLE_TOP;
  const head = { x0, y0, x1, y1: y0 + LIST_HEAD };
  const rows = Array.from({ length: TOWN_WAREHOUSE_AISLE_ROWS }, (_, row) => ({
    x0: x0 + 1,
    y0: head.y1 + row * LIST_ROW,
    x1: x1 - 1,
    y1: head.y1 + (row + 1) * LIST_ROW,
  }));
  const end = head.y1 + TOWN_WAREHOUSE_AISLE_ROWS * LIST_ROW;
  const more = { x0: x0 + 1, y0: end, x1: x1 - 1, y1: end + LIST_MORE };
  return { head, rows, more, card: { x0, y0, x1, y1: more.y1 } };
}

/** "Down to the loading floor", at the upper floor's foot. */
export function townWarehouseDown(inside: TownWarehouseInside): TownBox {
  const { upper } = inside;
  return {
    x0: upper.x1 - 58,
    y0: upper.y1 - 8,
    x1: upper.x1 - 4,
    y1: upper.y1 - 1,
  };
}

/* ---------- close-up art ---------- */

/** Each bay's colour, for its board's stripe and its list's edge. */
export const TOWN_WAREHOUSE_BAY_COLORS: Record<PullRequestBay, string> = {
  ready: "#3fae5c",
  your_review: "#3d7fd0",
  failing: "#d4252b",
  waiting: "#e3aa3a",
  changes: "#e07a28",
  draft: "#9aa0a8",
};

/** A repository's stripe: the Shipyard's colour by its place in the list. */
export const townWarehouseRepoColor = (index: number) =>
  townProjectColor(index);

const OUTLINE = "#2a1c12";
const BRICK = "#8c3f2c";
const BRICK_DARK = "#6e2f20";
const MORTAR = "#b7a48c";
const CRATE_WOOD = "#c8915a";
const CRATE_SLAT = "#a8743f";
const CRATE_LID = "#dcae7a";
const STRAPS: Record<"ready" | "failing" | "waiting", string> = {
  ready: "#3fae5c",
  failing: "#d4252b",
  waiting: "#e3aa3a",
};

type Paint = (
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
) => void;

/** A painter in art pixels from `origin` (one art pixel: 1 / D Town pixel). */
function townWarehouseArt(
  context: CanvasRenderingContext2D,
  origin: { x: number; y: number },
): Paint {
  return (colour, x, y, w, h) => {
    context.fillStyle = colour;
    context.fillRect(origin.x + x / D, origin.y + y / D, w / D, h / D);
  };
}

/** A brick wall over `w` by `h` art pixels. */
function bricks(art: Paint, w: number, h: number) {
  art(MORTAR, 0, 0, w, h);
  for (let y = 0, row = 0; y < h; y += 6, row += 1)
    for (let x = row % 2 ? -8 : 0; x < w; x += 16) {
      const left = Math.max(0, x);
      art(
        (x + row) % 3 ? BRICK : BRICK_DARK,
        left,
        y,
        Math.min(15, x + 15 - left, w - left),
        Math.min(5, h - y),
      );
    }
}

/**
 * One crate in close-up, `w` by `h` art pixels at (x, y): slats, lid,
 * corner posts, its look's strap and stencil, a grey tarpaulin under World's
 * unknown mark, or a draft's loose planks; the repository's stripe down its
 * left side. `dim`: the filter leaves it out.
 */
function paintTownWarehouseCrate(
  art: Paint,
  x: number,
  y: number,
  w: number,
  h: number,
  look: TownWarehouseState,
  stripe: string,
) {
  art("rgba(0,0,0,.25)", x + 2, y + h - 2, w, 3);
  if (look === "draft") {
    art(OUTLINE, x, y + h - 10, w, 10);
    art("#6b4a2a", x + 1, y + h - 9, w - 2, 8);
    art("#8a6038", x + 1, y + h - 9, w - 2, 2);
    for (let p = 0; p < 3; p += 1) {
      art(OUTLINE, x + 2 + p * 2, y + h - 18 - p * 6, w - 6, 6);
      art(
        p % 2 ? CRATE_LID : CRATE_WOOD,
        x + 3 + p * 2,
        y + h - 17 - p * 6,
        w - 8,
        4,
      );
    }
    art(stripe, x + 2, y + h - 9, 3, 8);
    return;
  }
  art(OUTLINE, x, y, w, h);
  art(CRATE_WOOD, x + 2, y + 2, w - 4, h - 4);
  for (let sy = y + 8; sy < y + h - 4; sy += 7)
    art(CRATE_SLAT, x + 2, sy, w - 4, 2);
  art(CRATE_LID, x + 2, y + 2, w - 4, 4);
  art("#7a4e26", x + 2, y + 2, 4, h - 4);
  art("#7a4e26", x + w - 6, y + 2, 4, h - 4);
  art(stripe, x + 2, y + 6, 3, h - 10);
  if (look === "unknown") {
    art("#5f6469", x + 1, y + 1, w - 2, h * 0.7);
    art("#8d9196", x + 2, y + 2, w - 4, h * 0.7 - 2);
    art("#a9adb1", x + 2, y + 2, w - 4, 2);
    art("#3d4146", x + w / 2 - 1, y + 1, 2, h * 0.7);
    art("#f3ecd8", x + w / 2 - 4, y + h * 0.35 - 3, 8, 2);
    art("#f3ecd8", x + w / 2 + 2, y + h * 0.35 - 1, 2, 3);
    art("#f3ecd8", x + w / 2 - 1, y + h * 0.35 + 3, 2, 2);
    return;
  }
  const strap = STRAPS[look];
  art(strap, x + 2, y + h / 2 - 2, w - 4, 4);
  art("rgba(255,255,255,.3)", x + 2, y + h / 2 - 2, w - 4, 1);
  const cx = x + w / 2;
  const cy = y + h / 2 - 10;
  art("#f3ecd8", cx - 7, cy - 5, 14, 10);
  if (look === "ready") {
    art(strap, cx - 5, cy, 2, 2);
    art(strap, cx - 3, cy + 2, 2, 2);
    art(strap, cx - 1, cy, 2, 2);
    art(strap, cx + 1, cy - 2, 2, 2);
    art(strap, cx + 3, cy - 4, 2, 2);
  } else if (look === "failing") {
    for (let i = 0; i < 4; i += 1) {
      art(strap, cx - 4 + i * 2, cy - 4 + i * 2, 2, 2);
      art(strap, cx + 2 - i * 2, cy - 4 + i * 2, 2, 2);
    }
  } else {
    art(strap, cx - 4, cy - 4, 8, 2);
    art(strap, cx - 2, cy - 2, 4, 2);
    art(strap, cx - 2, cy + 0, 4, 2);
    art(strap, cx - 4, cy + 2, 8, 2);
  }
}

export type TownWarehouseCrateArt = {
  box: TownBox;
  look: TownWarehouseState;
  stripe: string;
  dim: boolean;
};

/** The loading floor behind the front wall: windows, bay boards, crates. */
export function paintTownWarehouseFloor(
  context: CanvasRenderingContext2D,
  inside: TownWarehouseInside,
  crates: readonly TownWarehouseCrateArt[],
) {
  const { wall } = inside;
  const art = townWarehouseArt(context, { x: wall.x0, y: wall.y0 });
  const w = (wall.x1 - wall.x0) * D;
  const h = (wall.y1 - wall.y0) * D;
  bricks(art, w, h);
  art("#3a3f47", 0, 0, w, 6);
  art("#565c66", 0, 6, w, 2);
  PULL_REQUEST_BAYS.forEach((bay, index) => {
    const { x0, x1 } = townWarehouseBay(inside, index);
    const bx = (x0 - wall.x0) * D;
    const bw = (x1 - x0) * D;
    // A window over the bay.
    art(OUTLINE, bx + bw / 2 - 22, 14, 44, 26);
    art("#e8e2d0", bx + bw / 2 - 20, 16, 40, 22);
    art("#5f8fc4", bx + bw / 2 - 18, 18, 17, 8);
    art("#5f8fc4", bx + bw / 2 + 1, 18, 17, 8);
    art("#4a78ac", bx + bw / 2 - 18, 28, 17, 8);
    art("#4a78ac", bx + bw / 2 + 1, 28, 17, 8);
    art("#a9c8e8", bx + bw / 2 - 17, 19, 6, 2);
    // Its board, the name and count lettered over it as text.
    const board = townWarehouseBayBoard(inside, index);
    const by = (board.y0 - wall.y0) * D;
    art(OUTLINE, bx, by, bw, (board.y1 - board.y0) * D);
    art("#3b2a1c", bx + 2, by + 2, bw - 4, (board.y1 - board.y0) * D - 4);
    art(
      TOWN_WAREHOUSE_BAY_COLORS[bay],
      bx + 2,
      by + 2,
      6,
      (board.y1 - board.y0) * D - 4,
    );
    // Hazard marks between bays on the floor.
    if (index > 0) {
      const gx = bx - BAY_GAP * D;
      for (let y = h - 16; y < h; y += 4)
        art(y % 8 ? "#e3c23a" : "#2a2a2a", gx + 2, y, BAY_GAP * D - 4, 4);
    }
  });
  // The concrete floor.
  art("#77736c", 0, h - 16, w, 16);
  art("#8a867e", 0, h - 16, w, 2);
  for (let x = 0; x < w; x += 48) art("#68645e", x, h - 14, 1, 14);
  for (const crate of crates) {
    const x = (crate.box.x0 - wall.x0) * D;
    const y = (crate.box.y0 - wall.y0) * D;
    context.globalAlpha = crate.dim ? 0.35 : 1;
    paintTownWarehouseCrate(
      art,
      x,
      y,
      (crate.box.x1 - crate.box.x0) * D,
      (crate.box.y1 - crate.box.y0) * D,
      crate.look,
      crate.stripe,
    );
    context.globalAlpha = 1;
  }
}

/** The yard as a loading apron: setts, and each list's card. */
export function paintTownWarehouseYard(
  context: CanvasRenderingContext2D,
  inside: TownWarehouseInside,
  cards: readonly { box: TownBox; bay: PullRequestBay }[],
) {
  const { yard } = inside;
  const art = townWarehouseArt(context, { x: yard.x0, y: yard.y0 });
  const w = (yard.x1 - yard.x0) * D;
  const h = (yard.y1 - yard.y0) * D;
  art("#c9bc9f", 0, 0, w, h);
  for (let y = 0, row = 0; y < h; y += 10, row += 1) {
    art("#b3a586", 0, y, w, 1);
    for (let x = row % 2 ? 6 : 0; x < w; x += 12) art("#b3a586", x, y, 1, 10);
  }
  art("#6d655a", 0, 0, w, 3);
  for (const card of cards) {
    const x = (card.box.x0 - yard.x0) * D;
    const y = (card.box.y0 - yard.y0) * D;
    const cw = (card.box.x1 - card.box.x0) * D;
    const ch = (card.box.y1 - card.box.y0) * D;
    art("rgba(0,0,0,.22)", x + 3, y + 3, cw, ch);
    art(TOWN_WAREHOUSE_BAY_COLORS[card.bay], x, y, cw, ch);
    art("#f4ecd6", x + 3, y + 3, cw - 6, ch - 6);
    art("#e7dcc0", x + 3, y + ch - 6, cw - 6, 3);
  }
}

/** The upper floor: Merged this week's day boards over the quay shelf, then the aisles' racks. */
export function paintTownWarehouseUpper(
  context: CanvasRenderingContext2D,
  inside: TownWarehouseInside,
  days: readonly number[],
  aisles: readonly { stripe: string; crates: number }[],
) {
  const { upper } = inside;
  const art = townWarehouseArt(context, { x: upper.x0, y: upper.y0 });
  const w = (upper.x1 - upper.x0) * D;
  const h = (upper.y1 - upper.y0) * D;
  bricks(art, w, h);
  // The corner posts the building keeps as it grows.
  art("#4a3020", 0, 0, 8, h);
  art("#4a3020", w - 8, 0, 8, h);
  days.forEach((count, index) => {
    const day = townWarehouseDay(inside, index);
    const x = (day.x0 - upper.x0) * D;
    const y = (day.y0 - upper.y0) * D;
    const dw = (day.x1 - day.x0) * D;
    art(OUTLINE, x, y, dw, (day.y1 - day.y0) * D);
    art("#1d2440", x + 2, y + 2, dw - 4, (day.y1 - day.y0) * D - 4);
    // Its crates on the quay shelf below the board.
    const shelf = (day.y1 - upper.y0) * D + 8;
    for (let c = 0; c < Math.min(count, 4); c += 1)
      paintTownWarehouseCrate(
        art,
        x + 4 + c * 24,
        shelf,
        20,
        20,
        "ready",
        "#59a86b",
      );
  });
  const shelf = (townWarehouseDay(inside, 0).y1 - upper.y0) * D + 28;
  art("#6d5440", 0, shelf, w, 4);
  art("#4d3a2c", 0, shelf + 4, w, 2);
  // The open day's rows rest on a card.
  const first = townWarehouseDayRow(inside, 0);
  art(
    "#f4ecd6",
    (first.x0 - upper.x0) * D - 2,
    (first.y0 - upper.y0) * D - 2,
    (first.x1 - first.x0) * D + 4,
    TOWN_WAREHOUSE_DAY_ROWS * (first.y1 - first.y0) * D + 4,
  );
  // A beam between the two floors.
  const beam = (AISLE_TOP - UPPER_TITLE - 3) * D;
  art("#3a3f47", 0, beam, w, 6);
  art("#565c66", 0, beam + 6, w, 2);
  aisles.forEach((aisle, index) => {
    const box = townWarehouseAisle(inside, index);
    const x = (box.card.x0 - upper.x0) * D;
    const y = (box.card.y0 - upper.y0) * D;
    const aw = (box.card.x1 - box.card.x0) * D;
    const ah = (box.card.y1 - box.card.y0) * D;
    // A rack: blue uprights, orange beams, the repository's stripe.
    art("#3a5a9a", x, y, 4, ah);
    art("#3a5a9a", x + aw - 4, y, 4, ah);
    art(aisle.stripe, x, y, aw, 6);
    art("rgba(244,236,214,.92)", x + 4, y + 24, aw - 8, ah - 26);
    for (let r = 1; r <= TOWN_WAREHOUSE_AISLE_ROWS; r += 1)
      art("#d07a2a", x + 4, y + 24 + r * 36 - 3, aw - 8, 3);
    for (let c = 0; c < Math.min(aisle.crates, 4); c += 1)
      paintTownWarehouseCrate(
        art,
        x + 8 + c * 24,
        y + 6 - 2,
        18,
        16,
        "waiting",
        aisle.stripe,
      );
  });
  art("#77736c", 0, h - 6, w, 6);
}
