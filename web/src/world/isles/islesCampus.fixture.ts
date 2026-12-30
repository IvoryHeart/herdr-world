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
    { w: 1876, h: 1036, top: 118, bottom: 906 },
    { w: 1492, h: 820, top: 118, bottom: 690 },
    { w: 1396, h: 856, top: 118, bottom: 726 },
    { w: 1322, h: 724, top: 118, bottom: 594 },
    { w: 1236, h: 676, top: 118, bottom: 546 },
  ],
  phone: [{ w: 390, h: 844, top: 175, bottom: 690, right: 315 }],
};

/** The path, the search field under it, and the small card (a phone's sheet). */
const chrome = ({ w, h }: { w: number; h: number }, phone: boolean) => [
  { left: 12, top: 12, right: 208, bottom: 56 },
  { left: 12, top: 64, right: phone ? w - 12 : 332, bottom: 110 },
  phone
    ? { left: 0, top: h - 244, right: w, bottom: h }
    : { left: w / 2 - 210, top: h - 256, right: w / 2 + 210, bottom: h - 73 },
];

/**
 * The names and buttons of `level` as they are drawn on every screen, from
 * the camera the building opens with, a button at least a target big
 * (islesPlateBox.ts).
 */
function drawn(
  place: IslesCampusPlace,
  level: 1 | 2,
  phone: boolean,
  target: string | null = null,
) {
  const parts = [
    ...place.controls(level, target).map((one) => ({ ...one, button: true })),
    ...(place.labels?.(level, target) ?? [])
      .filter((one) => !one.dock)
      .map((one) => ({ ...one, button: false })),
  ];
  return SCREENS[phone ? "phone" : "desktop"].map((screen) => {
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
      return box ? [{ id, ...(button ? islesTargetBox(box) : box) }] : [];
    });
    return { screen, boxes };
  });
}

/**
 * The names and buttons of `level` that lie over each other as drawn, on
 * every screen. `backs` are boards that others stand on.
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
  return drawn(place, level, phone, target).flatMap(({ screen, boxes }) => {
    // Only what shows on this screen.
    const shown = boxes.filter(
      ({ id, top, height }) =>
        !backs.includes(id) && top < screen.h && top + height > 0,
    );
    return shown.flatMap((a, i) =>
      shown.slice(i + 1).flatMap((b) => {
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

/**
 * Of the names and buttons with `ids`, those the building opens with off the
 * screen or under its path, search field or small card.
 */
export function hidden(
  place: IslesCampusPlace,
  ids: readonly string[],
  phone = false,
) {
  return drawn(place, 1, phone).flatMap(({ screen, boxes }) =>
    boxes
      .filter(({ id }) => ids.includes(id))
      .filter(
        ({ left, top, width, height }) =>
          left < 0 ||
          top < 0 ||
          left + width > screen.w ||
          top + height > screen.h ||
          chrome(screen, phone).some(
            (bar) =>
              left < bar.right &&
              left + width > bar.left &&
              top < bar.bottom &&
              top + height > bar.top,
          ),
      )
      .map(
        ({ id, left, top }) =>
          `${screen.w}: ${id} at ${left.toFixed(0)},${top.toFixed(0)}`,
      ),
  );
}
