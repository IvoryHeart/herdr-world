import type { ApartmentResident } from "../../../../shared/apartments";
import type {
  ApartmentsControl,
  ApartmentsInPlace,
  ApartmentsSpot,
} from "../places/apartments/useApartmentsInPlace";
import { residentLook } from "../places/apartments/residentLook";
import { apartmentsBlockKey } from "../places/apartments/useApartmentsInPlace";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import type { TownInPlaceLevel } from "../spatial/inPlace";
import type {
  IslesInPlaceControl,
  IslesInPlacePlace,
  IslesRect,
} from "./islesPlaceController";
import type { IslesPiece } from "./islesInPlaceMeshes";

/**
 * Apartments opened in place in the World view (task 6.2): the shared place
 * (places/apartments/useApartmentsInPlace.tsx) drawn in 3D inside its
 * building. The ground floor is the lobby, the concierge left of the door
 * and the resident board right of it; above, one block per harness side by
 * side, two floors each (today, then yesterday), a bed per flat with its
 * resident asleep under a blanket in its colour. A block's plate grows the
 * building upward to its older floors, a floor per day under its directory.
 */

/** Blocks side by side on the first level (Town's TOWN_APARTMENTS_BLOCKS_WIDE). */
export const ISLES_APARTMENTS_WIDE = 4;
/** The narrowest flat, in metres. */
const FLAT_MIN = 0.5;
const FLATS_MAX = 6;
const LOBBY = 0.55;
/** Room left above a block's plate, under the roof. */
const HEADROOM = 0.15;
const PLATE = 0.1;
/** The second level: a floor per day under the directory's plate. */
const UPPER_FLOOR = 0.5;
const UPPER_FLOORS = 3;
const DIRECTORY = 0.22;
const BLANKET = "#8a8f9c";
/** The prototype's sandstone, as the block outside (islesCivicArt.ts). */
const WALLS = 0xe6d6b4;
const WOOD = 0x7a5536;
const FLOOR_WOOD = 0xb98a5e;
const TRIM = 0xf3ead6;
const LINEN = 0xf4f0e6;
const MADE = 0xe7e1d4;
const GLASS = 0x9fc3d8;
const LEAF = 0x5a9a52;
const POT = 0xb2643a;
const BLOCK_COLOURS = [0xc9a27a, 0x9fb7c9, 0xb9c99f, 0xc99fb8, 0xc9c19f];

/** Flats on a floor `width` metres wide. */
function islesApartmentsFlats(width: number) {
  return Math.max(1, Math.min(FLATS_MAX, Math.floor(width / FLAT_MIN)));
}

type Building = { w: number; h: number; d: number };

/**
 * A block's floor height: its two floors share the building's height above
 * the lobby, under the plate (0.7 m in a 2.2 m building).
 */
const floorOf = (building: Building) =>
  (building.h - LOBBY - PLATE - HEADROOM) / 2;

/** Where each spot stands, in the building's own metres (front at +z). */
function layout(building: Building, blocks: number, rise: number) {
  const { w, h } = building;
  const storey = floorOf(building);
  const n = Math.max(1, blocks);
  const bw = w / n;
  const flats = islesApartmentsFlats(bw);
  const upperFlats = islesApartmentsFlats(w);
  const box = (x: number, y: number, bw_: number, bh: number) => ({
    x,
    y,
    w: bw_,
    h: bh,
  });
  const floorBox = (level: TownInPlaceLevel, block: number, floor: number) =>
    level === 1
      ? box(
          -w / 2 + bw * (block + 0.5),
          LOBBY + storey * (floor + 0.5),
          bw,
          storey,
        )
      : box(0, h + UPPER_FLOOR * (floor + 0.5), w, UPPER_FLOOR);
  const spot = (at: ApartmentsSpot) => {
    switch (at.at) {
      case "concierge":
        return box(-w / 4, LOBBY / 2, w / 3, LOBBY);
      case "board":
        return box(w / 4, LOBBY / 2, w / 3, LOBBY);
      case "blocks":
        return box(0, LOBBY + storey, w, storey * 2);
      case "directory":
        return box(0, h + rise - DIRECTORY / 2 - 0.04, w, DIRECTORY);
      case "plate":
        return box(
          -w / 2 + bw * (at.block + 0.5),
          LOBBY + storey * 2 + PLATE / 2,
          bw,
          PLATE,
        );
      default: {
        const f = floorBox(at.level, at.block, at.floor);
        if (at.at === "day")
          return box(f.x, f.y + f.h / 2 - PLATE / 2, f.w, PLATE);
        if (at.at !== "flat") return f;
        const count = at.level === 1 ? flats : upperFlats;
        const fw = f.w / count;
        return box(
          f.x - f.w / 2 + fw * (at.flat + 0.5),
          f.y - PLATE / 2,
          fw,
          f.h - PLATE,
        );
      }
    }
  };
  return { flats, upperFlats, spot };
}

/**
 * A bed: its frame and headboard, the linen and a pillow; an empty one
 * (`made`) has its blanket folded at its foot, as the prototype's
 * "nobody moved in" flats do.
 */
