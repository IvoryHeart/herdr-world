/** Town's warehouse yard: where it stands, its crate slots. */

import type { TownLayout } from "./townLayout";
import { townHarbourLot } from "./townHarbour";
import type { TownWarehouseLot } from "./townHarbourLot";

export {
  TOWN_WAREHOUSE_HOUSE_ROWS,
  TOWN_WAREHOUSE_WIDTH,
  TOWN_WAREHOUSE_YARD_ROWS,
  townWarehouseReserve,
  type TownWarehouseLot,
} from "./townHarbourLot";

/** Columns of crates in the yard; its right end keeps the hand cart. */
export const TOWN_WAREHOUSE_COLUMNS = 7;
export const TOWN_WAREHOUSE_ROWS = 3;
/** Parcels the yard holds; more show as a "+N" pile. */
export const TOWN_WAREHOUSE_SLOTS =
  TOWN_WAREHOUSE_COLUMNS * TOWN_WAREHOUSE_ROWS;

/** A parcel's slot in the yard, in pixels from the yard's top-left. */
export const TOWN_WAREHOUSE_PITCH = { x: 20, y: 18 } as const;
export const TOWN_WAREHOUSE_INSET = { x: 6, y: 6 } as const;

/**
 * The warehouse's lot: on the harbour shore at the first street's end,
 * outside the building grid (townHarbourLot.ts), on every form factor. The
 * landscape keeps its lot clear.
 */
export function townWarehouseLot(layout: TownLayout): TownWarehouseLot {
  return townHarbourLot(layout).warehouse;
}

/** Slot `index`'s top-left in the yard, in pixels. */
export function townWarehouseSlot(index: number) {
  return {
    x:
      TOWN_WAREHOUSE_INSET.x +
      (index % TOWN_WAREHOUSE_COLUMNS) * TOWN_WAREHOUSE_PITCH.x,
    y:
      TOWN_WAREHOUSE_INSET.y +
      Math.floor(index / TOWN_WAREHOUSE_COLUMNS) * TOWN_WAREHOUSE_PITCH.y,
  };
}
