/**
 * Apartments' inside (openspec town-apartments-blocks D1–D5, D9): where the
 * lobby, the harness blocks, their floors and flats lie inside the building,
 * and how they are painted, at TOWN_IN_PLACE_DENSITY art pixels per Town
 * pixel (style guide "Town art at every zoom"). The exterior stays as
 * townApartmentsPaint.ts draws it.
 *
 * Pure geometry and painting: which residents a floor shows comes from the
 * service (shared/apartmentBlocks.ts); TownApartmentsInPlace.tsx describes
 * the place with these boxes and pictures.
 */

import { APARTMENT_DAYS_PER_PAGE } from "../../../../shared/apartmentBlocks";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlaceBox";
import { townCloseupFrame } from "./townCloseup";
import type { TownLook } from "../spatial/look";
import { TOWN_TILE as T, type TownPoint } from "./townLayout";

/** A block's plate row, in Town pixels. */
const PLATE = 12;
/**
 * One floor: its day plate strip and its flats.
 * @internal
 */
export const TOWN_APARTMENTS_FLOOR = 30;
/** The lobby along the ground floor. */
const LOBBY = 24;
/** The narrowest flat that holds a sleeper and its bed. */
const FLAT_MIN = 30;
/** Flats on one floor at most. */
const FLATS_MAX = 3;
/** Blocks side by side on a wide screen; more are reached by the chooser. */
export const TOWN_APARTMENTS_BLOCKS_WIDE = 4;
/** A sleeper's frame (80 × 56 art pixels) in Town pixels. */
const SLEEPER = { w: 20, h: 14 } as const;
/** A standing close-up frame (56 × 80 art pixels) in Town pixels. */
export const TOWN_APARTMENTS_WALKER = { w: 14, h: 20 } as const;

/** Apartments' shape over its building's box, with its door. */
export function townApartmentsShape(
  box: TownBox,
  door: TownPoint,
): TownInPlaceShape {
  return {
    box,
    // The roof row stays; the storeys below it fade to the inside.
    wall: { ...box, y0: box.y0 + T },
    keep: null,
    rise: PLATE + APARTMENT_DAYS_PER_PAGE * TOWN_APARTMENTS_FLOOR,
    artPixel: 1 / D,
    door,
  };
}

/** One floor: its plate strip, and its flats from left to right. */
export type TownApartmentsFloorBox = {
  box: TownBox;
  /** The plate strip along its top: its day, count and how many more. */
  plate: TownBox;
  flats: TownBox[];
};

export type TownApartmentsBlockBox = {
  box: TownBox;
  /** The block's name plate along its top. */
  plate: TownBox;
  /** Today, then yesterday: bottom up. */
  floors: TownApartmentsFloorBox[];
};

export type TownApartmentsLobbyBox = {
  box: TownBox;
  concierge: TownBox;
  board: TownBox;
};

/**
 * How many flats a floor `width` Town pixels wide holds.
 * @internal
 */
export function townApartmentsFlats(width: number) {
  return Math.max(1, Math.min(FLATS_MAX, Math.floor(width / FLAT_MIN)));
}

/** The lobby along the ground floor, the door in its middle. */
export function townApartmentsLobby(
  wall: TownBox,
  door: TownPoint,
): TownApartmentsLobbyBox {
  const box = { x0: wall.x0, y0: wall.y1 - LOBBY, x1: wall.x1, y1: wall.y1 };
  return {
    box,
    concierge: {
      x0: Math.max(box.x0 + 2, door.x - 40),
      y0: box.y0 + 6,
      x1: door.x - 12,
      y1: box.y1,
    },
    board: {
      x0: door.x + 12,
      y0: box.y0 + 6,
      x1: Math.min(box.x1 - 2, door.x + 40),
      y1: box.y1,
    },
  };
}

function floorBox(
  x0: number,
  x1: number,
  y1: number,
  flats: number,
): TownApartmentsFloorBox {
  const y0 = y1 - TOWN_APARTMENTS_FLOOR;
  const w = (x1 - x0) / flats;
  return {
    box: { x0, y0, x1, y1 },
    plate: { x0: x0 + 1, y0: y0 + 1, x1: x1 - 1, y1: y0 + 8 },
    flats: Array.from({ length: flats }, (_, index) => ({
      x0: x0 + index * w + 2,
      y0: y0 + 14,
      x1: x0 + (index + 1) * w - 2,
      y1,
    })),
  };
}

