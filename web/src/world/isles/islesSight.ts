import { Box3, type Camera, Ray, Vector3 } from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import type { IslesCameraPose } from "./islesCamera";
import {
  drawnBox,
  ISLES_SCENERY,
  islesEye,
  islesFootprintBox,
  islesPlotBox,
} from "./islesCutaway";
import { ISLES_GHOSTS } from "./islesOpen";
import { shownBox } from "../spatial/play/shownAt";
import { islesSized } from "./islesShapes";
import { islesSolidSpan } from "./islesSolids";
import type { IslesShape, IslesTarget } from "./islesTargets";

/**
 * What the pointer means and what stands in its way (world-view design
 * D11). A press goes to what it lands on: an agent's figure, a desk, or a
 * building's walls, by a ray from the camera against their boxes (a civic
 * building's own shape, islesSolids.ts), not to whichever label anchor is
 * nearest. The buildings that stand between the
 * camera and the one you mean (hovered, selected or the keyboard's) are
 * drawn see-through (islesOpen.ts), and a press passes through them.
 * Boxes and targets come as the layout has them, and are judged where they
 * are drawn (spatial/play/shownAt.ts), as the camera and its rays see them.
 */

/** `camera`'s ray through (x, y) on a stage `width` by `height` CSS pixels. */
export function islesRayAt(
  camera: Camera,
  x: number,
  y: number,
  width = 1,
  height = 1,
) {
  const from = new Vector3().setFromMatrixPosition(camera.matrixWorld);
  const to = new Vector3(
    (x / (width || 1)) * 2 - 1,
    1 - (y / (height || 1)) * 2,
    0.5,
  ).unproject(camera);
  return new Ray(from, to.sub(from).normalize());
}

/** The bus depot's building key, as the town's scenery names it. */
const BUS_DEPOT = "bus-depot";

/** Every building's box in world metres, by its plot key or scenery name. */
export function islesBuildings(layout: ArchipelagoLayout) {
  const out = new Map<string, Box3>();
  for (const island of layout.islands) {
    // The Town centre is a plaza: ground that never covers anything.
    for (const plot of island.plots)
      if (plot.key !== "town-centre")
        out.set(plot.key, islesPlotBox(island, plot));
    if (island.home)
      for (const [key, footprint, top] of ISLES_SCENERY)
        out.set(key, islesFootprintBox(island, footprint, top));
  }
  return out;
}

/** The building a target is: a room's house, a place's, the bus depot. */
export function islesBuildingOf(target: IslesTarget): string | null {
  if (target.kind !== "house" && target.kind !== "place") return null;
  return target.key === "place:bus-depot" ? BUS_DEPOT : (target.plot ?? null);
}

const boxOf = (shape: IslesShape) => {
  const at = islesSized(shape, shownBox(shape));
  return new Box3(
    new Vector3(at.x0, at.y0, at.z0),
    new Vector3(at.x1, at.y1, at.z1),
  );
};

/** A spot of the layout where it is drawn. */
const drawnPoint = (at: { x: number; y: number; z: number }) => {
  const { x, z } = shownAt(at);
  return new Vector3(x, at.y, z);
};

