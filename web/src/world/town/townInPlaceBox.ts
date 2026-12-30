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
  /**
   * How far the second level reaches past each side of the building, over
   * the lots beside it (the observatory's planetarium); 0 by default.
   */
  spread?: number;
  /**
   * How far the second level reaches down over the building from its top,
   * covering what it stands in front of (the observatory's tower); 0 by
   * default.
   */
  overlap?: number;
  /**
   * The building's outline where the second level overlaps it, kept
   * undimmed at the first level; the whole box by default.
   */
  outline?: readonly TownBox[];
  /** One art pixel of its inside, in Town pixels at zoom 1. */
  artPixel: number;
  /** Where an agent leaving the place steps out to walk to its desk. */
  door: TownPoint;
  /**
   * Room the camera keeps above and right of the building for the place's
   * boards and docked card, in Town pixels; framed, never part of the place.
   */
  room?: { top?: number; right?: number };
  /**
   * What the first level frames, if not the whole building: a phone's
   * harbour, too tall for its boards to read whole, frames its top at its
   * full width and the rest is panned to.
   */
  first?: TownBox;
  /**
   * On a phone, its card's bottom sheet covers the building's foot instead
   * of shrinking it: the camera keeps the zoom it frames without the sheet,
   * the building's top in view (the warehouse, whose text fits its boxes
   * only near that zoom: #1918).
   */
  sheetOver?: boolean;
  /**
   * Where the second level stands when it opens on `target`, if not on the
   * whole building: it grows upward from this box's top edge, as wide as
   * the box (a harbour's walked pier, from its lane's lowest berth row).
   */
  part?(target: string | null): TownBox;
  /**
   * What the second level frames when it opens on `target`, if only part
   * of it (one college's floor): null frames the whole growth.
   */
  focus?(target: string | null): TownBox | null;
};

/**
 * The second level's box when it opens on `target`: above the building (or
 * the part it grows from, down to its overlap), as tall as its rise, reaching
 * `spread` past each side.
 */
export function townInPlaceUpper(
  shape: TownInPlaceShape,
  target: string | null = null,
): TownBox | null {
  if (shape.rise <= 0) return null;
  const base = shape.part?.(target) ?? shape.box;
  const spread = Math.max(0, shape.spread ?? 0);
  const y1 = base.y0 + Math.max(0, shape.overlap ?? 0);
  return {
    x0: base.x0 - spread,
    y0: y1 - shape.rise,
    x1: base.x1 + spread,
    y1,
  };
}

/**
 * The open building at `level` as it is drawn, in world pixels: its box, and
 * at the second level the part it grew from with its growth, with the boards
 * kept above it (`room.top`). Not the rest of what the camera frames: neither
 * the room kept right of it for cards, nor a first level's or a focused
 * floor's crop (the University's college with its docked card, #1802).
 * Close stands at its top-right corner.
 */
export function townInPlaceBuilding(
  shape: TownInPlaceShape,
  level: TownInPlaceLevel,
  target: string | null = null,
): TownBox {
  const upper = level === 2 ? townInPlaceUpper(shape, target) : null;
  const base = (upper && shape.part?.(target)) || shape.box;
  const top = shape.room?.top ?? 0;
  if (!upper) return { ...base, y0: base.y0 - top };
  return {
    x0: Math.min(base.x0, upper.x0),
    y0: Math.min(base.y0, upper.y0) - top,
    x1: Math.max(base.x1, upper.x1),
    y1: base.y1,
  };
}

/**
 * What the camera frames at `level`: the building, and grown when at 2 (on
 * `target`: only the part it grows from and its growth, for a place with
 * parts, or only what it focuses on, for a place with a focus).
 */
export function townInPlaceFrame(
  shape: TownInPlaceShape,
  level: TownInPlaceLevel,
  target: string | null = null,
): TownBox {
  const upper = level === 2 ? townInPlaceUpper(shape, target) : null;
  const { room } = shape;
  const focus = upper && shape.focus?.(target);
  if (focus)
    return {
      ...focus,
      y0: focus.y0 - (room?.top ?? 0),
      x1: focus.x1 + (room?.right ?? 0),
    };
  const box =
    (upper && shape.part?.(target)) ||
    (level === 1 && shape.first) ||
    shape.box;
  return {
    x0: upper ? Math.min(box.x0, upper.x0) : box.x0,
    y0: (upper?.y0 ?? box.y0) - (room?.top ?? 0),
    x1: (upper ? Math.max(box.x1, upper.x1) : box.x1) + (room?.right ?? 0),
    y1: box.y1,
  };
}

/**
 * Whether the area the second level grows into, `upper`, is dimmed until
 * it grows there: not when the place keeps that area undimmed (the
 * harbour's sea, which a walked pier grows over).
 */
export function townInPlaceDimsUpper(
  upper: TownBox | null,
  keep: TownBox | null,
): upper is TownBox {
  if (!upper) return false;
  return !(
    keep &&
    upper.x0 >= keep.x0 &&
    upper.y0 >= keep.y0 &&
    upper.x1 <= keep.x1 &&
    upper.y1 <= keep.y1
  );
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
/**
 * `outer` less the `holes` as one even-odd SVG path, in pixels from
 * `outer`'s corner. The holes must not overlap one another.
 */
export function townDimPath(outer: TownBox, holes: readonly TownBox[]) {
  const w = outer.x1 - outer.x0;
  const h = outer.y1 - outer.y0;
  const rect = (x0: number, y0: number, x1: number, y1: number) =>
    `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  return [
    rect(0, 0, w, h),
    ...holes.flatMap((hole) => {
      const x0 = Math.max(0, hole.x0 - outer.x0);
      const y0 = Math.max(0, hole.y0 - outer.y0);
      const x1 = Math.min(w, hole.x1 - outer.x0);
      const y1 = Math.min(h, hole.y1 - outer.y0);
      return x1 > x0 && y1 > y0 ? [rect(x0, y0, x1, y1)] : [];
    }),
  ].join("");
}

/**
 * The camera's keep for an open place over a phone's card sheet `below`
 * pixels tall: most places stand above the sheet; a place with `sheetOver`
 * keeps its zoom and lets the sheet cover its foot (#1918).
 */
export function townSheetKeep<K extends { bottom: number }>(
  keep: K,
  below: number,
  sheetOver = false,
): K & { cover?: number } {
  if (sheetOver) return below > 0 ? { ...keep, cover: below } : keep;
  return { ...keep, bottom: Math.max(below, keep.bottom) };
}
