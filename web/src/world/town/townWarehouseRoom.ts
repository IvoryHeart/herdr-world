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
 * enlarged. The first level is the loading floor, grouped by project: behind
 * the faded front wall the building is cut away down to the yard's foot, the
 * six bays' heads along its top once and under them a storey per repository,
 * its crates in each bay's swimlane, so a storey reads across. The wall
 * behind is one plain colour, so the labels on it stay legible. The second
 * level grows above it: what was merged in GitHub's window, by day.
 *
 * Every box is in Town pixels and sized so the text laid over it (screen
 * sized, townWarehouseInside.css) fits at the zoom the warehouse settles at:
 * about 4 on a desktop, 1.3 to 1.7 on a phone.
 *
 * Pure: geometry and painting for TownWarehouseInside.tsx and tests.
 */

/** How far Merged this week grows the building upward, in Town pixels. */
const RISE = { wide: 7 * T, phone: 10 * T } as const;
/** Where the front wall starts below the roof's eave (townHarbourArt.ts). */
const EAVE = 30;
/** The room kept above the building for the filter board. */
const BOARD_ROOM = 2 * T;
/** The room kept right of the building for the docked card (desktop). */
const CARD_ROOM = 6 * T;
/** A phone's storey reaches over an apron below the yard. */
const PHONE_APRON = 11 * T;

const BAY_W = 29;
const BAY_GAP = 2;

/**
 * A storey's measures in Town pixels: its sign, a lane's head (once along the
 * floor's top on a desktop, over each lane on a phone), a crate and the shelf
 * under it, a lane's "+N more", the slab under the storey and the floor's
 * foot (Up and the floor pager). A phone's lane puts "+N more" on its head.
 */
const STOREY = {
  wide: { sign: 7, head: 6, crate: 8, shelf: 1, more: 5, slab: 2, foot: 9 },
  phone: {
    sign: 16,
    head: 13,
    crate: 20,
    shelf: 2,
    more: 0,
    slab: 3,
    foot: 36,
  },
} as const;
/** The crates a lane may show at most, however much room a storey has. */
const LANE_MOST = 10;

export type TownWarehouseInside = {
  shape: TownInPlaceShape;
  house: TownBox;
  /** The front wall that fades. */
  wall: TownBox;
  /** The yard, and on a phone the apron below it. */
  yard: TownBox;
  /** The cutaway behind the wall and over the yard: the storeys. */
  floors: TownBox;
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
    rise: phone ? RISE.phone : RISE.wide,
    artPixel: 1 / D,
    door: { x: (house.x0 + house.x1) / 2, y: house.y1 },
    room: phone ? { top: T } : { top: BOARD_ROOM, right: CARD_ROOM },
    // Its phone measures fit near the zoom that frames it whole, so the
    // docked card's sheet covers its foot rather than shrinking it (#1918).
    ...(phone ? { sheetOver: true } : {}),
  };
  return {
    shape,
    house,
    wall,
    yard,
    floors: { x0: house.x0, y0: wall.y0, x1: house.x1, y1: yard.y1 },
    upper: townInPlaceUpper(shape)!,
    phone,
  };
}

const measures = (inside: TownWarehouseInside) =>
  inside.phone ? STOREY.phone : STOREY.wide;

/** Storeys shown at once: three on a desktop, one on a phone. */
export const townWarehouseStoreysAtOnce = (inside: TownWarehouseInside) =>
  inside.phone ? 1 : 3;

/** Lane `index`'s column in a desktop storey. */
function townWarehouseBay(inside: TownWarehouseInside, index: number) {
  const x0 = inside.wall.x0 + BAY_GAP + index * (BAY_W + BAY_GAP);
  return { x0, x1: x0 + BAY_W };
}

type TownWarehouseLaneBox = {
  bay: PullRequestBay;
  /**
   * Its head board, on a phone: the bay's name and count in the storey. A
   * desktop's heads stand once along the floor's top (townWarehouseLaneHeads).
   */
  head: TownBox | null;
  /** One box per crate shown, top down. */
  rows: TownBox[];
  /** "+N more" while the lane holds more than it shows. */
  more: TownBox | null;
  /** The rack behind its crates, with a shelf under each place. */
  rack: TownBox;
  shelves: number[];
};

