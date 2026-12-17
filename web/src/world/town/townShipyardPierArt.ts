/**
 * The harbour opening in place (#1594, change town-shipyard-pier): where it
 * stands, where a walked pier grows and its close-up art. Pure geometry and
 * painting; TownShipyardPier.tsx describes the place and its controls.
 *
 * The harbour has no building: its first level is the open harbour (no
 * wall), and the sea stays undimmed (`keep`). A walked pier is its second
 * level: it keeps its lane's lowest row where it lies and grows upward over
 * the sea by the first lane's rows above it (`TOWN_LANE_TOP`), so it never
 * covers Town's lots or streets. Its art is drawn at TOWN_IN_PLACE_DENSITY
 * art pixels per Town pixel (style guide), never enlarged harbour art.
 */

import { townShade } from "./townSprites";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlaceBox";
import {
  TOWN_LANE_PIER_ROW,
  TOWN_LANE_PITCH,
  TOWN_LANE_TOP,
  type TownHarbourLot,
} from "./townHarbourLot";
import { townHarbourSignRow, townLanePierAt } from "./townHarbour";
import { TOWN_TILE as T } from "./townLayout";

/** How far a walked pier grows above its own lane: the first lane's rows. @internal */
export const TOWN_PIER_GROWTH = TOWN_LANE_TOP;
/** Ships a walked pier moors: two rows of three, newest first. */
export const TOWN_PIER_SHIPS = 6;
/** Planks the slipway's hull holds: one per proven waiting pull request. */
export const TOWN_PIER_PLANKS = 5;
/** Lamps the signal mast holds; more runs show as `+N` in its label. */
export const TOWN_PIER_LAMPS = 4;

/** A lane's rows below its deck's top edge: the deck row and the posts. */
const BELOW_DECK = (TOWN_LANE_PITCH - TOWN_LANE_PIER_ROW) * T;
/** The walked pier's height: its lane and its growth. */
const RISE = (TOWN_LANE_PITCH + TOWN_PIER_GROWTH) * T;
/** The deck's top edge within the walked pier, in Town pixels. */
const DECK = RISE - BELOW_DECK;

/** Lane `index`'s lowest row's bottom edge, in world pixels. */
function laneFoot(lot: TownHarbourLot, index: number) {
  return townLanePierAt(lot, index).y + BELOW_DECK;
}

export type TownShipyardHarbour = {
  shape: TownInPlaceShape;
  /** Each drawn lane's pier and ships, the "+N" lane included. */
  lanes: TownBox[];
  /** Each drawn lane's full board, the "+N" lane's included. */
  boards: TownBox[];
  /** The harbour master's hut on the promenade. */
  hut: TownBox;
  /** Where the hut takes presses: on a phone, a cell of at least 44 px. */
  hutHit: TownBox;
  /** "Another repository…", after the last lane. */
  another: TownBox;
  /** The line saying what the harbour shows, over the sea above the lanes. */
  intro: TownBox;
};

/**
 * The harbour as a place: the promenade and the drawn lanes at the first
 * level; `walk` lists, in lane order, the repository each drawn lane walks
 * (the "+N" lane's repositories all walk that lane's pier).
 *
 * `phone`: the screen is a phone's, where a card opens as a sheet. There
 * the camera frames the harbour without the boards' room past the piers'
 * heads, so a walked pier fills the screen's width (design D8), and each
 * full board lies over its own lane instead, wide and tall enough to read
 * whole; the hut and "Another repository…" keep 44 px targets.
 */
