/**
 * Town's geometry for places that open in place: where a place stands and
 * how it opens, in Town's world pixels. The shared mechanism (state, motion,
 * path) is spatial/inPlace.ts.
 */

import type { TownPoint } from "./townLayout";
import type { TownInPlaceLevel } from "../spatial/inPlace";

/** A rectangle in world pixels (x1, y1 exclusive). */
export type TownBox = { x0: number; y0: number; x1: number; y1: number };

/** Art pixels per Town pixel in a place's inside layers (style guide). */
export const TOWN_IN_PLACE_DENSITY = 4;

/** Where a place stands and how it opens: what each place supplies. */
export type TownInPlaceShape = {
  /** The building at its first level. */
  box: TownBox;
  /** The front wall that fades; null for a place with no wall (the harbour). */
  wall: TownBox | null;
  /** An area kept undimmed as part of the place (the harbour's sea), or null. */
  keep: TownBox | null;
  /** How far the second level grows the building upward; 0: no second level. */
  rise: number;
  /** One art pixel of its inside, in Town pixels at zoom 1. */
  artPixel: number;
  /** Where an agent leaving the place steps out to walk to its desk. */
  door: TownPoint;
  /**
   * Room the camera keeps above and right of the building for the place's
   * boards and docked card, in Town pixels; framed, never part of the place.
   */
  room?: { top?: number; right?: number };
};

/** The second level's box: above the building, as tall as its rise. */
export function townInPlaceUpper(shape: TownInPlaceShape): TownBox | null {
  if (shape.rise <= 0) return null;
  const { box } = shape;
  return { x0: box.x0, y0: box.y0 - shape.rise, x1: box.x1, y1: box.y0 };
}

/** What the camera frames at `level`: the building, and grown when at 2. */
export function townInPlaceFrame(
  shape: TownInPlaceShape,
  level: TownInPlaceLevel,
): TownBox {
  const upper = level === 2 ? townInPlaceUpper(shape) : null;
  const { box, room } = shape;
  return {
    ...box,
    y0: (upper?.y0 ?? box.y0) - (room?.top ?? 0),
    x1: box.x1 + (room?.right ?? 0),
  };
}

/**
 * The dimmed rest of Town as rectangles: `outer` less the `holes` (the place
 * and any area it keeps undimmed). Plain rectangles, not a path with holes,
 * so a tile wholly inside one is a solid colour the browser never rasters.
 */
export function townDimRects(
  outer: TownBox,
  holes: readonly (TownBox | null)[],
): TownBox[] {
  const cut = holes
    .filter((hole): hole is TownBox => !!hole)
    .map((hole) => ({
      x0: Math.max(outer.x0, hole.x0),
      y0: Math.max(outer.y0, hole.y0),
      x1: Math.min(outer.x1, hole.x1),
      y1: Math.min(outer.y1, hole.y1),
    }))
    .filter((hole) => hole.x1 > hole.x0 && hole.y1 > hole.y0);
  const ys = [
    ...new Set([outer.y0, outer.y1, ...cut.flatMap((h) => [h.y0, h.y1])]),
  ].sort((a, b) => a - b);
  const rects: TownBox[] = [];
  for (let index = 1; index < ys.length; index += 1) {
    const y0 = ys[index - 1]!;
    const y1 = ys[index]!;
    const across = cut
      .filter((hole) => hole.y0 <= y0 && hole.y1 >= y1)
      .sort((a, b) => a.x0 - b.x0);
    let x = outer.x0;
    for (const hole of across) {
      if (hole.x0 > x) rects.push({ x0: x, y0, x1: hole.x0, y1 });
      x = Math.max(x, hole.x1);
    }
    if (x < outer.x1) rects.push({ x0: x, y0, x1: outer.x1, y1 });
  }
  // Join a band's rectangle with the one below it when they line up.
  const joined: TownBox[] = [];
  for (const rect of rects) {
    const above = joined.find(
      (kept) =>
        kept.x0 === rect.x0 && kept.x1 === rect.x1 && kept.y1 === rect.y0,
    );
    if (above) above.y1 = rect.y1;
    else joined.push({ ...rect });
  }
  return joined;
}
