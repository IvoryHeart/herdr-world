import { Box3, Ray, Vector3 } from "three";
import type {
  ArchipelagoLayout,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";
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
const eye = (pose: IslesCameraPose) => {
  const flat = Math.cos(pose.elevation) * pose.distance;
  return new Vector3(
    pose.x + Math.sin(pose.azimuth) * flat,
    (pose.y ?? 0) + Math.sin(pose.elevation) * pose.distance,
    pose.z + Math.cos(pose.azimuth) * flat,
  );
};

/** A plot's building as a box in world metres, roof included. */
function plotBox(island: IslandLayout, plot: IslandPlot) {
  const x = island.x + plot.x;
  const z = island.z + plot.z;
  let { w, d } = houseSize(plot);
  let dz = 0;
  let top = ISLES_FLOOR + HOUSE_HEIGHT + 1.1;
  if (plot.kind === "tower") {
    w = TOWER_WIDTH;
    d = TOWER_DEPTH;
    top = ISLES_FLOOR + plot.floors * TOWER_STOREY + 0.3;
  } else if (plot.kind === "civic") {
    const building = civicBuilding(plot.key);
    w = building.w;
    d = building.d;
    dz = building.dz;
    // Domes, spires and the clock tower stand above the massing.
    top = building.y + Math.max(building.h + 0.6, 3.1);
  }
  // A hair inside the walls, so a ray grazing a corner keeps the building.
  const half = (size: number) => size / 2 - 0.05;
  return new Box3(
    new Vector3(x - half(w), ISLES_FLOOR + 0.25, z + dz - half(d)),
    new Vector3(x + half(w), top, z + dz + half(d)),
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
 * The keys of the plots on `home` that cover the open place from `pose`:
 * any whose box a sight line from the camera to the place's floor crosses.
 * Empty when no place is open.
 *
 * @internal exported for islesCutaway.test.ts.
 */
export function islesCutaway(
  home: IslandLayout | undefined,
  open: IslesInPlaceDrawing | null,
  pose: IslesCameraPose,
): string[] {
  if (!home || !open) return [];
  const from = eye(pose);
  const sights = floorPoints(open).map((to) => {
    const direction = to.clone().sub(from);
    const length = direction.length();
    return { ray: new Ray(from, direction.normalize()), length };
  });
  const hit = new Vector3();
  const cut: string[] = [];
  for (const plot of home.plots) {
    // The Town centre is a plaza, ground that never covers anything.
    if (plot.key === open.key || plot.key === "town-centre") continue;
    const box = plotBox(home, plot);
    const covers = sights.some(
      ({ ray, length }) =>
        ray.intersectBox(box, hit) !== null &&
        hit.distanceTo(from) < length - 0.3,
    );
    if (covers) cut.push(plot.key);
  }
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