/** `count` blocks side by side above the lobby, each with two floors. */
export function townApartmentsBlocks(
  wall: TownBox,
  count: number,
): { blocks: TownApartmentsBlockBox[]; flats: number } {
  const n = Math.max(1, count);
  const w = (wall.x1 - wall.x0) / n;
  const flats = townApartmentsFlats(w);
  const bottom = wall.y1 - LOBBY;
  const blocks = Array.from({ length: count }, (_, index) => {
    const x0 = wall.x0 + index * w;
    const x1 = x0 + w;
    return {
      box: { x0, y0: wall.y0, x1, y1: bottom },
      plate: { x0, y0: wall.y0, x1, y1: wall.y0 + PLATE },
      floors: [0, 1].map((at) =>
        floorBox(x0, x1, bottom - at * TOWN_APARTMENTS_FLOOR, flats),
      ),
    };
  });
  return { blocks, flats };
}

/** The second level: one block's days, newest nearest the ground. */
export function townApartmentsUpper(
  upper: TownBox,
  days: number,
): {
  plate: TownBox;
  directory: TownBox;
  floors: TownApartmentsFloorBox[];
  flats: number;
} {
  const flats = townApartmentsFlats(upper.x1 - upper.x0);
  return {
    plate: { x0: upper.x0, y0: upper.y0, x1: upper.x1, y1: upper.y0 + PLATE },
    directory: {
      x0: upper.x0 + 1,
      y0: upper.y0 + 1,
      x1: upper.x1 - 1,
      y1: upper.y0 + PLATE - 1,
    },
    floors: Array.from({ length: days }, (_, at) =>
      floorBox(
        upper.x0,
        upper.x1,
        upper.y1 - at * TOWN_APARTMENTS_FLOOR,
        flats,
      ),
    ),
    flats,
  };
}

/** A sleeper in a flat: its look and its blanket's colour. */
export type TownApartmentsSleeper = { look: TownLook; blanket: string };

/** The plain tile's blanket, for a resident with no kept colour. */
export const TOWN_APARTMENTS_BLANKET = "#8a8f9c";

const WALLS = ["#6e5a4a", "#5d6b58", "#5a5f74", "#6f5a68"] as const;

type Paint = (
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
) => void;

/** Rectangles in Town pixels, snapped to whole art pixels. */
function painter(context: CanvasRenderingContext2D): Paint {
  return (colour, x, y, w, h) => {
    context.fillStyle = colour;
    const snap = (v: number) => Math.round(v * D) / D;
    context.fillRect(snap(x), snap(y), snap(w), snap(h));
  };
}