/** Where `ray` enters and leaves `box`, in metres along it; null if it misses. */
function span(ray: Ray, box: Box3) {
  let near = Number.NEGATIVE_INFINITY;
  let far = Number.POSITIVE_INFINITY;
  for (const axis of ["x", "y", "z"] as const) {
    const from = ray.origin[axis];
    const step = ray.direction[axis];
    const low = box.min[axis];
    const high = box.max[axis];
    if (Math.abs(step) < 1e-9) {
      if (from < low || from > high) return null;
      continue;
    }
    const a = (low - from) / step;
    const b = (high - from) / step;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return far < 0 ? null : { near: Math.max(near, 0), far };
}

/** A building's box begins this far over its floor, so a low desk lies under it. */
const FOOT_CLEAR = 0.6;

/**
 * The target a press along `ray` lands on: the nearest building's walls
 * (one drawn see-through lets it pass), unless an agent or a desk stands in
 * front of them, or inside them while the houses are open close up;
 * `roofless`: inside any building, whose walls are only their foot.
 * Null when it lands on none: the labels' anchors decide then.
 */
export function islesShapePick(
  targets: readonly IslesTarget[],
  buildings: ReadonlyMap<string, Box3>,
  ray: Ray,
  options: {
    ghosts: ReadonlySet<string>;
    open: boolean;
    roofless?: boolean;
  },
): IslesTarget | null {
  let wall: { target: IslesTarget; near: number; far: number } | null = null;
  let small: { target: IslesTarget; near: number } | null = null;
  // Only the air in a desk's box: it answers when nothing solid does.
  let air: { target: IslesTarget; near: number } | null = null;
  for (const target of targets) {
    const building = islesBuildingOf(target);
    if (building) {
      const box = buildings.get(building);
      if (!box || options.ghosts.has(building)) continue;
      const drawn = drawnBox(box);
      const inBox = span(ray, drawn);
      if (!inBox) continue;
      // In its box, but perhaps in the air beside its dome or tower.
      const solid =
        target.kind === "place" && !options.roofless
          ? islesSolidSpan(building, drawn, ray)
          : undefined;
      const hit = solid === undefined ? inBox : solid;
      if (hit && (!wall || hit.near < wall.near)) wall = { target, ...hit };
      continue;
    }
    if (!target.shape) continue;
    const hit = span(ray, boxOf(target.shape));
    if (!hit) continue;
    let { near } = hit;
    if (target.solids) {
      near = Number.POSITIVE_INFINITY;
      for (const solid of target.solids)
        near = Math.min(near, span(ray, boxOf(solid))?.near ?? near);
      if (near === Number.POSITIVE_INFINITY) {
        if (!air || hit.near < air.near) air = { target, near: hit.near };
        continue;
      }
    }
    if (!small || near < small.near) small = { target, near };
  }
  small ??= air;
  // Close up a house's roof is off; an office's stays on, and opened in
  // place it is only its floor.
  const inside = options.open && !wall?.target.tower;
  if (small && wall && options.roofless)
    return small.near < wall.far + FOOT_CLEAR ? small.target : wall.target;
  if (small && (!wall || small.near < (inside ? wall.far : wall.near)))
    return small.target;
  return wall?.target ?? null;
}

/**
 * The buildings between the camera at `pose` and the ones `aimed` means
 * (the hovered, the keyboard's and the selected target: each its own
 * building, or for an agent or a desk the house it stands in): any whose
 * box a sight line from the camera to their corners, middles or labels
 * crosses, never one of theirs, nearest first, at most ISLES_GHOSTS.
 */
export function islesGhosts(
  buildings: ReadonlyMap<string, Box3>,
  pose: IslesCameraPose,
  aimed: IslesTarget | null | readonly IslesTarget[],
): string[] {
  const list = (
    Array.isArray(aimed) ? aimed : aimed ? [aimed] : []
  ) as readonly IslesTarget[];
  const owns = new Set<string>();
  const points: Vector3[] = [];
  for (const target of list) {
    // A building is its own; an agent or a desk in its house is the
    // house's, and one elsewhere (the queue, the lounge) its own figure's.
    let own = islesBuildingOf(target);
    const walls = own ? buildings.get(own) : undefined;
    let box = walls ? drawnBox(walls) : null;
    if (!own && target.shape) {
      const body = boxOf(target.shape);
      const plot = target.plot ? buildings.get(target.plot) : undefined;
      const house = plot && drawnBox(plot);
      if (house?.containsPoint(body.getCenter(new Vector3()))) {
        own = target.plot ?? null;
        box = house;
      } else box = body;
    }
    if (own) owns.add(own);
    points.push(drawnPoint(target));
    if (box) {
      // A hair inside, so a sight line to a corner never grazes a neighbour.
      box.expandByScalar(-0.1);
      points.push(box.getCenter(new Vector3()));
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z])
            points.push(new Vector3(x, y, z));
    }
  }
  if (!points.length) return [];
  const from = islesEye(pose);
  const sights = points.map((to) => {
    const direction = to.clone().sub(from);
    const length = direction.length();
    return { direction: direction.normalize(), length };
  });
  const ray = { origin: from, direction: new Vector3() } as Ray;
  const covering: { key: string; near: number }[] = [];
  for (const [key, walls] of buildings) {
    if (owns.has(key)) continue;
    const building = drawnBox(walls);
    let near = Number.POSITIVE_INFINITY;
    for (const sight of sights) {
      ray.direction = sight.direction;
      const hit = span(ray, building);
      if (hit && hit.near < sight.length - 0.3) near = Math.min(near, hit.near);
    }
    if (Number.isFinite(near)) covering.push({ key, near });
  }
  return covering
    .sort((a, b) => a.near - b.near)
    .slice(0, ISLES_GHOSTS)
    .map(({ key }) => key);
}

/**
 * Whether `point` stands behind the building `key` from the camera at
 * `pose`: the sight line to it crosses the building's box. A label from
 * behind an open building is not drawn over its floors.
 */
export function islesBehind(
  buildings: ReadonlyMap<string, Box3>,
  pose: IslesCameraPose,
  key: string,
  point: { x: number; y: number; z: number },
) {
  const walls = buildings.get(key);
  if (!walls) return false;
  const box = drawnBox(walls);
  const to = drawnPoint(point);
  if (box.containsPoint(to)) return false;
  const from = islesEye(pose);
  const direction = to.clone().sub(from);
  const length = direction.length();
  const hit = span(
    { origin: from, direction: direction.normalize() } as Ray,
    box,
  );
  return !!hit && hit.near < length - 0.3;
}
