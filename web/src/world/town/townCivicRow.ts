/**
 * The columns each place right of the town center takes in the civic row, and
 * where each starts, in the order of World's plan (shared/townPlan.ts). Pure
 * geometry with no layout import.
 */

import { TOWN_CIVIC_EAST } from "../../../../shared/townPlan";
import type { TownCenterLot } from "./townCenter";

type EastPlace = (typeof TOWN_CIVIC_EAST)[number];

/**
 * Each lot's width, the lawn on its left and the verge on its right, in tiles.
 * The building, its yard or garden and its forecourt share the width.
 */
const LOTS: Record<EastPlace, { gap: number; width: number; verge: number }> = {
  university: { gap: 2, width: 16, verge: 0 },
  library: { gap: 2, width: 12, verge: 0 },
  observatory: { gap: 2, width: 10, verge: 1 },
};
const roomOf = (place: EastPlace) => {
  const { gap, width, verge } = LOTS[place];
  return gap + width + verge;
};

export const townCivicWidth = (place: EastPlace) => LOTS[place].width;

/** Columns the civic row keeps right of the center for `places`. */
export const townCivicRoom = (places: readonly EastPlace[] = TOWN_CIVIC_EAST) =>
  places.reduce((sum, place) => sum + roomOf(place), 0);

/** The left column of `place`'s lot. */
export const townCivicX = (center: TownCenterLot, place: EastPlace) =>
  center.x +
  center.w +
  townCivicRoom(TOWN_CIVIC_EAST.slice(0, TOWN_CIVIC_EAST.indexOf(place))) +
  LOTS[place].gap;
