export { tabMoveInsertIndex } from "../../shared/tabOrder";

/**
 * Display slot the dragged tab lands in at the drag position `position`,
 * given the resting midpoints of the other tabs in its group, left to right.
 */
export function tabDropSlot(
  position: number,
  otherMidpoints: readonly number[],
): number {
  let slot = 0;
  while (slot < otherMidpoints.length && position > otherMidpoints[slot])
    slot++;
  return slot;
}
