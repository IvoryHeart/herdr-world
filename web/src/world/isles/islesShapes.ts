import type { IslesShape } from "./islesTargets";

/**
 * What a desk's box really holds (islesHouses.ts `deskParts`): the desk and
 * its chair, the screen on its stand, and whoever sits there. The rest is
 * air, through which the desk or agent behind is seen.
 *
 * @internal
 */
export function islesDeskSolids(
  { x0, y0, z0, x1, z1 }: IslesShape,
  seated: boolean,
): IslesShape[] {
  const x = (x0 + x1) / 2;
  const chair = z1 - 0.25;
  const screen = Math.min(0.32, (x1 - x0) / 2);
  return [
    { x0, y0, z0, x1, y1: y0 + 0.36, z1 },
    {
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
