import { BoxGeometry, SphereGeometry, type BufferGeometry } from "three";
import type { IslandLayout, IslandPlot } from "../spatial/islands";
import { ISLES_WINDOW } from "./islesCivicArt";
import {
  IslesCampusBuilder,
  islesCampusBase,
  type IslesCampusDrawing,
  ISLES_CAMPUS_FLOOR,
} from "./islesCampus";
import {
  type IslesBuildingParts,
  islesDeskParts,
  islesHouseBuilder,
  islesHouseGable,
  islesRugOf,
} from "./islesHouses";
import type { IslesPlotLook } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import {
  deskSpot,
  ISLES_FLOOR,
  ISLES_GROUND,
  islesOfficePlan,
  TOWER_DEPTH,
  TOWER_STOREY,
  TOWER_WIDTH,
} from "./islesPlaces";

/**
 * A room's building on one floor (world-view design D7). Closed, a room too
 * big for a house is a small building whose chimneys say how big: one a row
 * of its desks, up to four. Opened in place, any room is its floor of desks
 * in Town's own rows, the first at the back, every screen facing the gate,
 * with a tab's panes side by side at one desk (islesPlaces.ts
 * `islesOfficePlan`): what its agents and screens stand at.
 */

/** The prototype's units are twice the World view's metres. */
const S = 0.5;
const F = (ISLES_FLOOR - ISLES_GROUND) / S;

const PLINTH = 0xcfc5b4;
const DOOR = 0x5b4130;
const CHIMNEY = 0xa2614c;
const CAP = 0x8a4f3d;
const IRON = 0x3d4650;
const WOOD_FLOOR = 0xd3b48e;
/** The most chimneys an office shows. */
const CHIMNEYS = 4;

/** An office closed: walls, a door, and a roof in the room's colour that stays on. */
export function islesOffice(
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll: boolean,
): IslesBuildingParts {
  const grey = greyAll || Boolean(look?.grey);
  const { out, at, box } = islesHouseBuilder(plot, grey);
  const w = TOWER_WIDTH / S;
  const d = TOWER_DEPTH / S;
  const h = TOWER_STOREY / S;
  const colour = look?.colour ?? ISLES_PALETTE.roof;
  const roof = islesRugOf(colour);
  // Its plinth no wider than its plot: neighbours meet, never overlap.
  box(out.lit, w + 0.2, F, d + 0.6, PLINTH, 0, F / 2, 0);
  box(out.lit, w, h, d, ISLES_PALETTE.wall, 0, F + h / 2, 0);
  box(out.lit, w + 0.06, 0.3, d + 0.06, ISLES_PALETTE.brick, 0, F + 0.15, 0);
  // The door under the windows, with its step, canopy and lamp.
  box(out.lit, 1, 1.1, 0.12, DOOR, 0, F + 0.55, d / 2 + 0.03);
  box(out.lit, 1.6, 0.14, 0.5, PLINTH, 0, 0.07, d / 2 + 0.45);
  box(out.lit, 1.5, 0.08, 0.5, IRON, 0, F + 1.2, d / 2 + 0.24);
  at(
    out.glow,
    new SphereGeometry(0.08, 10, 8),
    ISLES_PALETTE.lampLit,
    0.62,
    F + 1.05,
    d / 2 + 0.18,
  );
  // A gable roof as the houses', its chimneys along the ridge. It stays on
  // close up: an office opens in place, not by lifting its roof.
  const rise = 1.5;
  const half = d / 2 + 0.3;
  const slope = Math.hypot(half, rise);
  const angle = Math.atan2(rise, half);
  const top = F + h;
  for (const side of [-1, 1]) {
    const slab = new BoxGeometry(w + 0.3, 0.16, slope + 0.04);
    slab.rotateX(side * angle);
    at(out.lit, slab, roof, 0, top + rise / 2 + 0.04, (side * half) / 2);
  }
  box(out.lit, w + 0.34, 0.12, 0.24, roof, 0, top + rise + 0.06, 0);
  at(
    out.lit,
    islesHouseGable(w - 0.04, d - 0.02, (rise * (d / 2)) / half),
    ISLES_PALETTE.wall,
    0,
    top,
    0,
  );
  const chimneys = Math.min(CHIMNEYS, islesOfficePlan(plot).rows);
  for (let n = 0; n < chimneys; n++) {
    const x = (n - (chimneys - 1) / 2) * 1.5;
    box(out.lit, 0.52, 1.5, 0.52, CHIMNEY, x, top + rise + 0.2, 0);
    box(out.lit, 0.66, 0.12, 0.66, CAP, x, top + rise + 1.0, 0);
  }
  return out;
}

