import { layoutIslands } from "../spatial/islands";
import { islesCampusBase } from "./islesCampus";
import { islesElevation } from "./islesCamera";
import type { IslesCampusPlace, IslesRect } from "./islesPlaceController";

/*
 * Reading a building opened on one floor in tests: where its parts stand on
 * its campus and on the screen, from the camera it opens with.
 */

const HOME = layoutIslands([]).islands.find((island) => island.home)!;

/** The home island's building `key` in a town without rooms. */
export const campusBuilding = (key: string) =>
  islesCampusBase(HOME, HOME.plots.find((plot) => plot.key === key)!);

/** A plate's place on its campus, in metres from its middle. */
export function onCampus(place: IslesCampusPlace, rect: IslesRect) {
  const { base, grown } = place.campus.opening;
  return {
    x: (rect.x - base.x) * Math.max(1, grown.w / base.w),
    z: (rect.z - base.z) * Math.max(1, grown.d / base.d),
  };
}

/** A plate as the camera shows it: across, up the screen, and its size. */
export function onScreen(
  place: IslesCampusPlace,
  rect: IslesRect,
  phone = false,
) {
  const tilt = islesElevation(phone ? 390 / 844 : 1440 / 900);
  const at = onCampus(place, rect);
  return {
    x: at.x,
    y: rect.y * Math.cos(tilt) - at.z * Math.sin(tilt),
    w: rect.w,
    h: rect.h,
  };
}

/** The pairs of `parts` that lie over each other on the screen. */
export function overlapping(
  place: IslesCampusPlace,
  parts: readonly { id: string; rect: IslesRect }[],
  phone = false,
) {
  const boxes = parts.map((part) => ({
    id: part.id,
    ...onScreen(place, part.rect, phone),
  }));
  return boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .filter(
        (b) =>
          Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-9 &&
          Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1e-9,
      )
      .map((b) => [a.id, b.id]),
  );
}
