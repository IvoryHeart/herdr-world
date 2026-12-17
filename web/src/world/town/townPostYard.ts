/** Town's post office yard: its sign's spot, letter slots and trolley. */

import { TOWN_TILE, type TownFormFactor } from "./townLayout";
import type { TownPostLot } from "./townPostLot";

/**
 * Where the sign stands, in world pixels. A wide town's stands on the ridge
 * at the roof's right end, growing up and left over the lawn, so at every
 * zoom it leaves the house's front and the town center's west wing in view.
 * A narrow (phone) town's stands at the ridge's middle, growing straight up
 * with its counts stacked (townPost.css), so it stays over its own house and
 * inside a phone's view (#1351).
 */
export function townPostSignAt(
  lot: TownPostLot,
  formFactor: TownFormFactor = "wide",
) {
  return formFactor === "narrow"
    ? { x: (lot.x + lot.w / 2) * TOWN_TILE, y: lot.y * TOWN_TILE + 6 }
    : { x: (lot.x + lot.w) * TOWN_TILE - 10, y: lot.y * TOWN_TILE + 6 };
}

/** Letters across the yard; its right end keeps the mail trolley. */
export const TOWN_POST_COLUMNS = 7;

export const TOWN_POST_ROWS = 3;

/** Letters the yard holds; more show as a "+N" bundle. */
export const TOWN_POST_SLOTS = TOWN_POST_COLUMNS * TOWN_POST_ROWS;

/** A letter's slot pitch and the yard's inset, in pixels. */
export const TOWN_POST_PITCH = { x: 20, y: 18 } as const;

export const TOWN_POST_INSET = { x: 6, y: 6 } as const;

/** The painted letter (townPostPaint.ts), in pixels. */
export const TOWN_LETTER_SIZE = { w: 14, h: 10 } as const;

/**
 * The mail trolley's bed (townPostPaint.ts): its left edge `fromRight`
 * pixels left of the yard's right edge, its top `y` pixels down, `w` wide.
 */
export const TOWN_POST_TROLLEY = { fromRight: 32, y: 22, w: 24 } as const;

/** How many letters lie in the yard; the rest make the "+N" bundle. */
export const townPostYardCount = (count: number) =>
  count > TOWN_POST_SLOTS ? TOWN_POST_SLOTS - 1 : count;

/** Slot `index`'s top-left in the yard, in pixels. */
export function townPostSlot(index: number) {
  return {
    x: TOWN_POST_INSET.x + (index % TOWN_POST_COLUMNS) * TOWN_POST_PITCH.x,
    y:
      TOWN_POST_INSET.y +
      Math.floor(index / TOWN_POST_COLUMNS) * TOWN_POST_PITCH.y,
  };
}
