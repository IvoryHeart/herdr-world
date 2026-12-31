import { Box3, Ray, Vector3 } from "three";
import {
  type ArchipelagoLayout,
  type IslandLayout,
  type IslandPlot,
  ISLES_BUS_DEPOT,
  ISLES_TOWN_HALL,
  type IslesFootprint,
} from "../spatial/islands";
import { shownAt, shownBox, shownFloor } from "../spatial/play/shownAt";
import type { IslesCameraPose } from "./islesCamera";
import { civicBuilding } from "./islesGeometry";
import type { IslesInPlaceDrawing } from "./islesInPlaceMeshes";
import {
  HOUSE_HEIGHT,
  houseSize,
  TOWER_DEPTH,
  ISLES_FLOOR,
  TOWER_STOREY,
  TOWER_WIDTH,
} from "./islesPlaces";

/**
 * The cutaway (world-view design D7): while a place is open, any plot that
 * stands between the camera and the open place's floor is cut down to its
 * floor, so turning the camera never lets another building cover it. Only
 * the home island holds places, so only its plots are judged.
 */

/** Where the camera stands for `pose` (as `applyIslesPose` places it), without moving the stage's camera. */
export const islesEye = (pose: IslesCameraPose) => {
  const flat = Math.cos(pose.elevation) * pose.distance;
  return new Vector3(
    pose.x + Math.sin(pose.azimuth) * flat,
    (pose.y ?? 0) + Math.sin(pose.elevation) * pose.distance,
    pose.z + Math.cos(pose.azimuth) * flat,
  );
};

/** A plot's building as a box in world metres, roof included. */
export function islesPlotBox(island: IslandLayout, plot: IslandPlot) {
  const x = island.x + plot.x;
  const z = island.z + plot.z;
  let { w, d } = houseSize(plot);
  let dz = 0;
  let top = ISLES_FLOOR + HOUSE_HEIGHT + 1.1;
  if (plot.kind === "tower") {
    w = TOWER_WIDTH;
    d = TOWER_DEPTH;
    // Its gable and chimneys (islesOffice.ts).
    top = ISLES_FLOOR + TOWER_STOREY + 1.3;
  } else if (plot.kind === "civic") {
    const building = civicBuilding(plot.key);
    w = building.w;
    d = building.d;
    dz = building.dz;
    // Domes, spires and the clock tower stand above the massing.
    top = building.y + building.top;
  }
  // A hair inside the walls, so a ray grazing a corner keeps the building.
  const half = (size: number) => size / 2 - 0.05;
  return new Box3(
    new Vector3(x - half(w), ISLES_FLOOR + 0.25, z + dz - half(d)),
    new Vector3(x + half(w), top, z + dz + half(d)),
  );
}

/** The home town's scenery buildings, as the cutaway cuts them, with their roofs' tops. */
export const ISLES_SCENERY = [
  ["town-hall", ISLES_TOWN_HALL, 4.3],
  ["bus-depot", ISLES_BUS_DEPOT, 2.8],
] as const;

/** A scenery building's box in world metres. */
export function islesFootprintBox(
  home: IslandLayout,
  footprint: IslesFootprint,
  top: number,
) {
  const x = home.x + footprint.x;
  const z = home.z + footprint.z;
  return new Box3(
    new Vector3(
      x - footprint.w / 2 + 0.3,
      ISLES_FLOOR + 0.25,
      z - footprint.d / 2 + 0.3,
    ),
    new Vector3(
      x + footprint.w / 2 - 0.3,
      ISLES_FLOOR + top,
      z + footprint.d / 2 - 0.3,
    ),
  );
}

/** An open building's floor, as thick as a press on it needs. */
const FLOOR_SLAB = 0.05;

/**
 * A building's box (the layout's) where it is drawn; one that stands open is
 * its floor, its walls being down.
 */
export function drawnBox({ min, max }: Box3) {
  const floor = shownFloor({ x: (min.x + max.x) / 2, z: (min.z + max.z) / 2 });
  if (floor)
    return new Box3(
      new Vector3(floor.x0, min.y, floor.z0),
      new Vector3(floor.x1, min.y + FLOOR_SLAB, floor.z1),
    );
  const at = shownBox({ x0: min.x, z0: min.z, x1: max.x, z1: max.z });
  return new Box3(
    new Vector3(at.x0, min.y, at.z0),
    new Vector3(at.x1, max.y, at.z1),
  );
}

