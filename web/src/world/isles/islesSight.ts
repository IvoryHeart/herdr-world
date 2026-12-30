import { Box3, type Camera, Ray, Vector3 } from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import type { IslesCameraPose } from "./islesCamera";
import {
  ISLES_SCENERY,
  islesEye,
  islesFootprintBox,
  islesPlotBox,
} from "./islesCutaway";
import { ISLES_GHOSTS } from "./islesOpen";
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

const boxOf = (shape: IslesShape) =>
  new Box3(
    new Vector3(shape.x0, shape.y0, shape.z0),
    new Vector3(shape.x1, shape.y1, shape.z1),
  );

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

/**
 * The target a press along `ray` lands on: the nearest building's walls
 * (one drawn see-through lets it pass), unless an agent or a desk stands in
 * front of them, or inside them while the houses are open close up.
 * Null when it lands on none: the labels' anchors decide then.
 */
export function islesShapePick(
  targets: readonly IslesTarget[],
  buildings: ReadonlyMap<string, Box3>,
  ray: Ray,
  options: { ghosts: ReadonlySet<string>; open: boolean },
): IslesTarget | null {
  let wall: { target: IslesTarget; near: number; far: number } | null = null;
  let small: { target: IslesTarget; near: number } | null = null;
  for (const target of targets) {
    const building = islesBuildingOf(target);
    if (building) {
      const box = buildings.get(building);
      if (!box || options.ghosts.has(building)) continue;
      const inBox = span(ray, box);
      if (!inBox) continue;
      // In its box, but perhaps in the air beside its dome or tower.
      const solid =
        target.kind === "place"
          ? islesSolidSpan(building, box, ray)
          : undefined;
      const hit = solid === undefined ? inBox : solid;
      if (hit && (!wall || hit.near < wall.near)) wall = { target, ...hit };
      continue;
    }
    if (!target.shape) continue;
    const hit = span(ray, boxOf(target.shape));
    if (hit && (!small || hit.near < small.near))
      small = { target, near: hit.near };
  }
  if (small && (!wall || small.near < (options.open ? wall.far : wall.near)))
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
    let box = own ? (buildings.get(own)?.clone() ?? null) : null;
    if (!own && target.shape) {
      const body = boxOf(target.shape);
      const house = target.plot ? buildings.get(target.plot) : undefined;
      if (house?.containsPoint(body.getCenter(new Vector3()))) {
        own = target.plot ?? null;
        box = house.clone();
      } else box = body;
    }
    if (own) owns.add(own);
    points.push(new Vector3(target.x, target.y, target.z));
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
  for (const [key, building] of buildings) {
    if (owns.has(key)) continue;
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
  const box = buildings.get(key);
  if (!box) return false;
  const to = new Vector3(point.x, point.y, point.z);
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
