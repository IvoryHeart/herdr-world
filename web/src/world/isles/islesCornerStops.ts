/**
 * A bin bus stop at every street corner (owner try 5, item 11), so an agent
 * is put in the bin from anywhere: dropped on any stop's plate it goes in
 * the bin as on its island's stop. Those in the bin still wait at their
 * island's stop by the gate, where the bus halts (islesBus.ts); a corner's
 * stop is a sign and a drop target only.
 *
 * A corner is where a street meets or crosses another street or the ring
 * road at an angle: the ring's own bends and a street running straight on
 * are none. Its sign stands on the corner's verge clear of roads and
 * buildings.
 */

import type { ArchipelagoLayout, IslandLayout } from "../spatial/islands";
import type { IslesBeach } from "./islesPlaces";
import {
  type IslesRoad,
  islesFootprint,
  islesIslandRoads,
} from "./islesStreets";

type Point = { x: number; z: number };

export type IslesCornerStop = {
  /** Its island's key and its place among the island's corners. */
  key: string;
  island: string;
  /** Its sign, in world metres. */
  at: Point;
};

/** Road ends this close meet. */
const MEET = 0.2;
/** Corners closer than this are one; none stands this near the gate's stop. */
const APART = 3;
/** Two roads meet at a corner when they turn at least this much (sin 30°). */
const TURN = 0.5;
/** A sign stands this far onto the verge past the road's edge. */
const VERGE = 0.4;
/**
 * @internal Exported for its test. No sign stands this far in front of a building (toward +z, where its
 * front and door face the camera), so none hides its desks (port-65, O3).
 */
export const ISLES_SIGN_FRONT_CLEAR = 2.5;

const along = (road: IslesRoad) => {
  const dx = road.bx - road.ax;
  const dz = road.bz - road.az;
  const length = Math.hypot(dx, dz) || 1;
  return { x: dx / length, z: dz / length, length };
};

/** How far `p` is from `road`'s centre line. */
function off(road: IslesRoad, p: Point) {
  const d = along(road);
  const t = Math.max(
    0,
    Math.min(d.length, (p.x - road.ax) * d.x + (p.z - road.az) * d.z),
  );
  return Math.hypot(road.ax + d.x * t - p.x, road.az + d.z * t - p.z);
}

/** Where two roads' centre lines cross, if they do (ends included). */
function cross(a: IslesRoad, b: IslesRoad): Point | null {
  const r = { x: a.bx - a.ax, z: a.bz - a.az };
  const s = { x: b.bx - b.ax, z: b.bz - b.az };
  const denominator = r.x * s.z - r.z * s.x;
  if (Math.abs(denominator) < 1e-9) return null;
  const qx = b.ax - a.ax;
  const qz = b.az - a.az;
  const t = (qx * s.z - qz * s.x) / denominator;
  const u = (qx * r.z - qz * r.x) / denominator;
  const slack = MEET / Math.max(Math.hypot(r.x, r.z), Math.hypot(s.x, s.z));
  if (t < -slack || t > 1 + slack || u < -slack || u > 1 + slack) return null;
  return { x: a.ax + r.x * t, z: a.az + r.z * t };
}

/** @internal Exported for its test. An island's street corners, relative to it. */
export function islesCorners(roads: readonly IslesRoad[]): Point[] {
  const drives = roads.filter(
    (road) => road.kind === "street" || road.kind === "ring",
  );
  const found: Point[] = [];
  drives.forEach((a, i) => {
    for (const b of drives.slice(i + 1)) {
      // The ring's own bends are no corner: a street must be one of them.
      if (a.kind !== "street" && b.kind !== "street") continue;
      const da = along(a);
      const db = along(b);
      if (Math.abs(da.x * db.z - da.z * db.x) < TURN) continue;
      const at = cross(a, b);
      if (at && !found.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < APART))
        found.push(at);
    }
  });
  return found;
}

/** Where a corner's sign stands: on its first verge clear of roads and buildings. */
function verge(
  island: IslandLayout,
  roads: readonly IslesRoad[],
  corner: Point,
): Point | null {
  const width = Math.max(
    ...roads
      .filter((road) => off(road, corner) < MEET)
      .map((road) => road.width),
  );
  const step = width / 2 + VERGE;
  const walls = island.plots.map(islesFootprint);
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    const at = { x: corner.x + sx * step, z: corner.z + sz * step };
    const clear =
      roads.every((road) => off(road, at) > road.width / 2 + 0.1) &&
      walls.every(
        (w) =>
          at.x < w.x0 - 0.3 ||
          at.x > w.x1 + 0.3 ||
          at.z < w.z0 - 0.3 ||
          at.z > w.z1 + ISLES_SIGN_FRONT_CLEAR,
      );
    if (clear) return at;
  }
  return null;
}

/** Every shown island's corner stops, none by its gate's stop (`gates`, by island). */
export function islesCornerStops(
  layout: ArchipelagoLayout,
  beaches: ReadonlyMap<string, IslesBeach>,
  shown: (island: string) => boolean,
  gates: ReadonlyMap<string, Point>,
): IslesCornerStop[] {
  return layout.islands.flatMap((island) => {
    const beach = beaches.get(island.key);
    if (!beach || !shown(island.key)) return [];
    const roads = islesIslandRoads(island, island.plots, beach);
    const gate = gates.get(island.key);
    const stops: IslesCornerStop[] = [];
    for (const corner of islesCorners(roads)) {
      const sign = verge(island, roads, corner);
      if (!sign) continue;
      const at = { x: island.x + sign.x, z: island.z + sign.z };
      if (gate && Math.hypot(at.x - gate.x, at.z - gate.z) < APART) continue;
      stops.push({
        key: `${island.key}#${stops.length + 1}`,
        island: island.key,
        at,
      });
    }
    return stops;
  });
}