function madeBed(
  at: { x: number; w: number },
  floorY: number,
  d: number,
  made: boolean,
): IslesPiece[] {
  const bw = Math.min(0.32, at.w * 0.7);
  const z = d / 8;
  return [
    { x: at.x, y: floorY, z, w: bw, h: 0.08, d: 0.5, color: WOOD },
    { x: at.x, y: floorY, z: z - 0.27, w: bw, h: 0.2, d: 0.04, color: WOOD },
    {
      x: at.x,
      y: floorY + 0.08,
      z,
      w: bw * 0.92,
      h: 0.03,
      d: 0.46,
      color: LINEN,
    },
    {
      x: at.x,
      y: floorY + 0.11,
      z: z - 0.17,
      w: bw * 0.7,
      h: 0.035,
      d: 0.1,
      color: LINEN,
    },
    ...(made
      ? [
          {
            x: at.x,
            y: floorY + 0.11,
            z: z + 0.18,
            w: bw * 0.92,
            h: 0.04,
            d: 0.1,
            color: MADE,
          },
        ]
      : []),
  ];
}

/** A sleeper in its bed: the bed, the blanket in its colour, the head. */
function bed(
  resident: ApartmentResident,
  at: { x: number; y: number; w: number; h: number },
  floorY: number,
  d: number,
): IslesPiece[] {
  const look = residentLook(resident);
  const blanket =
    (resident.appearance?.color &&
      TERMINAL_COLOR_HEX[resident.appearance.color]) ||
    BLANKET;
  const bw = Math.min(0.32, at.w * 0.7);
  // Toward the front, under its flat's control.
  const z = d / 8;
  return [
    ...madeBed(at, floorY, d, false),
    {
      x: at.x,
      y: floorY + 0.08,
      z: z + 0.04,
      w: bw * 0.95,
      h: 0.05,
      d: 0.36,
      color: blanket,
    },
    {
      x: at.x,
      y: floorY + 0.11,
      z: z - 0.18,
      w: 0.09,
      h: 0.08,
      d: 0.09,
      color: look.skin,
    },
    {
      x: at.x,
      y: floorY + 0.19,
      z: z - 0.19,
      w: 0.1,
      h: 0.03,
      d: 0.1,
      color: look.hair,
    },
  ];
}

/**
 * The place as the World view's controller takes it: its building at
 * `at` (its floor's centre), `building` big, drawn open.
 */