/** One floor's flats: beds, sleepers asleep, empty flats made up and dark. */
function paintFloor(
  paint: Paint,
  context: CanvasRenderingContext2D,
  floor: TownApartmentsFloorBox,
  sleepers: readonly (TownApartmentsSleeper | null)[],
  wall: string,
) {
  const { box } = floor;
  paint(wall, box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  // The plate strip and the slab under the floor.
  paint("#2c2420", box.x0, box.y0, box.x1 - box.x0, 1);
  paint("#3b302a", box.x0, box.y0 + 1, box.x1 - box.x0, 7.5);
  paint("#2a211c", box.x0, box.y1 - 1.5, box.x1 - box.x0, 1.5);
  floor.flats.forEach((flat, index) => {
    const sleeper = sleepers[index] ?? null;
    const w = flat.x1 - flat.x0;
    const cx = (flat.x0 + flat.x1) / 2;
    // A window and its frame above the bed.
    paint("#2b2f3a", cx - 4, flat.y0 - 4.5, 8, 4);
    paint(sleeper ? "#f2d79a" : "#3c4250", cx - 3.5, flat.y0 - 4, 7, 3);
    // Partitions between flats.
    paint("#4a3c33", flat.x1 + 1.5, flat.y0 - 5, 1, flat.y1 - flat.y0 + 4);
    // The bed: frame, mattress, pillow.
    const bedX = cx - 12;
    const bedY = flat.y1 - 7;
    paint("#5b3a24", bedX, bedY + 3, 24, 3.5);
    paint("#5b3a24", bedX, bedY - 2, 1.5, 8.5);
    paint("#5b3a24", bedX + 22.5, bedY + 0.5, 1.5, 6);
    paint("#e8e2d2", bedX + 1.5, bedY + 1.5, 21, 2);
    if (!sleeper) {
      // Made up and dark: a folded blanket, the lamp off.
      paint("#9aa0ad", bedX + 8, bedY - 0.5, 14, 2.5);
      paint("#e9e4d8", bedX + 2, bedY - 0.5, 5, 2);
      paint("rgba(0,0,0,0.45)", flat.x0 - 2, flat.y0 - 5, w + 4, 20);
      return;
    }
    // The sleeper under its blanket (townCloseup's sleep pose).
    const frame = townCloseupFrame(sleeper.look, "down", 0, "sleep", false, {
      blanket: sleeper.blanket,
    });
    context.drawImage(
      frame,
      cx - SLEEPER.w / 2,
      bedY - SLEEPER.h + 3.5,
      SLEEPER.w,
      SLEEPER.h,
    );
  });
}

/** The lobby: tiles, the concierge at its desk, the resident board. */
export function paintTownApartmentsLobby(
  context: CanvasRenderingContext2D,
  lobby: TownApartmentsLobbyBox,
  door: TownPoint,
  concierge: TownLook,
) {
  const paint = painter(context);
  const { box } = lobby;
  paint("#7a6650", box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  for (let x = box.x0; x < box.x1; x += 4)
    for (let y = box.y0 + 12; y < box.y1; y += 4)
      paint((x + y) % 8 ? "#c9b48e" : "#b59f78", x, y, 4, 4);
  paint("#3a2e24", box.x0, box.y0, box.x1 - box.x0, 1.5);
  // The doorway, lit.
  paint("#f2d79a", door.x - 6, box.y0 + 4, 12, box.y1 - box.y0 - 4);
  // The concierge behind the desk.
  const c = lobby.concierge;
  const frame = townCloseupFrame(concierge, "down", 0, "stand", false);
  context.drawImage(frame, (c.x0 + c.x1) / 2 - 7, c.y0 - 2, 14, 20);
  paint("#6b4a2a", c.x0, c.y1 - 9, c.x1 - c.x0, 9);
  paint("#8a6420", c.x0, c.y1 - 9, c.x1 - c.x0, 1.5);
  paint("#ffd166", c.x1 - 6, c.y1 - 12, 3, 3);
  // The resident board: a cork board of little cards.
  const b = lobby.board;
  paint("#5b3a24", b.x0, b.y0, b.x1 - b.x0, 12);
  paint("#b88a5a", b.x0 + 1, b.y0 + 1, b.x1 - b.x0 - 2, 10);
  for (let x = b.x0 + 2.5; x < b.x1 - 4; x += 4.5)
    for (const y of [b.y0 + 2.5, b.y0 + 6.5]) paint("#f3ecd8", x, y, 3, 2.5);
}

/** A block's picture: its plate and its floors with their sleepers. */
export function paintTownApartmentsBlock(
  context: CanvasRenderingContext2D,
  block: Pick<TownApartmentsBlockBox, "plate" | "floors">,
  floors: readonly (readonly (TownApartmentsSleeper | null)[])[],
  index: number,
  dim: boolean,
) {
  const paint = painter(context);
  const wall = WALLS[index % WALLS.length]!;
  const { plate } = block;
  paint(
    "#2a211c",
    plate.x0,
    plate.y0,
    plate.x1 - plate.x0,
    plate.y1 - plate.y0,
  );
  paint(
    "#1d5a3a",
    plate.x0 + 2,
    plate.y0 + 2,
    plate.x1 - plate.x0 - 4,
    plate.y1 - plate.y0 - 4,
  );
  block.floors.forEach((floor, at) =>
    paintFloor(paint, context, floor, floors[at] ?? [], wall),
  );
  paint("#2a211c", plate.x1 - 0.5, plate.y0, 1, 200);
  if (dim) {
    const top = plate.y0;
    const bottom = Math.max(...block.floors.map((floor) => floor.box.y1));
    paint(
      "rgba(6,8,12,0.55)",
      plate.x0,
      top,
      plate.x1 - plate.x0,
      bottom - top,
    );
  }
}

/** A floor plate's day: "Today", "Yesterday" or "Fri 27 Nov". */
export function townApartmentsDayLabel(
  day: string,
  today: string,
  yesterday: string,
) {
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** A floor plate's text: its day, how many moved in, how many more. */
export function townApartmentsFloorText(
  label: string,
  count: number,
  shown: number,
) {
  const more = count - shown;
  return `${label} · ${count.toLocaleString("en-US")} moved in${more > 0 ? ` · +${more.toLocaleString("en-US")} more` : ""}`;
}

/** The walk out of a flat: its bed, the door's column, then the door. */
export function townApartmentsWalk(
  flat: TownBox,
  door: TownPoint,
): { from: TownPoint; turn: TownPoint; to: TownPoint } {
  const from = {
    x: (flat.x0 + flat.x1) / 2 - TOWN_APARTMENTS_WALKER.w / 2,
    y: flat.y1 - TOWN_APARTMENTS_WALKER.h,
  };
  return {
    from,
    turn: { x: door.x - TOWN_APARTMENTS_WALKER.w / 2, y: from.y },
    to: {
      x: door.x - TOWN_APARTMENTS_WALKER.w / 2,
      y: door.y - TOWN_APARTMENTS_WALKER.h,
    },
  };
}
