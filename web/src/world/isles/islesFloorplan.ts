import type { IslandPlot } from "../spatial/islands";
import {
  type IslesBuildingParts,
  islesDeskParts,
  islesHouseBuilder,
  islesRugOf,
} from "./islesHouses";
import type { IslesPlotLook } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import {
  deskSpot,
  ISLES_FLOOR,
  ISLES_GROUND,
  TOWER_DEPTH,
  TOWER_WIDTH,
} from "./islesPlaces";

/**
 * Buildings with their roofs and upper walls off (islesPlanView.ts), so that
 * from straight above the town reads as a plan. A house opens as it does close
 * up (islesOpen.ts); these are the ones a close-up leaves shut: an office,
 * with its desks where its agents sit, and a civic building or the town's
 * scenery, whose floor and foot of walls hold its campus drawn small
 * (islesCampus.ts) when it has one.
 */

/** The prototype's units are twice the World view's metres. */
const S = 0.5;
const F = (ISLES_FLOOR - ISLES_GROUND) / S;
/** The foot of the walls left standing, as a house's close up. */
const FOOT = 0.45;
const WALL = 0.18;
/** The door's gap in the front wall. */
const DOOR = 1.4;

const PLINTH = 0xcfc5b4;
const WOOD_FLOOR = 0xc9a57d;
const STONE_FLOOR = 0xe6dcc8;

/** A floor and the foot of the walls round it, `w` by `d` metres. */
function room(
  build: ReturnType<typeof islesHouseBuilder>,
  size: { w: number; d: number },
  floor: number,
) {
  const { out, box } = build;
  const w = size.w / S;
  const d = size.d / S;
  box(out.lit, w + 0.2, F, d + 0.2, PLINTH, 0, F / 2, 0);
  box(out.lit, w - 0.1, 0.04, d - 0.1, floor, 0, F, 0);
  const y = F + FOOT / 2;
  const wall = ISLES_PALETTE.wall;
  box(out.lit, w, FOOT, WALL, wall, 0, y, -d / 2 + WALL / 2);
  for (const side of [-1, 1]) {
    const x = (side * (w - WALL)) / 2;
    box(out.lit, WALL, FOOT, d - 2 * WALL, wall, x, y, 0);
    const front = (w - DOOR) / 2;
    const at = (side * (DOOR + front)) / 2;
    box(out.lit, front, FOOT, WALL, wall, at, y, d / 2 - WALL / 2);
  }
}

/** An office's floor of desks inside its own walls. */
export function islesOfficeFloor(
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll: boolean,
): IslesBuildingParts {
  const build = islesHouseBuilder(plot, greyAll || Boolean(look?.grey));
  const { out, box } = build;
  const rug = islesRugOf(look?.colour ?? ISLES_PALETTE.roof);
  room(build, { w: TOWER_WIDTH, d: TOWER_DEPTH }, WOOD_FLOOR);
  const rugged = { w: TOWER_WIDTH / S - 0.7, d: TOWER_DEPTH / S - 0.7 };
  box(out.lit, rugged.w, 0.02, rugged.d, rug, 0, F + 0.03, 0);
  const tabs = look?.units.map((unit) => unit.desk) ?? [];
  tabs.forEach((_, n) => {
    const { seat, desk, monitor, size = 1 } = deskSpot(plot, n, tabs);
    const x = (seat.x - plot.x) / S;
    const z = (seat.z - plot.z) / S;
    // The houses' own desk, as much smaller as this room's desks stand.
    const small: typeof box = (into, w, h, d, colour, bx, by, bz) =>
      box(
        into,
        w * size,
        h * size,
        d * size,
        colour,
        x + (bx - x) * size,
        F + (by - F) * size,
        z + (bz - z) * size,
      );
    islesDeskParts(
      { out, box: small },
      x,
      F,
      z,
      rug,
      -1,
      desk && monitor
        ? {
            top: desk.first
              ? {
                  x: x + ((desk.x - plot.x) / S - x) / size,
                  w: desk.width / S,
                }
              : null,
            monitor,
          }
        : undefined,
    );
  });
  return out;
}

/** A civic building's or the town's scenery's floor, `at` on its island. */
export function islesCivicFloor(
  at: { x: number; z: number; w: number; d: number },
  grey: boolean,
): IslesBuildingParts {
  const build = islesHouseBuilder({ x: at.x, z: at.z } as IslandPlot, grey);
  room(build, at, STONE_FLOOR);
  return build.out;
}