export function townShipyardHarbour(
  lot: TownHarbourLot,
  walk: readonly (readonly string[])[],
  phone = false,
): TownShipyardHarbour {
  const drawn = Math.min(walk.length, lot.lanes);
  const lanes = Array.from({ length: drawn }, (_, index) => {
    const pier = townLanePierAt(lot, index);
    return {
      x0: pier.x,
      y0: pier.y - TOWN_LANE_PIER_ROW * T,
      x1: pier.x + pier.w,
      y1: pier.y + BELOW_DECK,
    };
  });
  const boards = lanes.map((lane, index) => {
    const pier = townLanePierAt(lot, index);
    return phone
      ? { x0: lane.x0 + 2 * T, y0: lane.y0 + 2, x1: lane.x1, y1: lane.y1 - 2 }
      : {
          x0: pier.x + pier.w + 4,
          y0: pier.y - 3 * T,
          x1: pier.x + pier.w + 10 * T - 4,
          y1: pier.y + 2 * T,
        };
  });
  const first = (TOWN_LANE_TOP + lot.shift) * T;
  const end = lanes.at(-1)?.y1 ?? first;
  const promenade = lot.streetEnd * T;
  const hut = {
    x0: promenade,
    y0: first + T,
    x1: lot.coast * T,
    y1: first + 3 * T,
  };
  // On a phone the hut's cell reaches a tile into the shore and up to the
  // boards, which start two tiles out on the sea.
  const hutHit = phone
    ? {
        x0: hut.x0 - T,
        y0: hut.y0 - T,
        x1: lot.coast * T + 2 * T,
        y1: hut.y1 + 2 * T,
      }
    : hut;
  const another = {
    x0: lot.coast * T + 2 * T,
    y0: end + 4,
    x1: lot.coast * T + (phone ? 18 : 10) * T,
    y1: end + 4 + (phone ? 4 : 1) * T,
  };
  // The harbour's one-line summary stands over its sign, clear of the sign
  // and the boards, across the promenade to the boards' right edge; the
  // place reaches two tiles above the sign to hold it, four on a phone,
  // where it wraps to three lines (so the Close above the harbour's corner
  // never covers it: #1802).
  const signTop = townHarbourSignRow(lot) * T;
  const intro = {
    x0: promenade,
    y0: signTop - 2,
    x1: Math.max(another.x1, ...boards.map((board) => board.x1)),
    y1: signTop - 2,
  };
  const box = {
    x0: promenade,
    y0: Math.max(0, signTop - (phone ? 4 : 2) * T),
    x1: lot.right * T,
    y1: another.y1 + T,
  };
  const laneOf = (target: string | null) => {
    const index = walk.findIndex((repos) => repos.includes(target ?? ""));
    return Math.min(Math.max(0, index), Math.max(0, drawn - 1));
  };
  const shape: TownInPlaceShape = {
    box,
    wall: null,
    // The sea, which runs the map's whole height and on past its right edge.
    keep: { x0: lot.coast * T, y0: -Infinity, x1: Infinity, y1: Infinity },
    rise: RISE,
    artPixel: 1 / D,
    door: { x: (hut.x0 + hut.x1) / 2, y: hut.y1 },
    // The full boards stand past each pier's head; a phone's lie over the
    // lanes, and its cards open as a sheet.
    room: phone ? undefined : { right: 10 * T },
    // A phone frames the harbour at its width, from its sign down to at most
    // twice that: its boards read whole, and the user pans to the rest.
    first: phone
      ? { ...box, y1: Math.min(box.y1, box.y0 + 2 * (box.x1 - box.x0)) }
      : undefined,
    part: (target) => {
      const pier = townLanePierAt(lot, laneOf(target));
      const foot = laneFoot(lot, laneOf(target));
      return { x0: pier.x, y0: foot, x1: pier.x + pier.w, y1: foot };
    },
  };
  return { shape, lanes, boards, hut, hutHit, another, intro };
}

/** A box `x`, `y` (Town pixels within the walked pier) from `upper`. */
const at = (
  upper: TownBox,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) => ({
  x0: upper.x0 + x0,
  y0: upper.y0 + y0,
  x1: upper.x0 + x1,
  y1: upper.y0 + y1,
});

/**
 * The walked pier's stations in world pixels, `upper` its grown box: the
 * same pier as at Town's zooms (its root, slipway and head where they lie),
 * with the quay's crates, two rows of berths, the Worlds board, the signal
 * mast and the lighthouse.
 */
export function townPierStations(upper: TownBox, phone = false) {
  return {
    /** The pier's full board, above its root; on a phone, its whole cell. */
    board: phone ? at(upper, 2, 4, 126, 96) : at(upper, 2, 4, 128, 48),
    flag: at(upper, 2, DECK - 48, 30, DECK),
    slipway: at(upper, 32, DECK - 36, 96, DECK),
    crates: at(upper, 98, DECK - 26, 126, DECK),
    worlds: at(upper, 296, DECK - 30, 314, DECK),
    mast: at(upper, 314, DECK - 80, 322, DECK),
    lighthouse: at(upper, 322, DECK - 92, 350, DECK),
    /** The lamp room's glass, where main's light shows. */
    lamp: at(upper, 328, DECK - 86, 344, DECK - 78),
    deck: at(upper, 0, DECK, 352, DECK + 16),
    /**
     * Main's checks board, over the berths' masts: up to the lighthouse's
     * cap; on a phone, its cell between the board and the lighthouse.
     */
    checks: phone
      ? at(upper, ROOT + 2, 2, HEAD - 2, CHECKS_ROW - 2)
      : at(upper, ROOT + 4, 4, 350, CHECKS_TOP),
  };
}

