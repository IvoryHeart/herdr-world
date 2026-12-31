/**
 * Where a seated agent's status bubble sits (#1607). Over the head is right
 * everywhere but at the desk level for a top seat: there the row of labels
 * above (the next desk's seat tags and nameplate) is only a few world pixels
 * above the agent's own seat tag, and no legible bubble fits between them.
 * So at the desk level a top seat's bubble sits beside its head, on its
 * left, below its own seat tag, its tail pointing at the face. The right of
 * the head keeps the agent's own marks (quest pennant, tired drop).
 */

import { townSeat, type TownCell } from "./townLayout";
import { TOWN_AGENT_SCALE } from "./townSprites";

/** Half a seated agent's head, outline included, in world pixels. */
const HEAD_HALF = 7;
/**
 * The top of a side bubble, from the table's top edge: just below the seat
 * tag over a top seat's head (town.css `.town-seat-tag-top`, which ends at
 * -2.75px).
 */
const TOWN_SIDE_BUBBLE_TOP = -2;
/**
 * World pixels a side bubble may span: in a team desk, the room between the
 * right seat's head and its neighbour's head (32px apart, 7px each side),
 * less the pixel it keeps off the head.
 */
const TOWN_SIDE_BUBBLE_ROOM = 17;

/**
 * A seated agent's bubble anchor in world pixels. Over the head (`side`
 * false), the point is the bubble's bottom centre, where its tail ends;
 * beside the head (`side` true), it is the bubble's top right corner.
 */
export function townSeatBubble(
  cell: TownCell,
  seat: number,
  desk: boolean,
): { side: boolean; x: number; y: number } {
  const geometry = townSeat(cell, seat);
  if (geometry.top && desk)
    return {
      side: true,
      x: geometry.cx - HEAD_HALF,
      y: geometry.tableY + TOWN_SIDE_BUBBLE_TOP,
    };
  return {
    side: false,
    x: geometry.cx,
    y: geometry.top
      ? geometry.tableY + 24 - 20 * TOWN_AGENT_SCALE
      : geometry.tableY + 33,
  };
}

/** An agent's bubble's screen pixels per art pixel at zoom `z`. */
export const townBubbleScreenScale = (z: number) =>
  Math.min(4, Math.max(2, Math.round(z * 1.5)));

/**
 * A side bubble's screen pixels per art pixel: the overhead bubble's
 * `screenScale`, made smaller when the bubble (`width` art pixels with its
 * outline) would not fit beside the head at zoom `z`.
 */
export function townSideBubbleScale(
  screenScale: number,
  z: number,
  width: number,
) {
  return Math.min(screenScale, (TOWN_SIDE_BUBBLE_ROOM / width) * z);
}
