/**
 * Making room: a building opened in place grows on its own plot, and the town
 * slides apart to hold it. World's plan never changes; this moves what is
 * drawn, per window, so closing gives back exactly the places that were there.
 *
 * The map is cut along the building's own row and column, as widening a
 * column of a spreadsheet: what stands left of it moves left by half of what
 * it gains in width, what stands right of it moves right, and above and below
 * the same way with its height. Inside its own row and column the ground
 * stretches evenly between the two. Two points never come closer along either
 * axis, and nothing changes sides. Several openings add up, so one building
 * closes while the next opens.
 *
 * No imports: `bun run herdr-app:build` writes it into the app's mod as JS.
 */

/** A building opening in place, in the town's own units. */
export type RoomOpening = {
  /** Its closed plot: its middle and size. */
  base: { x: number; y: number; w: number; h: number };
  /** The size it covers when fully open. */
  grown: { w: number; h: number };
  /** How far it is open, 0–1. */
  open: number;
};

const ramp = (u: number, half: number) =>
  half > 0 ? Math.max(-1, Math.min(1, u / half)) : Math.sign(u);

/** How far the point (x, y) moves; every opening adds its own. */
export function roomShift(
  x: number,
  y: number,
  openings: readonly RoomOpening[],
): { x: number; y: number } {
  let dx = 0;
  let dy = 0;
  for (const { base, grown, open } of openings) {
    dx +=
      (Math.max(0, grown.w - base.w) / 2) * open * ramp(x - base.x, base.w / 2);
    dy +=
      (Math.max(0, grown.h - base.h) / 2) * open * ramp(y - base.y, base.h / 2);
  }
  return { x: dx, y: dy };
}
