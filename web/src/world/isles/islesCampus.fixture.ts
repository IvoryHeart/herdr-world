import { PerspectiveCamera, Vector3 } from "three";
import { layoutIslands } from "../spatial/islands";
import { islesCampusBase } from "./islesCampus";
import {
  applyIslesPose,
  ISLES_FOV,
  islesCampusPose,
  islesElevation,
  islesProject,
} from "./islesCamera";
import { islesPlateBox, islesTargetBox } from "./islesPlateBox";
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

/** The view on each screen, and what its path, search and bar leave free. */
const SCREENS = {
  desktop: [
    { w: 1396, h: 856, top: 110, bottom: 726 },
    { w: 1322, h: 724, top: 110, bottom: 594 },
    { w: 1236, h: 676, top: 110, bottom: 546 },
  ],
  phone: [{ w: 390, h: 844, top: 175, bottom: 690, right: 315 }],
};

/**
 * The names and buttons of `level` that lie over each other as they are
 * drawn, on every screen: from the camera the building opens with, a button
 * at least a target big (islesPlateBox.ts). `backs` are boards that others
 * stand on.
 */
export function overlapping(
  place: IslesCampusPlace,
  level: 1 | 2,
  phone: boolean,
  {
    target = null,
    backs = [],
  }: { target?: string | null; backs?: string[] } = {},
) {
  const parts = [
    ...place.controls(level, target).map((one) => ({ ...one, button: true })),
    ...(place.labels?.(level, target) ?? [])
      .filter((one) => !one.dock && !backs.includes(one.id))
      .map((one) => ({ ...one, button: false })),
  ];
  return SCREENS[phone ? "phone" : "desktop"].flatMap((screen) => {
    const camera = new PerspectiveCamera(ISLES_FOV, screen.w / screen.h);
    applyIslesPose(
      camera,
      islesCampusPose(place.ground(level, target), screen, screen),
    );
    camera.updateMatrixWorld();
    const size = { width: screen.w, height: screen.h };
    const stage = {
      project: (x: number, y: number, z: number) =>
        islesProject(camera, new Vector3(x, y, z), size),
    };
    const boxes = parts.flatMap(({ id, rect, button }) => {
      const box = islesPlateBox(stage, { ...rect, ...onCampus(place, rect) });
      if (!box) return [];
      const at = button ? islesTargetBox(box) : box;
      // Only what shows on this screen.
      return at.top < screen.h && at.top + at.height > 0 ? [{ id, ...at }] : [];
    });
    return boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b) => {
        const over = (from: "left" | "top", size: "width" | "height") =>
          Math.min(a[from] + a[size], b[from] + b[size]) -
          Math.max(a[from], b[from]);
        const [x, y] = [over("left", "width"), over("top", "height")];
        // Edges that touch, to the pixel, cover nothing.
        return x > 1 && y > 1
          ? [`${screen.w}: ${a.id} x ${b.id} ${x.toFixed(0)}x${y.toFixed(0)}`]
          : [];
      }),
    );
  });
}