/**
 * Where the stations' text labels stand, as points in world pixels (a box
 * with no size): the head's labels above the lighthouse, the slipway's
 * above its hull, and the crates' and Worlds board's under the deck.
 */
export function townPierLabels(upper: TownBox) {
  const point = (x: number, y: number) => at(upper, x, y, x, y);
  return {
    head: point(350, DECK - 94),
    slipway: point(32, DECK - 38),
    crates: point(98, DECK + 18),
    worlds: point(314, DECK + 18),
  };
}

/**
 * Where each station takes presses on a phone, in world pixels: cells that
 * tile the walked pier without overlapping, each at least PHONE_CELL Town
 * pixels a side, so each stays a 44 px target at the zoom the pier fills a
 * phone's width with, down to TOWN_PIER_PHONE_WIDTH. The board takes
 * the top of the root; the slipway and crates the root's deck; main's checks
 * the top over the berths; each ship a column of its berth's row (the back
 * row up to the checks); the head's three
 * stations stack: the lighthouse above, the signal mast, then the Worlds
 * board on the deck.
 */
export function townPierHits(upper: TownBox) {
  return {
    board: at(upper, 0, 0, ROOT, SPLIT),
    checks: at(upper, ROOT, 0, HEAD, CHECKS_ROW),
    slipway: at(upper, 0, SPLIT, ROOT - PHONE_CELL, RISE),
    crates: at(upper, ROOT - PHONE_CELL, SPLIT, ROOT, RISE),
    lighthouse: at(upper, HEAD, 0, PIER, SPLIT),
    mast: at(upper, HEAD, SPLIT, PIER, SPLIT + PHONE_CELL),
    worlds: at(upper, HEAD, SPLIT + PHONE_CELL, PIER, RISE),
    /** Ship `index`'s cell, over its berth. */
    ship(index: number) {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x0 = ROOT + column * BERTH_PITCH;
      return at(
        upper,
        x0,
        row ? CHECKS_ROW : BACK_ROW,
        x0 + BERTH_PITCH,
        row ? BACK_ROW : RISE,
      );
    },
  };
}

/** The walked pier's width, in Town pixels. */
const PIER = 352;
/**
 * The narrowest phone, in CSS pixels, whose walked pier keeps 44 px targets.
 * The pier fills its width less Town's 12 px phone insets (townViewport) and
 * the camera's 24 px settle margin (TownCamera.settleOn) on each side: at
 * 360 px a zoom of 288 / 352, about 0.82. @internal
 */
export const TOWN_PIER_PHONE_WIDTH = 360;
/**
 * A phone cell's least side, in Town pixels (townPierHits): 44 px at that
 * narrowest phone's zoom, 54 Town pixels. @internal
 */
export const PHONE_CELL = Math.ceil(
  44 / ((TOWN_PIER_PHONE_WIDTH - 2 * (12 + 24)) / PIER),
);
/** The root (board, slipway, crates) ends where the berths start. */
const ROOT = 128;
/** Each berth's column, in Town pixels. */
const BERTH_PITCH = 56;
/** The head (Worlds board, mast, lighthouse) starts past the last berth. */
const HEAD = ROOT + 3 * BERTH_PITCH;
/** Where the root's and head's top cells end. */
const SPLIT = 100;
/** Where the back row of berths' cells end and the front row's begin. */
const BACK_ROW = 128;
/** On a phone, where the checks' cell ends and the back row's begins. */
const CHECKS_ROW = 72;
/** Where the checks board ends: above the back row's mastheads. */
const CHECKS_TOP = DECK - 100;

/** Ship `index`'s berth (0: newest, front row by the slipway). */
export function townPierBerth(upper: TownBox, index: number) {
  const column = index % 3;
  const row = Math.floor(index / 3);
  const x0 = 130 + column * 56;
  const y1 = DECK - 4 - row * 48;
  return at(upper, x0, y1 - 42, x0 + 52, y1);
}