/** Points on the open place's floor (and its middle), in world metres. */
function floorPoints(open: IslesInPlaceDrawing) {
  const { at, size } = open;
  const turn = open.turn ?? 0;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const points: Vector3[] = [];
  for (const fx of [-0.4, 0, 0.4])
    for (const fz of [-0.4, 0, 0.4]) {
      const lx = fx * size.w;
      const lz = fz * size.d;
      points.push(
        new Vector3(
          at.x + lx * cos + lz * sin,
          at.y + 0.3,
          at.z - lx * sin + lz * cos,
        ),
      );
    }
  points.push(new Vector3(at.x, at.y + size.h / 2, at.z));
  return points;
}

/**
 * Points on the open place's second level, across the chart's span out to
 * its last column and up to its top, so no neighbouring room covers a dome
 * wider than the floor (port-69, X28); none without a second level.
 */
function upperPoints(open: IslesInPlaceDrawing) {
  if (open.rise <= 0) return [];
  const { at, size } = open;
  const turn = open.turn ?? 0;
  const w = open.upperWidth ?? size.w;
  const top = at.y + size.h;
  const points = [-0.38, -0.2, 0, 0.2, 0.38].flatMap((fx) =>
    [0.13, 0.45].map(
      (fy) =>
        new Vector3(
          at.x + fx * w * Math.cos(turn),
          top + fy * open.rise,
          at.z - fx * w * Math.sin(turn),
        ),
    ),
  );
  points.push(new Vector3(at.x, top + 0.85 * open.rise, at.z));
  return points;
}

/**
 * The keys of the plots on `home` that cover the open place from `pose`:
 * any whose box a sight line from the camera to the place's floor crosses.
 * Empty when no place is open. Judged where both are drawn, as the camera
 * sees them.
 *
 * @internal exported for islesCutaway.test.ts.
 */
export function islesCutaway(
  home: IslandLayout | undefined,
  place: IslesInPlaceDrawing | null,
  pose: IslesCameraPose,
): string[] {
  if (!home || !place) return [];
  const open = { ...place, at: shownAt(place.at) };
  const from = islesEye(pose);
  const sight = (to: Vector3) => {
    const direction = to.clone().sub(from);
    const length = direction.length();
    return { ray: new Ray(from, direction.normalize()), length };
  };
  const floor = floorPoints(open).map(sight);
  const upper = upperPoints(open).map(sight);
  const hit = new Vector3();
  const cut: string[] = [];
  // The second level is judged against the rooms only: the civic places
  // stand where none covers it (a civic box, its sign or dome included,
  // is taller than its walls at the ends).
  const covers = (box: Box3, room = false) =>
    [...floor, ...(room ? upper : [])].some(
      ({ ray, length }) =>
        ray.intersectBox(box, hit) !== null &&
        hit.distanceTo(from) < length - 0.3,
    );
  for (const plot of home.plots) {
    // The Town centre is a plaza, ground that never covers anything.
    if (plot.key === open.key || plot.key === "town-centre") continue;
    if (covers(drawnBox(islesPlotBox(home, plot)), plot.kind !== "civic"))
      cut.push(plot.key);
  }
  // The town's scenery: the Town hall and the bus depot.
  for (const [key, footprint, top] of ISLES_SCENERY)
    if (covers(drawnBox(islesFootprintBox(home, footprint, top))))
      cut.push(key);
  return cut.sort();
}

/**
 * The stage's cutaway: judged once per pose from where the camera is
 * going (a turn's destination), so a turn cuts once, not every frame.
 */
export class IslesCutaway {
  /** The plots cut now, sorted; empty while no place is open. */
  keys: readonly string[] = [];

  /** Judges `pose`; true when the cut plots changed and the island must be rebuilt. */
  judge(
    layout: ArchipelagoLayout | null,
    open: IslesInPlaceDrawing | null,
    pose: IslesCameraPose,
  ) {
    const home = layout?.islands.find((island) => island.home);
    const next = islesCutaway(home, open, pose);
    if (next.join("\n") === this.keys.join("\n")) return false;
    this.keys = next;
    return true;
  }
}
