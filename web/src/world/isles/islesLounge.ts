import {
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
} from "three";
import { ISLES_HOME_TOWN, type IslandLayout } from "../spatial/islands";
import { ISLES_PALETTE } from "./islesPalette";
import { box, part } from "./islesParts";
import { ISLES_GROUND, type IslesSpot } from "./islesPlaces";

/*
 * The lounge (World's equivalent of the prototype's bar), where quiet
 * agents rest: in each island's centre (owner try 6, item 1), not on the
 * beach. The home island's is its Town centre, the square with the
 * fountain: its café stools, its benches and the fountain's rim first,
 * then standing round the square's edge. Every other island keeps its
 * middle cell for a garden (spatial/islands.ts): a tree in a paved round,
 * four benches about it, then standing round its edge. Pure.
 */

/**
 * The square's furniture, in the prototype's units from its centre: its
 * café tables (`tables('studio', …)`, their stools this far out, islesCafeStools),
 * its benches' angles and ring, the fountain's basin and the café, drawn
 * by islesCivicArt.ts. The lounge seats World's quiet agents on them.
 */
export const ISLES_SQUARE = {
  radius: 5.4,
  tables: [
    [-2.9, 3],
    [2.9, 3],
    [3.5, -1.8],
    [-3.9, 0.8],
  ],
  stool: 0.72,
  benches: [90, 270],
  benchRing: 4.3,
  basin: 1.55,
  cafe: { x: -3.5, z: -3.1 },
} as const;

/**
 * A café table's two stools, in the prototype's units from the square's
 * centre: side by side on its far side from the fountain, facing it across
 * the table (owner try 6, item 11), `face` the way they face.
 */
export function islesCafeStools(x: number, z: number) {
  const out = Math.hypot(x, z) || 1;
  const u = { x: x / out, z: z / out };
  const face = Math.atan2(-u.z, -u.x);
  return [-0.36, 0.36].map((t) => ({
    x: x + u.x * ISLES_SQUARE.stool - u.z * t,
    z: z + u.z * ISLES_SQUARE.stool + u.x * t,
    face,
  }));
}
/** A lounge spot: where its figure is, and whether it sits there. */
export type IslesLoungeSeat = { spot: IslesSpot; seated: boolean };

/** The prototype's units at our half scale (islesCivicArt.ts). */
const S = 0.5;
/** The square's paving stands this far above the island's ground. */
const PAVED = 0.045;
/**
 * A beach bench's top above its figure's spot (islesGeometry.ts), which a
 * seated figure's hip and lift are drawn for: a seat `top` metres high puts
 * its figure this much lower or higher.
 */
const BENCH_TOP = 0.28;
/** Seats' tops, in metres: a café stool, a bench, the fountain's rim. */
const STOOL_TOP = 0.15;
const SQUARE_BENCH_TOP = 0.25;
const RIM_TOP = 0.275;
/** Two to a bench, this far either side of its middle. */
const BENCH_SEAT = 0.2;
/** The fountain's rim seats eight. */
const RIM_SEATS = 8;
/** Standing round the edge: this far in from it, this far apart. */
const EDGE_IN = 0.3;
const STAND_GAP = 0.55;
/** Clear of any seat, the café and a bench by this, in metres. */
const STAND_CLEAR = 0.45;
const CAFE_CLEAR = 1;
/** In the garden, standing clear of a bench's seat by this, in metres. */
const GARDEN_CLEAR = 0.3;

/**
 * Another island's garden, in metres from its middle: a paved round this
 * wide, a tree in it, four benches this far out, each this long.
 * @internal Exported for its tests.
 */
export const ISLES_GARDEN = {
  radius: 1.5,
  benchRing: 1.05,
  benchLength: 0.8,
  benches: [45, 135, 225, 315],
} as const;

/**
 * @internal Exported for its tests.
 * An island's lounge middle, island-relative.
 */
export function islesLoungeCentre(island: IslandLayout) {
  if (!island.home) return { x: 0, z: 0 };
  const square = ISLES_HOME_TOWN["town-centre"];
  return { x: square.x, z: square.z };
}

const seat = (
  x: number,
  z: number,
  face: number,
  top: number,
): IslesLoungeSeat => ({
  spot: { x, y: ISLES_GROUND + PAVED + top - BENCH_TOP, z, face },
  seated: true,
});

/** Two seats on a bench at `angle` (degrees) `ring` metres out, facing in (owner try 6, item 11). */
function benchSeats(ring: number, degrees: number, top: number) {
  const angle = (degrees * Math.PI) / 180;
  const along = { x: -Math.sin(angle), z: Math.cos(angle) };
  return [-BENCH_SEAT, BENCH_SEAT].map((t) =>
    seat(
      Math.cos(angle) * ring + along.x * t,
      Math.sin(angle) * ring + along.z * t,
      angle + Math.PI,
      top,
    ),
  );
}