export function islesApartmentsPlace(
  shared: ApartmentsInPlace,
  at: { x: number; y: number; z: number },
  building: Building,
): IslesInPlacePlace {
  const { w, h, d } = building;
  // As many floors as the service gave the block's page (at least three).
  const olderFloors = shared.older.block?.floors.length ?? 0;
  const rise =
    DIRECTORY + 0.1 + UPPER_FLOOR * Math.max(UPPER_FLOORS, olderFloors);
  const blocks = shared.lobby.blocks.length;
  const place = layout(building, blocks, rise);
  const front = d / 2 - 0.02;
  const rect = (local: {
    x: number;
    y: number;
    w: number;
    h: number;
  }): IslesRect => ({
    x: at.x + local.x,
    y: at.y + local.y,
    z: at.z + front,
    w: local.w,
    h: local.h,
  });
  const pin = (controls: readonly ApartmentsControl[]): IslesInPlaceControl[] =>
    controls.map(({ spot, ...control }) => ({
      ...control,
      rect: rect(place.spot(spot)),
    }));

  // The first level: the lobby, then each block's floors and beds.
  const inside: IslesPiece[] = [
    { x: 0, y: 0, z: 0, w: w - 0.14, h: 0.02, d: d - 0.14, color: 0x8b6b4a },
    // A rug before the door, and plants either side of it.
    { x: 0, y: 0.02, z: d / 6, w: 1.1, h: 0.01, d: 0.7, color: 0xb0553f },
    ...[-0.75, 0.75].flatMap((dx) => [
      { x: dx, y: 0, z: d / 2 - 0.3, w: 0.16, h: 0.14, d: 0.16, color: POT },
      {
        x: dx,
        y: 0.14,
        z: d / 2 - 0.3,
        w: 0.24,
        h: 0.22,
        d: 0.24,
        color: LEAF,
      },
    ]),
    // The concierge's desk and its bell, the concierge, and the board.
    { x: -w / 4, y: 0, z: d / 4, w: 0.6, h: 0.3, d: 0.25, color: WOOD },
    {
      x: -w / 4 + 0.18,
      y: 0.3,
      z: d / 4,
      w: 0.06,
      h: 0.04,
      d: 0.06,
      color: 0xc9a35a,
    },
    {
      x: -w / 4,
      y: 0,
      z: d / 4 - 0.22,
      w: 0.14,
      h: 0.42,
      d: 0.12,
      color: 0x31507a,
    },
    // The resident board: cork in a wooden frame.
    {
      x: w / 4,
      y: 0.1,
      z: -d / 2 + 0.09,
      w: 0.76,
      h: 0.42,
      d: 0.03,
      color: WOOD,
    },
    {
      x: w / 4,
      y: 0.13,
      z: -d / 2 + 0.11,
      w: 0.68,
      h: 0.34,
      d: 0.03,
      color: 0xb98a58,
    },
  ];
  shared.lobby.blocks.forEach((_block, index) => {
    const colour =
      BLOCK_COLOURS[(shared.lobby.start + index) % BLOCK_COLOURS.length]!;
    const dim =
      shared.grown !== null &&
      shared.grown !== apartmentsBlockKey(shared.lobby.blocks[index]!.harness);
    for (let floor = 0; floor < 2; floor++) {
      const f = place.spot({ at: "floor", level: 1, block: index, floor });
      const y = f.y - f.h / 2;
      // A wooden floor with the block's colour along its front, and a
      // cream balcony rail.
      inside.push(
        {
          x: f.x,
          y,
          z: 0,
          w: f.w - 0.04,
          h: 0.04,
          d: d - 0.14,
          color: dim ? 0x7a7a7a : FLOOR_WOOD,
        },
        {
          x: f.x,
          y,
          z: d / 2 - 0.1,
          w: f.w - 0.04,
          h: 0.05,
          d: 0.06,
          color: dim ? 0x7a7a7a : colour,
        },
        {
          x: f.x,
          y: y + 0.16,
          z: d / 2 - 0.09,
          w: f.w - 0.06,
          h: 0.03,
          d: 0.03,
          color: TRIM,
        },
      );
      const residents = shared.lobby.floors[index]?.[floor] ?? [];
      for (let flat = 0; flat < place.flats; flat++) {
        const spot = place.spot({
          at: "flat",
          level: 1,
          block: index,
          floor,
          flat,
        });
        const resident = residents[flat];
        // A window over each flat, and its bed: a sleeper, or made up.
        inside.push(
          {
            x: spot.x,
            y: y + f.h * 0.4,
            z: -d / 2 + 0.08,
            w: Math.min(0.22, spot.w * 0.6),
            h: f.h * 0.35,
            d: 0.02,
            color: GLASS,
          },
          ...(resident
            ? bed(resident, spot, y + 0.04, d)
            : madeBed(spot, y + 0.04, d, true)),
        );
      }
    }
    // The block's walls between its neighbours.
    if (index > 0) {
      const p = place.spot({ at: "plate", block: index });
      inside.push({
        x: p.x - p.w / 2,
        y: LOBBY,
        z: 0,
        w: 0.04,
        h: floorOf(building) * 2,
        d: d - 0.14,
        color: WALLS,
      });
    }
    const plate = place.spot({ at: "plate", block: index });
    inside.push({
      x: plate.x,
      y: plate.y - PLATE / 2,
      z: -d / 2 + 0.06,
      w: plate.w - 0.06,
      h: PLATE,
      d: 0.04,
      color: colour,
    });
  });

  // The second level: the older floors of the block it grew on.
  const upper: IslesPiece[] = [];
  const olderColour = BLOCK_COLOURS[shared.older.index % BLOCK_COLOURS.length]!;
  for (let floor = 0; floor < olderFloors; floor++) {
    const f = place.spot({ at: "floor", level: 2, block: 0, floor });
    const y = f.y - f.h / 2 - h;
    upper.push({
      x: 0,
      y,
      z: 0,
      w: w - 0.14,
      h: 0.04,
      d: d - 0.14,
      color: olderColour,
    });
    (shared.older.floors[floor] ?? [])
      .slice(0, place.upperFlats)
      .forEach((resident, flat) => {
        const spot = place.spot({
          at: "flat",
          level: 2,
          block: 0,
          floor,
          flat,
        });
        upper.push(...bed(resident, spot, y + 0.04, d));
      });
  }
  upper.push({
    x: 0,
    y: rise - DIRECTORY - 0.04,
    z: -d / 2 + 0.06,
    w: w - 0.2,
    h: DIRECTORY,
    d: 0.04,
    color: olderColour,
  });

  const first = pin(shared.controls(1));
  const second = pin(shared.controls(2));
  return {
    key: "apartments",
    name: shared.name,
    hasUpper: true,
    steps: shared.steps,
    slot: shared.slot,
    controls: (level) => (level === 2 ? second : first),
    drawing: {
      key: "apartments",
      at,
      size: building,
      rise,
      walls: WALLS,
      civic: true,
      facts: JSON.stringify([inside, upper]),
      inside,
      upper,
    },
    frame: (level) =>
      level === 2
        ? rect({ x: 0, y: h + rise / 2, w, h: rise })
        : rect({ x: 0, y: h / 2, w, h }),
  };
}

/** How many flats each level asks the service for. */
export function islesApartmentsFlatsAsked(building: Building) {
  return {
    lobby: (blocks: number) =>
      islesApartmentsFlats(building.w / Math.max(1, blocks)),
    upper: islesApartmentsFlats(building.w),
  };
}