export type TownWarehouseStoreyBox = {
  box: TownBox;
  /** The plank across the storey: the repository and its count. */
  sign: TownBox;
  /** Its lanes: all six side by side on a desktop, under the heads; on a phone the non-empty ones stacked. */
  lanes: TownWarehouseLaneBox[];
  /** Crates a lane shows at once: "+N more" pages by this many. */
  room: number;
};

/** The storeys' area: the cutaway less its foot and, on a desktop, the heads. */
function townWarehouseStoreyArea(inside: TownWarehouseInside): TownBox {
  const { floors } = inside;
  const m = measures(inside);
  return {
    x0: floors.x0 + 4,
    y0: floors.y0 + 1 + (inside.phone ? 0 : m.head + 2),
    x1: floors.x1 - 4,
    y1: floors.y1 - m.foot,
  };
}

/**
 * A desktop's lane heads: the six bays once along the floor's top, each over
 * its swimlane in every storey below. A phone has none here: each storey's
 * lanes are stacked under their own heads.
 */
export function townWarehouseLaneHeads(
  inside: TownWarehouseInside,
): { bay: PullRequestBay; head: TownBox }[] {
  if (inside.phone) return [];
  const y0 = inside.floors.y0 + 1;
  return PULL_REQUEST_BAYS.map((bay, b) => {
    const { x0, x1 } = townWarehouseBay(inside, b);
    return { bay, head: { x0, y0, x1, y1: y0 + measures(inside).head } };
  });
}

/**
 * Where the storeys on show lie, top down, and how many crates each lane
 * shows. `counts[storey][bay]` is how many pull requests that lane holds, the
 * bays in the floor's order. The storeys share the height; a lane shows as
 * many crates as its storey has room for.
 */
export function townWarehouseStoreyBoxes(
  inside: TownWarehouseInside,
  counts: readonly (readonly number[])[],
): TownWarehouseStoreyBox[] {
  const m = measures(inside);
  const area = townWarehouseStoreyArea(inside);
  const height = Math.floor((area.y1 - area.y0) / Math.max(1, counts.length));
  const pitch = m.crate + m.shelf;
  return counts.map((lanes, index) => {
    const y0 = area.y0 + index * height;
    const box = { x0: area.x0, y0, x1: area.x1, y1: y0 + height };
    const sign = { x0: area.x0, y0, x1: area.x1, y1: y0 + m.sign };
    const top = sign.y1 + 1;
    const floor = box.y1 - m.slab;
    if (!inside.phone) {
      const room = Math.min(
        LANE_MOST,
        Math.max(1, Math.floor((floor - top - m.more) / pitch)),
      );
      return {
        box,
        sign,
        room,
        lanes: PULL_REQUEST_BAYS.map((bay, b) => {
          const { x0, x1 } = townWarehouseBay(inside, b);
          const count = lanes[b] ?? 0;
          const first = top;
          const rows = Array.from(
            { length: Math.min(count, room) },
            (_, row) => ({
              x0: x0 + 1,
              y0: first + row * pitch,
              x1: x1 - 1,
              y1: first + row * pitch + m.crate,
            }),
          );
          const end = first + room * pitch;
          return {
            bay,
            head: null,
            rows,
            more:
              count > room
                ? { x0: x0 + 1, y0: end, x1: x1 - 1, y1: end + m.more }
                : null,
            rack: { x0, y0: sign.y1, x1, y1: floor },
            shelves: Array.from(
              { length: room },
              (_, row) => first + row * pitch + m.crate,
            ),
          };
        }),
      };
    }
    // A phone stacks the storey's non-empty lanes, as many crates each as fit.
    const shown = PULL_REQUEST_BAYS.flatMap((bay, b) =>
      (lanes[b] ?? 0) > 0 ? [{ bay, count: lanes[b]! }] : [],
    );
    const need = (room: number) =>
      shown.reduce(
        (sum, lane) => sum + m.head + Math.min(lane.count, room) * pitch + 2,
        0,
      );
    let room = LANE_MOST;
    while (room > 1 && top + need(room) > floor) room -= 1;
    let y = top;
    return {
      box,
      sign,
      room,
      lanes: shown.map(({ bay, count }) => {
        const head = { x0: area.x0, y0: y, x1: area.x1, y1: y + m.head };
        const first = head.y1 + 1;
        const rows = Array.from(
          { length: Math.min(count, room) },
          (_, row) => ({
            x0: area.x0 + 2,
            y0: first + row * pitch,
            x1: area.x1 - 2,
            y1: first + row * pitch + m.crate,
          }),
        );
        const shelves = rows.map((row) => row.y1);
        y = first + rows.length * pitch + 1;
        return {
          bay,
          head,
          rows,
          more:
            count > room
              ? { x0: area.x1 - 48, y0: head.y0, x1: area.x1, y1: head.y1 }
              : null,
          rack: { x0: area.x0, y0: head.y1, x1: area.x1, y1: y },
          shelves,
        };
      }),
    };
  });
}

