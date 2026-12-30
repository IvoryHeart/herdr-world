import type { RoomRect } from "../spatial/makeRoom";

/** How deep two rectangles overlap; 0 when they stand apart. */
export const roomOverlap = (a: RoomRect, b: RoomRect) =>
  Math.max(
    0,
    Math.min(
      (a.w + b.w) / 2 - Math.abs(a.x - b.x),
      (a.d + b.d) / 2 - Math.abs(a.z - b.z),
    ),
  );