/** A ship's picture size, in Town pixels. */
export const TOWN_PIER_SHIP = { w: 52, h: 42 } as const;

/* ---------- art: four art pixels per Town pixel ---------- */

/** Paint in art pixels from the picture's top-left. */
export type TownPierArt = (
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
) => void;

/** A painter in art pixels on a layer painted in world pixels. */
export function townPierArt(
  context: CanvasRenderingContext2D,
  origin: { x: number; y: number },
): TownPierArt {
  return (colour, x, y, w, h) => {
    context.fillStyle = colour;
    context.fillRect(origin.x + x / D, origin.y + y / D, w / D, h / D);
  };
}

const SEA_FOAM = "#79b6df";
const SEA_SHADOW = "rgba(10,30,50,.35)";
const WOOD = "#9b6a3f";
const WOOD_LIGHT = "#c9925c";
const WOOD_DARK = "#6e4a2e";
const WOOD_EDGE = "#3b2414";
const SAIL = "#f3ecd8";
const SAIL_SHADE = "#d9cfb4";
const SAIL_DEEP = "#bfb393";
const CREAM = "#efe4c8";
const ANTIFOUL = "#7a2f2a";
const IRON = "#3a3f4a";
const IRON_LIGHT = "#6b7280";
const STONE = "#a9a29a";
const STONE_DARK = "#7c766d";
const GLASS = "#ffe39a";
const LIGHTHOUSE = "#f3ecdf";
const LIGHTHOUSE_RED = "#c94f4f";
const ROPE = "#c9a86a";
const ROOF = "#565b6b";
const DOOR = "#8c3b32";
const CRATE_WOOD = "#c8915a";
const CRATE_SLAT = "#a8743f";
const CRATE_LID = "#dcae7a";
const PRERELEASE = "#e3913a";
const TONES: Record<string, string> = {
  pass: "#5fbf5a",
  fail: "#d4252b",
  pending: "#ffd166",
  unknown: "#9aa3ad",
};