/** Standing round a round `radius` wide, facing in, clear of `taken`. */
function standing(
  radius: number,
  taken: readonly { x: number; z: number; r: number }[],
): IslesLoungeSeat[] {
  const r = radius - EDGE_IN;
  const count = Math.floor((2 * Math.PI * r) / STAND_GAP);
  const out: IslesLoungeSeat[] = [];
  for (let n = 0; n < count; n++) {
    const angle = (n / count) * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (taken.some((one) => Math.hypot(one.x - x, one.z - z) < one.r)) continue;
    out.push({
      spot: { x, y: ISLES_GROUND + PAVED, z, face: angle + Math.PI },
      seated: false,
    });
  }
  return out;
}

/** The home square's spots, from its middle, in the order they fill. */
function squareSeats(): IslesLoungeSeat[] {
  const stools = ISLES_SQUARE.tables.flatMap(([tx, tz]) =>
    islesCafeStools(tx, tz).map((one) =>
      seat(one.x * S, one.z * S, one.face, STOOL_TOP),
    ),
  );
  const benches = ISLES_SQUARE.benches.flatMap((degrees) =>
    benchSeats(ISLES_SQUARE.benchRing * S, degrees, SQUARE_BENCH_TOP),
  );
  const rim = Array.from({ length: RIM_SEATS }, (_, n) => {
    const angle = ((n + 0.5) / RIM_SEATS) * Math.PI * 2;
    const r = ISLES_SQUARE.basin * S + 0.08;
    return seat(Math.cos(angle) * r, Math.sin(angle) * r, angle, RIM_TOP);
  });
  const seats = [...stools, ...benches, ...rim];
  const taken = [
    ...seats.map(({ spot }) => ({ x: spot.x, z: spot.z, r: STAND_CLEAR })),
    ...ISLES_SQUARE.tables.map(([tx, tz]) => ({
      x: tx * S,
      z: tz * S,
      r: STAND_CLEAR,
    })),
    { x: ISLES_SQUARE.cafe.x * S, z: ISLES_SQUARE.cafe.z * S, r: CAFE_CLEAR },
  ];
  return [...seats, ...standing(ISLES_SQUARE.radius * S, taken)];
}

/** Another island's garden's spots, from its middle, in the order they fill. */
function gardenSeats(): IslesLoungeSeat[] {
  const seats = ISLES_GARDEN.benches.flatMap((degrees) =>
    benchSeats(ISLES_GARDEN.benchRing, degrees, SQUARE_BENCH_TOP),
  );
  // Standing between the benches on the paving's edge, clear of the
  // streets round the garden's cell, where the bus drives (owner try 6,
  // item 13).
  return [
    ...seats,
    ...standing(
      ISLES_GARDEN.radius + 0.1,
      seats.map(({ spot }) => ({ x: spot.x, z: spot.z, r: GARDEN_CLEAR })),
    ),
  ];
}

let square: IslesLoungeSeat[] | null = null;
let garden: IslesLoungeSeat[] | null = null;

/**
 * Lounge spot `spot` on `island`, island-relative: a seat while they last,
 * then a place to stand, then round again.
 */
export function islesLoungeSeat(
  island: IslandLayout,
  spot: number,
): IslesLoungeSeat {
  const seats = island.home
    ? (square ??= squareSeats())
    : (garden ??= gardenSeats());
  const centre = islesLoungeCentre(island);
  const one = seats[spot % seats.length]!;
  return {
    spot: { ...one.spot, x: one.spot.x + centre.x, z: one.spot.z + centre.z },
    seated: one.seated,
  };
}

/** Another island's garden: its paving, tree and benches (the home island's square is its Town centre). */
export function islesGardenParts(
  island: IslandLayout,
  grey: boolean,
): BufferGeometry[] {
  if (island.home) return [];
  const y = ISLES_GROUND;
  const parts = [
    part(
      new CylinderGeometry(ISLES_GARDEN.radius, ISLES_GARDEN.radius, 0.09, 24),
      ISLES_PALETTE.pad,
      0,
      y + PAVED / 2,
      0,
      grey,
    ),
    part(
      new CylinderGeometry(0.08, 0.11, 0.7, 6),
      "#6b4f37",
      0,
      y + 0.35,
      0,
      grey,
    ),
    part(new IcosahedronGeometry(0.5, 0), "#5f8f4e", 0, y + 0.95, 0, grey),
    part(new ConeGeometry(0.3, 0.12, 8), "#6f9d5c", 0, y + 0.06, 0, grey),
  ];
  for (const degrees of ISLES_GARDEN.benches) {
    const angle = (degrees * Math.PI) / 180;
    const x = Math.cos(angle) * ISLES_GARDEN.benchRing;
    const z = Math.sin(angle) * ISLES_GARDEN.benchRing;
    // Along the round, facing the tree (owner try 6, item 11).
    const turn = Math.PI / 2 - angle;
    parts.push(
      part(
        box(ISLES_GARDEN.benchLength, 0.06, 0.26),
        ISLES_PALETTE.bench,
        x,
        y + SQUARE_BENCH_TOP - 0.03,
        z,
        grey,
        turn,
      ),
      part(
        box(ISLES_GARDEN.benchLength, 0.2, 0.05),
        ISLES_PALETTE.bench,
        x + Math.cos(angle) * 0.13,
        y + SQUARE_BENCH_TOP + 0.08,
        z + Math.sin(angle) * 0.13,
        grey,
        turn,
      ),
    );
  }
  return parts;
}
