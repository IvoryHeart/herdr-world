/**
 * Where Town's University stands (openspec agent-university D2), as tiles:
 * between the town center and the library in the civic row on the first
 * street, its forecourt's gate on the pavement as the center's and the
 * library's doors are. Its clock tower rises above the building into the
 * town's top margin, which is already taller than the tower (the city
 * billboard's rows, townCenter.ts), so making room for it moves nothing. The
 * library and the observatory stand TOWN_UNIVERSITY_ROOM tiles further right
 * (townLibraryLot.ts, townObservatoryLot.ts) and the town grows by as many
 * columns (townLots.ts); a narrow (phone) town stands it in the same civic
 * row right of its column. Pure geometry with no layout import.
 */

import type { TownCenterLot } from "./townCenter";

/** The lot's width in tiles: the building and its forecourt share it. */
export const TOWN_UNIVERSITY_WIDTH = 16;
/** The building's rows, its doors on the bottom one. */
export const TOWN_UNIVERSITY_HOUSE_ROWS = 7;
/** The forecourt's rows, from the doors to the gate on the pavement. */
export const TOWN_UNIVERSITY_YARD_ROWS = 4;
/** The clock tower's rows above the building. */
export const TOWN_UNIVERSITY_TOWER_ROWS = 5;
/** The clock tower's width in tiles, centred on the building. */
export const TOWN_UNIVERSITY_TOWER_WIDTH = 4;
/**
 * Lawn between the center's east wing and the University.
 * @internal Exported for tests.
 */
export const TOWN_UNIVERSITY_GAP = 2;
/** Columns the civic row keeps right of the center for the lot and its lawn. */
export const TOWN_UNIVERSITY_ROOM = TOWN_UNIVERSITY_GAP + TOWN_UNIVERSITY_WIDTH;

export type TownUniversityLot = {
  /** Left column and the building's top row, in tiles. */
  x: number;
  y: number;
  w: number;
  /** The forecourt's top row, at the foot of the doors. */
  yardY: number;
  /** The clock tower's left column and top row. */
  towerX: number;
  towerY: number;
};

/**
 * The lot right of the town center's east wing, its forecourt's front edge
 * on the first street's pavement.
 */
export function townUniversityLotBeside(
  center: TownCenterLot,
): TownUniversityLot {
  const x = center.x + center.w + TOWN_UNIVERSITY_GAP;
  const yardY = center.street - TOWN_UNIVERSITY_YARD_ROWS;
  const y = yardY - TOWN_UNIVERSITY_HOUSE_ROWS;
  return {
    x,
    y,
    w: TOWN_UNIVERSITY_WIDTH,
    yardY,
    towerX: x + (TOWN_UNIVERSITY_WIDTH - TOWN_UNIVERSITY_TOWER_WIDTH) / 2,
    towerY: y - TOWN_UNIVERSITY_TOWER_ROWS,
  };
}

/** Tiles the lot keeps clear (x1, y1 exclusive), tower and a tile of verge. */
export function townUniversityReserve(lot: TownUniversityLot) {
  return {
    x0: lot.x - 1,
    y0: lot.towerY - 1,
    x1: lot.x + lot.w + 1,
    y1: lot.yardY + TOWN_UNIVERSITY_YARD_ROWS + 1,
  };
}

/** The lot of a laid-out town, wide or narrow. */
export function townUniversityLot(layout: {
  center: TownCenterLot;
}): TownUniversityLot {
  return townUniversityLotBeside(layout.center);
}
