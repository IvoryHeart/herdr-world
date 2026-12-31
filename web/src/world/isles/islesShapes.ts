import { shownFloor } from "../spatial/play/shownAt";
import type { IslesShape } from "./islesTargets";

/**
 * `shown`, a shape where it is drawn (`shownBox`), as large as it is drawn:
 * what stands in a closed office of many rows is drawn smaller there (`size`),
 * about its own spot, and whole once the office stands open.
 */
export function islesSized(shape: IslesShape, shown: IslesShape): IslesShape {
  const { size = 1, at } = shape;
  if (size === 1 || !at || shownFloor(at)) return shown;
  const { x, z } = shown.at ?? at;
  // Its floor: a shape's lowest edge is what it stands on, or a part's own.
  const floor = shape.floor ?? shape.y0;
  const near = (value: number, middle: number) =>
    middle + (value - middle) * size;
  return {
    ...shown,
    x0: near(shown.x0, x),
    x1: near(shown.x1, x),
    y0: near(shown.y0, floor),
    y1: near(shown.y1, floor),
    z0: near(shown.z0, z),
    z1: near(shown.z1, z),
  };
}

/**
 * What a desk's box really holds (islesHouses.ts `deskParts`): the desk and
 * its chair, the screen on its stand, and whoever sits there. The rest is
 * air, through which the desk or agent behind is seen.
 *
 * @internal
 */
export function islesDeskSolids(
  { x0, y0, z0, x1, z1, at, size, floor }: IslesShape,
  seated: boolean,
): IslesShape[] {
  // A smaller desk's parts are smaller about its own spot, as it is.
  const about = size ? { at, size, floor } : {};
  const x = (x0 + x1) / 2;
  const chair = z1 - 0.25;
  const screen = Math.min(0.32, (x1 - x0) / 2);
  return [
    { ...about, x0, y0, z0, x1, y1: y0 + 0.36, z1 },
    {
      ...about,
      x0: x - screen,
      y0: y0 + 0.36,
      z0: chair - 0.5,
      x1: x + screen,
      y1: y0 + 0.87,
      z1: chair - 0.42,
    },
    ...(seated
      ? [
          {
            ...about,
            x0: x - 0.22,
            y0,
            z0: chair - 0.24,
            x1: x + 0.22,
            y1: y0 + 1,
            z1: chair + 0.24,
          },
        ]
      : []),
  ];
}