/**
 * The floor's foot: Up and the floor pager; on a phone a second row holds the
 * Filter button, since the location path covers the room above the building.
 */
function townWarehouseFoot(inside: TownWarehouseInside) {
  const { floors } = inside;
  const m = measures(inside);
  const y0 = floors.y1 - m.foot + 1;
  const y1 = floors.y1 - 1;
  const mid = (floors.x0 + floors.x1) / 2;
  if (inside.phone) {
    const row = (m.foot - 2) / 2;
    return {
      up: { x0: floors.x0 + 4, y0, x1: floors.x1 - 72, y1: y0 + row },
      pager: { x0: floors.x1 - 70, y0, x1: floors.x1 - 4, y1: y0 + row },
      filter: { x0: floors.x0 + 4, y0: y1 - row, x1: floors.x1 - 4, y1 },
    };
  }
  return {
    up: { x0: mid - 34, y0, x1: mid + 34, y1 },
    pager: { x0: floors.x1 - 56, y0, x1: floors.x1 - 4, y1 },
    filter: null,
  };
}

/** Up to the merged days ("Merged this week: 3 ↑"), at the floor's foot. */
export const townWarehouseUp = (inside: TownWarehouseInside): TownBox =>
  townWarehouseFoot(inside).up;

/** The floor pager ("Floors 1–3 of 5 ›"), at the floor's foot. */
export const townWarehouseFloorPager = (inside: TownWarehouseInside): TownBox =>
  townWarehouseFoot(inside).pager;

/** A phone's Filter button, at the floor's foot under Up and the pager. */
export const townWarehouseFilterButton = (inside: TownWarehouseInside) =>
  townWarehouseFoot(inside).filter ?? townWarehouseBoard(inside);