/** A Bresenham line of art pixels: rigging, stays, ropes. */
function rope(
  art: TownPierArt,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  colour: string,
  width = 1,
) {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    art(colour, x, y, width, width);
    if (x === x1 && y === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Planks over `w` by `h` art pixels, each a highlight, body and seam. */
function planks(art: TownPierArt, x: number, y: number, w: number, h: number) {
  art(WOOD, x, y, w, h);
  for (let row = 0; row < h; row += 8) {
    art(WOOD_LIGHT, x, y + row, w, 2);
    art(WOOD_DARK, x, y + row + 7, w, 1);
    // Butt joints, staggered by row, with their nail heads.
    for (let j = (row / 8) % 2 ? 20 : 52; j < w; j += 64) {
      art(WOOD_EDGE, x + j, y + row, 1, 7);
      art(IRON, x + j - 3, y + row + 3, 2, 2);
      art(IRON, x + j + 2, y + row + 3, 2, 2);
    }
  }
}

/** A post into the water with its shadow and the ripple round it. */
function post(art: TownPierArt, x: number, y: number, h: number) {
  art(WOOD_EDGE, x - 1, y, 10, h);
  art(WOOD_DARK, x, y, 8, h);
  art(WOOD, x + 1, y, 3, h);
  art(SEA_SHADOW, x - 2, y + h, 12, 3);
  art(SEA_FOAM, x - 4, y + h + 2, 4, 1);
  art(SEA_FOAM, x + 8, y + h + 2, 4, 1);
}

/** The pier's deck and posts along the whole walked pier. */
function deck(art: TownPierArt, w: number, top: number) {
  art(SEA_SHADOW, 0, top + 48, w, 8);
  for (let x = 12; x < w; x += 64) post(art, x, top + 46, 14);
  planks(art, 0, top, w, 40);
  art(WOOD_EDGE, 0, top + 40, w, 4);
  art(WOOD_DARK, 0, top + 44, w, 4);
  // The pier's head: a wider stage for the mast and the lighthouse.
  planks(art, 1176, top - 16, 232, 56);
  art(WOOD_EDGE, 1176, top - 16, 232, 2);
  art(WOOD_EDGE, 1176, top - 16, 2, 60);
  for (let x = 1188; x < 1400; x += 72) post(art, x, top + 46, 14);
}

/** The project's flag on its pole at the pier's root, and the root's stone. */
function flag(art: TownPierArt, colour: string, x: number, foot: number) {
  art(STONE_DARK, x - 6, foot - 10, 30, 10);
  art(STONE, x - 4, foot - 10, 26, 6);
  art(WOOD_EDGE, x, foot - 190, 6, 182);
  art(WOOD_LIGHT, x + 1, foot - 190, 2, 182);
  art("#e8d07a", x - 2, foot - 196, 10, 6);
  for (let r = 0; r < 44; r += 1) {
    const wave = Math.round(Math.sin(r / 7) * 3);
    const shade = r < 4 ? 0.25 : r > 39 ? -0.3 : 0;
    art(townShade(colour, shade), x + 6, foot - 188 + r + wave, 64, 1);
  }
  art(townShade(colour, -0.35), x + 6, foot - 188, 2, 44);
  art("#ffffff", x + 24, foot - 176, 24, 4);
}

/**
 * The slipway: rails down into the sea, a cradle, and the next release's
 * hull in frames, planked one strake per proven waiting pull request.
 */
function slipway(
  art: TownPierArt,
  colour: string,
  x: number,
  foot: number,
  planked: number,
) {
  // The rails and their sleepers, running down the stone ramp.
  art(STONE_DARK, x, foot - 12, 256, 12);
  art(STONE, x, foot - 12, 256, 4);
  for (let s = x + 6; s < x + 256; s += 20)
    art(WOOD_DARK, s, foot - 10, 10, 10);
  art(IRON_LIGHT, x, foot - 8, 256, 2);
  art(IRON, x, foot - 6, 256, 1);
  // The cradle.
  for (const c of [x + 40, x + 120, x + 200]) {
    art(WOOD_EDGE, c, foot - 40, 14, 28);
    art(WOOD_LIGHT, c + 2, foot - 40, 4, 28);
  }
  // The hull: the keel, its frames (ribs), then the strakes laid so far.
  const left = x + 16;
  const right = x + 240;
  const top = foot - 120;
  const rows = 78;
  art(WOOD_EDGE, left + 24, top + rows, right - left - 52, 6);
  for (let r = 0; r < rows; r += 1) {
    const t = r / (rows - 1);
    const x0 = left + Math.round(t * t * 26);
    const x1 = right - Math.round(t * t * 30);
    for (let f = x0 + 4; f < x1; f += 18) art(WOOD_DARK, f, top + r, 4, 1);
    art(WOOD_EDGE, x0, top + r, 3, 1);
    art(WOOD_EDGE, x1 - 3, top + r, 3, 1);
  }
  art(WOOD_EDGE, left, top - 4, right - left, 4);
  const strake = Math.floor(rows / TOWN_PIER_PLANKS);
  for (let p = 0; p < Math.min(planked, TOWN_PIER_PLANKS); p += 1) {
    // Strakes are laid from the keel up.
    for (let r = rows - (p + 1) * strake; r < rows - p * strake; r += 1) {
      const t = r / (rows - 1);
      const x0 = left + Math.round(t * t * 26) + 3;
      const x1 = right - Math.round(t * t * 30) - 3;
      const edge = r === rows - (p + 1) * strake;
      art(edge ? townShade(colour, 0.25) : colour, x0, top + r, x1 - x0, 1);
    }
    art(
      townShade(colour, -0.35),
      left + 8,
      top + rows - p * strake - 1,
      right - left - 16,
      1,
    );
  }
  // The scaffold at its stern and the derrick's rope.
  art(WOOD_DARK, x + 2, foot - 150, 6, 150);
  art(WOOD_DARK, x + 2, foot - 150, 60, 5);
  rope(art, x + 60, foot - 146, x + 60, top - 8, ROPE);
}

/** Crates on the quay, stacked two high, with a tarpaulin when none. */
function crates(art: TownPierArt, x: number, foot: number, count: number) {
  const slots = [
    [0, 0],
    [56, 0],
    [28, 1],
  ] as const;
  if (!count) {
    art(WOOD_DARK, x + 4, foot - 12, 104, 12);
    art("#5e6b5c", x + 10, foot - 30, 92, 20);
    art("#4c584b", x + 10, foot - 14, 92, 4);
    return;
  }
  slots.slice(0, Math.min(3, count)).forEach(([dx, row]) => {
    const cx = x + dx;
    const cy = foot - 48 - row * 46;
    art(SEA_SHADOW, cx + 4, cy + 44, 48, 4);
    art(WOOD_EDGE, cx, cy, 52, 46);
    art(CRATE_WOOD, cx + 2, cy + 2, 48, 42);
    art(CRATE_LID, cx + 2, cy + 2, 48, 6);
    for (let s = cy + 14; s < cy + 44; s += 10)
      art(CRATE_SLAT, cx + 2, s, 48, 2);
    rope(art, cx + 3, cy + 8, cx + 48, cy + 42, CRATE_SLAT, 2);
    // Its state light: a green lamp for an open pull request.
    art(WOOD_EDGE, cx + 38, cy + 10, 10, 10);
    art(TONES.pass!, cx + 40, cy + 12, 6, 6);
  });
}

/** The Worlds board: a small notice board with a lit dot per running World. */
function worldsBoard(
  art: TownPierArt,
  x: number,
  foot: number,
  fresh: number,
  stale: number,
) {
  art(WOOD_EDGE, x + 8, foot - 40, 6, 40);
  art(WOOD_EDGE, x + 58, foot - 40, 6, 40);
  art(WOOD_EDGE, x, foot - 120, 72, 82);
  art("#1d2440", x + 4, foot - 116, 64, 74);
  art("#2a3358", x + 4, foot - 116, 64, 4);
  const dots = [
    ...Array<string>(fresh).fill(TONES.pass!),
    ...Array<string>(stale).fill(TONES.unknown!),
  ].slice(0, 6);
  dots.forEach((tone, i) => {
    const dx = x + 12 + (i % 3) * 18;
    const dy = foot - 104 + Math.floor(i / 3) * 24;
    art(tone, dx, dy, 12, 12);
    art(townShade(tone, 0.3), dx, dy, 12, 3);
    art(CREAM, dx - 2, dy + 16, 16, 2);
  });
}

/** The signal mast: one lamp per workflow run on main's head. */
function signalMast(
  art: TownPierArt,
  x: number,
  foot: number,
  lamps: readonly string[],
) {
  art(WOOD_EDGE, x + 10, foot - 320, 10, 320);
  art(WOOD_LIGHT, x + 12, foot - 320, 3, 320);
  art(IRON, x - 2, foot - 324, 34, 6);
  lamps.slice(0, TOWN_PIER_LAMPS).forEach((tone, i) => {
    const y = foot - 300 + i * 64;
    art(WOOD_DARK, x + 2, y + 8, 28, 4);
    art(IRON, x + 18, y - 6, 14, 18);
    art(tone, x + 20, y - 4, 10, 14);
    art(townShade(tone, 0.35), x + 20, y - 4, 10, 3);
  });
  rope(art, x + 15, foot - 316, x - 30, foot - 4, ROPE);
}

/** The lighthouse at the pier's head; its lamp is lit in the DOM. */
function lighthouse(art: TownPierArt, x: number, foot: number) {
  const w = 112;
  const h = 368;
  art(STONE_DARK, x - 4, foot - 20, w + 8, 20);
  art(STONE, x - 4, foot - 20, w + 8, 6);
  for (let r = 0; r < h - 96; r += 1) {
    const t = r / (h - 96);
    const inset = Math.round(14 - t * 14);
    const y = foot - 20 - r;
    const band = Math.floor(r / 56) % 2 === 1;
    const body = band ? LIGHTHOUSE_RED : LIGHTHOUSE;
    art(townShade(body, -0.25), x + inset, y, 8, 1);
    art(body, x + inset + 8, y, w - 2 * inset - 22, 1);
    art(townShade(body, 0.18), x + w - inset - 14, y, 6, 1);
  }
  const top = foot - h;
  // The gallery, the lamp room's glass and its cap.
  art(IRON, x - 6, top + 76, w + 12, 8);
  for (let g = x - 4; g < x + w + 4; g += 10)
    art(IRON_LIGHT, g, top + 64, 2, 12);
  art(IRON, x + 16, top + 20, w - 32, 56);
  art("#1b2030", x + 22, top + 26, w - 44, 44);
  art(GLASS, x + 26, top + 30, 10, 36);
  art(IRON, x + 8, top + 12, w - 16, 10);
  art(ROOF, x + 20, top, w - 40, 14);
  art(IRON, x + w / 2 - 3, top - 10, 6, 12);
  // The door at its foot.
  art(DOOR, x + 42, foot - 72, 28, 52);
  art(townShade(DOOR, 0.2), x + 42, foot - 72, 28, 4);
}

export type TownPierPicture = {
  colour: string;
  /** Proven waiting pull requests: planks on the slipway's hull. */
  planks: number;
  /** The Warehouse's open pull requests in this repository. */
  crates: number;
  /** Each run's tone on the signal mast. */
  lamps: readonly string[];
  /** Running Worlds: fresh and stopped reporting. */
  worlds: { fresh: number; stale: number };
  stale: boolean;
};

/** The walked pier's close-up, `upper` its grown box in world pixels. */
export function paintTownPier(
  context: CanvasRenderingContext2D,
  upper: TownBox,
  picture: TownPierPicture,
) {
  const art = townPierArt(context, { x: upper.x0, y: upper.y0 });
  const w = (upper.x1 - upper.x0) * D;
  const h = (upper.y1 - upper.y0) * D;
  const foot = DECK * D;
  // No sea of its own: Town's sea, lit by its time of day and weather,
  // shows through between the pier's posts and hulls.
  deck(art, w, foot);
  flag(art, picture.colour, 24, foot);
  slipway(art, picture.colour, 128, foot, picture.planks);
  crates(art, 392, foot, picture.crates);
  worldsBoard(art, 1184, foot, picture.worlds.fresh, picture.worlds.stale);
  signalMast(
    art,
    1256,
    foot,
    picture.lamps.map((tone) => TONES[tone] ?? TONES.unknown!),
  );
  lighthouse(art, 1290, foot);
  // An out-of-date read: the whole pier fades, as its lane does in Town;
  // only what it painted, never the sea through it.
  if (picture.stale) {
    context.save();
    context.globalCompositeOperation = "source-atop";
    art("rgba(120,130,140,.38)", 0, 0, w, h);
    context.restore();
  }
}

/** The harbour master's hut on the promenade, at the harbour's first level. */
export function paintTownHarbourHut(
  context: CanvasRenderingContext2D,
  hut: TownBox,
) {
  const art = townPierArt(context, { x: hut.x0, y: hut.y0 });
  const w = (hut.x1 - hut.x0) * D;
  const h = (hut.y1 - hut.y0) * D;
  art("rgba(0,0,0,.25)", 8, h - 8, w - 8, 8);
  // Walls of weathered boards, a pitched roof and a lit window.
  art(WOOD_EDGE, 8, 40, w - 16, h - 48);
  for (let x = 10; x < w - 10; x += 10) {
    art("#6f8f8a", x, 42, 8, h - 52);
    art("#86a59f", x, 42, 2, h - 52);
  }
  for (let r = 0; r < 40; r += 1) {
    const inset = Math.max(0, 40 - r);
    art(
      r % 8 === 7 ? townShade(ROOF, -0.3) : ROOF,
      inset,
      r + 4,
      w - 2 * inset,
      1,
    );
  }
  art(townShade(ROOF, 0.25), 0, 42, w, 4);
  art(WOOD_EDGE, 20, 58, 36, 30);
  art(GLASS, 24, 62, 28, 22);
  art(WOOD_EDGE, 36, 62, 2, 22);
  art(DOOR, w - 52, 60, 30, h - 68);
  art(townShade(DOOR, 0.2), w - 52, 60, 30, 4);
  art(GLASS, w - 30, 88, 4, 4);
  // A signal flag on the gable.
  art(WOOD_EDGE, w / 2 - 2, 0, 4, 12);
  art("#d9644a", w / 2 + 2, 0, 16, 8);
}

/**
 * A released ship in close-up, TOWN_PIER_SHIP in size: a brig for a stable
 * release, a sloop for a prerelease (its hull orange). The body carries the
 * project's colour; `art` paints from the picture's top-left. `flying`: a
 * fresh World on this computer runs it, so a green pennant flies.
 */
export function paintTownPierShip(
  art: TownPierArt,
  kind: "stable" | "prerelease",
  colour: string,
  flying: boolean,
) {
  const W = TOWN_PIER_SHIP.w * D;
  const H = TOWN_PIER_SHIP.h * D;
  const water = H - 14;
  art(SEA_SHADOW, 12, water + 4, W - 24, 8);
  art(SEA_FOAM, 2, water + 8, 18, 2);
  art(SEA_FOAM, W - 22, water + 8, 18, 2);
  const body = kind === "stable" ? colour : PRERELEASE;
  const masts = kind === "stable" ? [70, 128] : [100];
  const top = kind === "stable" ? 10 : 22;
  const deckY = water - 40;
  for (const m of masts) {
    art(WOOD_EDGE, m, top, 6, deckY - top);
    art(WOOD, m + 1, top, 2, deckY - top);
  }
  // Stays and shrouds.
  rope(art, masts[0]!, top + 2, 8, deckY - 4, "#5b4535");
  rope(art, masts.at(-1)! + 5, top + 2, W - 6, deckY + 6, "#5b4535");
  if (kind === "stable") {
    for (const [m, yards] of [
      [70, [26, 72]],
      [128, [38, 80]],
    ] as const) {
      for (const [index, y] of yards.entries()) {
        const half = index === 0 ? 30 : 38;
        const tall = index === 0 ? 38 : 44;
        art(WOOD_DARK, m - half - 2, y - 4, 2 * half + 10, 4);
        for (let r = 0; r < tall; r += 1) {
          const belly = r > 2 && r < tall - 3 ? 3 : 0;
          const shade =
            r === tall - 1 ? SAIL_DEEP : r > tall - 5 ? SAIL_SHADE : SAIL;
          art(shade, m - half - belly, y + r, 2 * (half + belly) + 6, 1);
        }
        for (let s = m - half + 10; s < m + half; s += 14)
          art(SAIL_SHADE, s, y + 2, 2, tall - 4);
      }
    }
    // The jib to the bowsprit.
    for (let r = 0; r < 70; r += 1) {
      const span = Math.round((r / 70) * 44);
      art(r > 66 ? SAIL_SHADE : SAIL, 138, 40 + r, span, 1);
    }
  } else {
    // A gaff mainsail banded in the project's colour, and a jib.
    for (let r = 0; r < 96; r += 1) {
      const span = Math.max(2, Math.round((r / 96) * 76));
      const band = r >= 58 && r < 68;
      art(
        band ? colour : r > 92 ? SAIL_SHADE : SAIL,
        98 - span,
        28 + r,
        span,
        1,
      );
    }
    for (let r = 0; r < 88; r += 1) {
      const span = Math.round((r / 88) * 64);
      art(r > 84 ? SAIL_SHADE : SAIL, 108, 34 + r, span, 1);
    }
  }
  // The bowsprit.
  for (let i = 0; i < 26; i += 1)
    art(WOOD_DARK, W - 46 + i, deckY + 6 - Math.floor(i / 2), 4, 3);
  // The hull: rail, cream band, the project's colour, then antifouling.
  const rows = water - deckY + 10;
  for (let r = 0; r < rows; r += 1) {
    const t = r / (rows - 1);
    const x0 = 8 + Math.round(t * t * 22);
    const x1 = W - 20 - Math.round(t * 34);
    const fill =
      r < 4
        ? WOOD_LIGHT
        : r < 8
          ? WOOD_DARK
          : r < 18
            ? r < 10
              ? "#fbf3dc"
              : CREAM
            : r >= rows - 10
              ? r >= rows - 3
                ? townShade(ANTIFOUL, -0.35)
                : ANTIFOUL
              : townShade(body, 0.15 - t * 0.35);
    art(fill, x0, deckY + r, x1 - x0, 1);
    art(townShade(fill, 0.22), x1 - 6, deckY + r, 6, 1);
    art(townShade(fill, -0.25), x0, deckY + r, 4, 1);
  }
  // Gun ports along the coloured strake, and the stern windows.
  for (let x = 40; x < W - 60; x += 26) {
    art("#2b2f3a", x, deckY + 22, 8, 8);
    art("#8fb6d6", x, deckY + 22, 4, 3);
  }
  art(GLASS, 16, deckY + 10, 10, 6);
  // The project's pennant at the masthead.
  const m = masts[0]!;
  art(colour, m + 6, top - 6, 28, 6);
  art(townShade(colour, 0.25), m + 6, top - 6, 28, 2);
  art(colour, m + 34, top - 6, 8, 3);
  if (flying) {
    const last = masts.at(-1)!;
    for (let r = 0; r < 10; r += 1)
      art(TONES.pass!, last + 6, top + 2 + r, 30 - r * 3, 1);
  }
}