/** Which of a room's desks a part belongs to, and the desk's look. */
function desks(
  build: IslesCampusBuilder,
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  rug: number,
) {
  const { seats } = islesOfficePlan(plot);
  // The houses' own desk, in the prototype's units, set down on this floor.
  const box = (
    _: BufferGeometry[],
    w: number,
    h: number,
    d: number,
    colour: number,
    x: number,
    y: number,
    z: number,
  ) =>
    build.add(
      new BoxGeometry(w * S, h * S, d * S),
      colour,
      x * S,
      y * S,
      z * S,
    );
  const units = look?.units.length ?? plot.desks ?? 0;
  seats.slice(0, units).forEach((seat) => {
    const share = seat.desk.width / seat.of;
    // A tab's panes and their desk move as one.
    build.standing(seat.desk.x, seat.z, () =>
      islesDeskParts(
        { out: { lit: [] }, box },
        seat.x / S,
        ISLES_CAMPUS_FLOOR / S,
        seat.z / S,
        rug,
        -1,
        {
          top: seat.first
            ? { x: seat.desk.x / S, w: seat.desk.width / S }
            : null,
          monitor: Math.min(1, (share - 0.04) / 0.6),
        },
      ),
    );
  });
}

/**
 * A room's desks stand close behind its walls; opened, they take their places
 * in Town's rows. Each desk's agent, screen and plate move with it.
 */
function unpacked(
  island: IslandLayout,
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
): NonNullable<IslesCampusDrawing["within"]> {
  const { seats } = islesOfficePlan(plot);
  const tabs = look?.units.map((unit) => unit.desk) ?? [];
  const from = seats.map((seat, n) => {
    const at = deskSpot(plot, n, tabs.length ? tabs : seats.length).seat;
    return {
      x: island.x + at.x,
      z: island.z + at.z,
      to: { x: plot.x + seat.x - at.x, z: plot.z + seat.z - at.z },
    };
  });
  return (spot, open) => {
    if (spot.plate) return null;
    let near = from[0];
    let least = Infinity;
    for (const one of from) {
      const far = Math.hypot(spot.x - one.x, spot.z - one.z);
      if (far < least) {
        least = far;
        near = one;
      }
    }
    // Farther than a desk's own floor: it stretches with the ground.
    if (!near || least > 0.75) return null;
    return { x: near.to.x * open, z: near.to.z * open };
  };
}

/** An opened room: its floor of desks in its garden. */
export function islesOfficeDrawing(
  island: IslandLayout,
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  greyAll = false,
): IslesCampusDrawing {
  const plan = islesOfficePlan(plot);
  const grey = greyAll || Boolean(look?.grey);
  const colour = look?.colour ?? ISLES_PALETTE.roof;
  return {
    opening: {
      ...islesCampusBase(island, plot),
      grown: { w: plan.w, d: plan.d },
      open: 1,
    },
    facts: JSON.stringify([
      colour,
      grey,
      look?.units.length ?? plot.desks ?? 0,
      plot.cells ?? null,
    ]),
    within: unpacked(island, plot, look),
    draw() {
      const build = new IslesCampusBuilder(grey);
      const rug = islesRugOf(colour);
      const { floor } = plan;
      build.garden(plan.w, plan.d);
      build.hedge(plan.w, plan.d);
      build.path(0, floor.d / 2, 0, plan.d / 2);
      build.room({ x: 0, z: 0, w: floor.w, d: floor.d }, WOOD_FLOOR, rug);
      build.box(
        floor.w - 0.7,
        0.01,
        floor.d - 0.7,
        rug,
        0,
        ISLES_CAMPUS_FLOOR,
        0,
      );
      for (const side of [-1, 1])
        build.standing((side * 1.5) / 2, floor.d / 2, () =>
          build.add(
            new SphereGeometry(0.07, 10, 8),
            ISLES_WINDOW,
            (side * 1.5) / 2,
            ISLES_CAMPUS_FLOOR + 0.42,
            floor.d / 2,
            { glow: true },
          ),
        );
      desks(build, plot, look, rug);
      return build.parts;
    },
  };
}