/** A note across the storeys' area when none is on show. */
export function townWarehouseFloorNote(inside: TownWarehouseInside): TownBox {
  const area = townWarehouseStoreyArea(inside);
  const m = measures(inside);
  return {
    x0: area.x0,
    y0: area.y0 + 4,
    x1: area.x1,
    y1: area.y0 + 4 + m.sign,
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

/** The filter board above the building (the room kept for it). */
export function townWarehouseBoard(inside: TownWarehouseInside): TownBox {
  const room = inside.shape.room?.top ?? 0;
  return {
    x0: inside.house.x0,
    y0: inside.house.y0 - room,
    x1: inside.house.x1 + (inside.shape.room?.right ?? 0),
    y1: inside.house.y0 - 1,
  };
}

/* ---------- the second level ---------- */

/**
 * Merged this week's measures: its title (on a phone clear of the location
 * path above it), the day boards (two rows of four) with a shelf of crates
 * under each, the open day's rows, "+N more" and Loading floor. The second
 * level settles near zoom 3 on a desktop, so its boxes are taller than the
 * loading floor's.
 */
const UPPER = {
  wide: {
    top: 3,
    title: 8,
    dayW: 44,
    dayH: 12,
    perRow: 4,
    shelf: 6,
    row: 10,
    rows: 4,
    more: 6,
    down: 9,
    downW: 64,
  },
  phone: {
    top: 17,
    title: 14,
    dayW: 44,
    dayH: 20,
    perRow: 4,
    shelf: 8,
    row: 20,
    rows: 2,
    more: 10,
    down: 16,
    downW: 84,
  },
} as const;
const upperMeasures = (inside: TownWarehouseInside) =>
  inside.phone ? UPPER.phone : UPPER.wide;

/** Day boards Merged this week shows, newest first; past them one pages. */
export const TOWN_WAREHOUSE_DAYS = 7;
/** Rows the open day shows: four on a desktop, two on a phone. */
export const townWarehouseDayRows = (inside: TownWarehouseInside) =>
  upperMeasures(inside).rows;

/** Merged this week's title on its plank. */
export function townWarehouseUpperTitle(inside: TownWarehouseInside): TownBox {
  const { upper } = inside;
  const m = upperMeasures(inside);
  return {
    x0: upper.x0 + 4,
    y0: upper.y0 + m.top,
    x1: upper.x1 - 4,
    y1: upper.y0 + m.top + m.title,
  };
}

/** Day `index`'s board (newest first); the slot after the last pages. */
export function townWarehouseDay(
  inside: TownWarehouseInside,
  index: number,
): TownBox {
  const m = upperMeasures(inside);
  const gap = 2;
  const x0 = inside.upper.x0 + 4 + (index % m.perRow) * (m.dayW + gap);
  const y0 =
    townWarehouseUpperTitle(inside).y1 +
    2 +
    Math.floor(index / m.perRow) * (m.dayH + m.shelf);
  return { x0, y0, x1: x0 + m.dayW, y1: y0 + m.dayH };
}

/** The open day's row `index`, under the day boards and their shelves. */
export function townWarehouseDayRow(
  inside: TownWarehouseInside,
  index: number,
): TownBox {
  const m = upperMeasures(inside);
  const boards = Math.ceil((TOWN_WAREHOUSE_DAYS + 1) / m.perRow);
  const top =
    townWarehouseUpperTitle(inside).y1 + 2 + boards * (m.dayH + m.shelf) + 3;
  const y0 = top + index * m.row;
  return {
    x0: inside.upper.x0 + 4,
    y0,
    x1: inside.upper.x1 - 4,
    y1: y0 + m.row,
  };
}

/** The open day's "+N more", under its rows. */
export function townWarehouseDayMore(inside: TownWarehouseInside): TownBox {
  const m = upperMeasures(inside);
  const { y0, x0, x1 } = townWarehouseDayRow(inside, m.rows);
  return { x0, y0, x1, y1: y0 + m.more };
}

/** "Down to the loading floor", at the upper floor's foot. */
export function townWarehouseDown(inside: TownWarehouseInside): TownBox {
  const { upper } = inside;
  const m = upperMeasures(inside);
  return {
    x0: upper.x1 - 4 - m.downW,
    y0: upper.y1 - 1 - m.down,
    x1: upper.x1 - 4,
    y1: upper.y1 - 1,
  };
}

/* ---------- close-up art ---------- */

/** Each bay's colour, for its board's stripe and its list's edge. */
const TOWN_WAREHOUSE_BAY_COLORS: Record<PullRequestBay, string> = {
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
/**
 * The inside wall: one plain colour, the storey signs' brown, so the boards
 * and labels on it read and the room is one timber colour on every level.
 */
const WALL = "#3b2a1c";
const WALL_TOP = "#4a3524";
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

/** A crate's post, in art pixels: its state's strap, tarpaulin or bare wood. */
const POST = 10;

/**
 * One crate in close-up on its shelf, `w` by `h` art pixels at (x, y): slats,
 * lid and a pasted paper label the pull request's text is laid over; its
 * left post carries its look's strap (green ready, red failing, amber
 * waiting), a grey tarpaulin and "?" under World's unknown mark, or a draft's
 * pale loose planks.
 */
function paintTownWarehouseCrate(
  art: Paint,
  x: number,
  y: number,
  w: number,
  h: number,
  look: TownWarehouseState,
) {
  art(OUTLINE, x, y, w, h);
  if (look === "draft") {
    // Planks not yet nailed: three boards with gaps, a pale post.
    const plank = Math.floor((h - 4) / 3);
    art("#2a1c12", x + 2, y + 2, w - 4, h - 4);
    for (let p = 0; p < 3; p += 1) {
      const py = y + 2 + p * plank;
      art(
        p % 2 ? CRATE_LID : CRATE_WOOD,
        x + 2 + (p % 2) * 3,
        py,
        w - 7,
        plank - 1,
      );
    }
    art("#9aa0a8", x + 2, y + 2, POST, h - 4);
    art("#c3c7cc", x + 2, y + 2, 2, h - 4);
  } else {
    art(CRATE_WOOD, x + 2, y + 2, w - 4, h - 4);
    for (let sy = y + 8; sy < y + h - 4; sy += 8)
      art(CRATE_SLAT, x + 2, sy, w - 4, 2);
    art(CRATE_LID, x + 2, y + 2, w - 4, 2);
    art("#7a4e26", x + w - 6, y + 2, 4, h - 4);
    if (look === "unknown") {
      art("#5f6469", x + 2, y + 2, POST, h - 4);
      art("#8d9196", x + 3, y + 3, POST - 2, h - 6);
      const cy = y + h / 2;
      art("#f3ecd8", x + 4, cy - 6, 6, 2);
      art("#f3ecd8", x + 8, cy - 4, 2, 3);
      art("#f3ecd8", x + 6, cy - 1, 2, 2);
      art("#f3ecd8", x + 6, cy + 3, 2, 2);
    } else {
      const strap = STRAPS[look];
      art("#7a4e26", x + 2, y + 2, POST, h - 4);
      art(strap, x + 4, y + 2, POST - 4, h - 4);
      art("rgba(255,255,255,.3)", x + 4, y + 2, 1, h - 4);
    }
  }
  // The paper label, pinned at its corners.
  const lx = x + POST + 4;
  const lw = w - POST - 4 - 8;
  art("#f4ecd6", lx, y + 3, lw, h - 6);
  art("#e1d4b4", lx, y + h - 5, lw, 2);
  art("#9a8a6a", lx + 1, y + 4, 1, 1);
  art("#9a8a6a", lx + lw - 2, y + 4, 1, 1);
}

export type TownWarehouseStoreyArt = {
  box: TownWarehouseStoreyBox;
  /** The repository's colour, the Shipyard's. */
  stripe: string;
  crates: { box: TownBox; look: TownWarehouseState }[];
};

/**
 * The loading floor cut away: the plain back wall, the bays' head boards
 * along its top (a phone's over each lane), a storey per repository on its
 * slab with its sign plank, each lane a rack with shelves, the crates on
 * them, and the floor's foot.
 */
export function paintTownWarehouseFloors(
  context: CanvasRenderingContext2D,
  inside: TownWarehouseInside,
  storeys: readonly TownWarehouseStoreyArt[],
) {
  const { floors } = inside;
  const art = townWarehouseArt(context, { x: floors.x0, y: floors.y0 });
  const at = (box: TownBox) => ({
    x: (box.x0 - floors.x0) * D,
    y: (box.y0 - floors.y0) * D,
    w: (box.x1 - box.x0) * D,
    h: (box.y1 - box.y0) * D,
  });
  const w = (floors.x1 - floors.x0) * D;
  const h = (floors.y1 - floors.y0) * D;
  art(WALL, 0, 0, w, h);
  art(OUTLINE, 0, 0, w, 4);
  art(WALL_TOP, 0, 4, w, 2);
  // A head board: cream, edged in its bay's colour.
  const headBoard = (bay: PullRequestBay, box: TownBox) => {
    const colour = TOWN_WAREHOUSE_BAY_COLORS[bay];
    const head = at(box);
    art(OUTLINE, head.x, head.y, head.w, head.h);
    art("#f4ecd6", head.x + 2, head.y + 2, head.w - 4, head.h - 4);
    art(colour, head.x + 2, head.y + 2, 8, head.h - 4);
    art(colour, head.x + 10, head.y + head.h - 4, head.w - 12, 2);
  };
  for (const { bay, head } of townWarehouseLaneHeads(inside))
    headBoard(bay, head);
  for (const storey of storeys) {
    const { sign, box, lanes } = storey.box;
    // The slab the storey stands on.
    const slab = at({ ...box, y0: box.y1 - measures(inside).slab });
    art("#77736c", 0, slab.y, w, slab.h);
    art("#8a867e", 0, slab.y, w, 2);
    art("#5b5852", 0, slab.y + slab.h - 2, w, 2);
    // Its sign: a dark plank with the repository's colour.
    const plank = at(sign);
    art(OUTLINE, plank.x, plank.y, plank.w, plank.h);
    art(WALL, plank.x + 2, plank.y + 2, plank.w - 4, plank.h - 4);
    art(WALL_TOP, plank.x + 2, plank.y + 2, plank.w - 4, 2);
    art(storey.stripe, plank.x + 2, plank.y + 2, 8, plank.h - 4);
    art(storey.stripe, plank.x + 10, plank.y + plank.h - 4, plank.w - 12, 2);
    for (const lane of lanes) {
      const rack = at(lane.rack);
      // The rack's uprights and shelves.
      art("#3a5a9a", rack.x, rack.y, 3, rack.h);
      art("#3a5a9a", rack.x + rack.w - 3, rack.y, 3, rack.h);
      for (const shelf of lane.shelves) {
        const y = (shelf - floors.y0) * D;
        art("#d07a2a", rack.x, y, rack.w, measures(inside).shelf * D - 1);
        art("#8c4f16", rack.x, y + measures(inside).shelf * D - 1, rack.w, 1);
      }
      if (lane.head) headBoard(lane.bay, lane.head);
    }
  }
  for (const storey of storeys)
    for (const crate of storey.crates) {
      const box = at(crate.box);
      paintTownWarehouseCrate(art, box.x, box.y, box.w, box.h, crate.look);
    }
  // The foot: the ground floor's concrete.
  const foot = (floors.y1 - floors.y0 - measures(inside).foot) * D;
  art("#68645e", 0, foot, w, h - foot);
  art("#8a867e", 0, foot, w, 2);
  for (let x = 0; x < w; x += 48) art("#5b5852", x, foot + 2, 1, h - foot - 2);
  // The building's walls, kept as it is cut away.
  art("#4a3020", 0, 0, 8, h);
  art("#4a3020", w - 8, 0, 8, h);
  art("#5e3e2a", 2, 0, 2, h);
  art("#5e3e2a", w - 6, 0, 2, h);
}

/**
 * The upper floor: Merged this week's plank, its day boards each over a
 * shelf with a crate per pull request merged that day (up to four), and the
 * card under the open day's rows.
 */
export function paintTownWarehouseUpper(
  context: CanvasRenderingContext2D,
  inside: TownWarehouseInside,
  days: readonly number[],
) {
  const { upper } = inside;
  const m = upperMeasures(inside);
  const art = townWarehouseArt(context, { x: upper.x0, y: upper.y0 });
  const at = (box: TownBox) => ({
    x: (box.x0 - upper.x0) * D,
    y: (box.y0 - upper.y0) * D,
    w: (box.x1 - box.x0) * D,
    h: (box.y1 - box.y0) * D,
  });
  const w = (upper.x1 - upper.x0) * D;
  const h = (upper.y1 - upper.y0) * D;
  art(WALL, 0, 0, w, h);
  art("#4a3020", 0, 0, 8, h);
  art("#4a3020", w - 8, 0, 8, h);
  const title = at(townWarehouseUpperTitle(inside));
  art(OUTLINE, title.x, title.y, title.w, title.h);
  art(WALL, title.x + 2, title.y + 2, title.w - 4, title.h - 4);
  art("#59a86b", title.x + 2, title.y + 2, 8, title.h - 4);
  days.forEach((count, index) => {
    const day = at(townWarehouseDay(inside, index));
    art(OUTLINE, day.x, day.y, day.w, day.h);
    art("#1d2440", day.x + 2, day.y + 2, day.w - 4, day.h - 4);
    // Its shelf, and a crate per pull request merged that day.
    const shelf = day.y + day.h + m.shelf * D - 4;
    art("#6d5440", day.x - 2, shelf, day.w + 4, 4);
    art("#4d3a2c", day.x - 2, shelf + 4, day.w + 4, 1);
    const size = m.shelf * D - 6;
    for (let c = 0; c < Math.min(count, 4); c += 1) {
      const cx = day.x + 2 + c * (size + 3);
      art(OUTLINE, cx, shelf - size, size, size);
      art(CRATE_WOOD, cx + 1, shelf - size + 1, size - 2, size - 2);
      art(STRAPS.ready, cx + 1, shelf - size / 2 - 1, size - 2, 2);
    }
  });
  // The open day's rows rest on a card.
  const first = at(townWarehouseDayRow(inside, 0));
  const last = at(townWarehouseDayMore(inside));
  art(
    "rgba(0,0,0,.22)",
    first.x + 2,
    first.y + 2,
    first.w,
    last.y + last.h - first.y,
  );
  art(
    "#f4ecd6",
    first.x - 2,
    first.y - 2,
    first.w + 4,
    last.y + last.h - first.y + 4,
  );
  art("#77736c", 0, h - 6, w, 6);
}
