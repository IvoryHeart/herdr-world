/**
 * A bin bus stop at every street corner and street end (owner try 5, item
 * 11; owner try 6, item 13), besides the island's stop by its gate, and on
 * the home island one at Apartments' door, the bus's terminus. The bus
 * halts at each where someone waits (islesBus.ts), and one put in the bin
 * walks to the nearest by the roads.
 *
 * A corner is where a street meets or crosses another street or bends,
 * or meets the ring road at any angle, or a landing's path leaves the ring
 * or a street: the ring's own bends, a path's and a street running
 * straight on are none. A street's end is where it meets no other road. Each stop's
 * halt is on the road there; its sign stands on the verge clear of roads
 * and buildings, and those waiting stand in a line along the verge from it.
 */

import type { IslandLayout } from "../spatial/islands";
import { ISLES_GARDEN, islesLoungeCentre } from "./islesLounge";
import { type IslesRoad, islesFootprint } from "./islesStreets";

type Point = { x: number; z: number };

/** A stop off the gate, relative to its island. */
export type IslesStreetStop = {
  /** Its island's key and its place among the island's stops. */
  key: string;
  /** Where the bus halts, on the road. */
  halt: Point;
  /** Its sign, on the verge. */
  sign: Point;
  /** The way the line of those waiting runs from its sign. */
  line: Point;
};

/** Those waiting stand this far apart, the first this far from the sign. */
const LINE_FIRST = 0.5;
const LINE_STEP = 0.45;
/** A figure's half width, and the room it keeps from a road's edge. */
const FIGURE = 0.25;

/** Clear of another island's garden, its lounge, where those resting stand. */
function offGarden(island: IslandLayout, at: Point) {
  if (island.home) return true;
  const centre = islesLoungeCentre(island);
  return (
    Math.hypot(at.x - centre.x, at.z - centre.z) >
    ISLES_GARDEN.radius + FIGURE + 0.1
  );
}

/** Road ends this close meet. */
const MEET = 0.2;
/** Corners closer than this are one; none stands this near the gate's stop. */
const APART = 3;
/**
 * Two streets meet at a corner when they turn at least this much (sin 15°),
 * so a street's bend is one; a street meets the ring at a corner at any
 * real angle (sin 6°), however flat the coast runs there (port-69, X32).
 */
const TURN = 0.26;
const RING_TURN = 0.1;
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
  const drives = roads.filter((road) => road.kind !== "walk");
  const found: Point[] = [];
  drives.forEach((a, i) => {
    for (const b of drives.slice(i + 1)) {
      // The ring's own bends are no corner, nor a path's: a street must be
      // one of them, or a path to a landing where it leaves the ring or a
      // street, the road down to the shore (port-70, X32).
      const kinds = `${a.kind} ${b.kind}`;
      if (
        !kinds.includes("street") &&
        kinds !== "ring path" &&
        kinds !== "path ring"
      )
        continue;
      const da = along(a);
      const db = along(b);
      const turn = a.kind === "ring" || b.kind === "ring" ? RING_TURN : TURN;
      if (Math.abs(da.x * db.z - da.z * db.x) < turn) continue;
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
      offGarden(island, at) &&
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

/** @internal Exported for its test. Where a street ends without meeting another road, relative to its island. */
export function islesStreetEnds(roads: readonly IslesRoad[]): Point[] {
  const drives = roads.filter((road) => road.kind !== "walk");
  return roads
    .filter((road) => road.kind === "street")
    .flatMap((road) => [
      { x: road.ax, z: road.az },
      { x: road.bx, z: road.bz },
    ])
    .filter(
      (end) => drives.filter((road) => off(road, end) < MEET).length === 1,
    );
}

/** The way a stop's line runs from its sign: along a verge, clear of roads and buildings; null where none is. */
function lineOf(
  island: IslandLayout,
  roads: readonly IslesRoad[],
  halt: Point,
  sign: Point,
): Point | null {
  const sx = Math.sign(sign.x - halt.x) || 1;
  const sz = Math.sign(sign.z - halt.z) || 1;
  const walls = island.plots.map(islesFootprint);
  const ways = [
    { x: sx, z: 0 },
    { x: 0, z: sz },
    { x: -sx, z: 0 },
    { x: 0, z: -sz },
  ];
  const clear = (way: Point) =>
    Array.from({ length: 4 }, (_, slot) => ({
      x: sign.x + way.x * (LINE_FIRST + slot * LINE_STEP),
      z: sign.z + way.z * (LINE_FIRST + slot * LINE_STEP),
    })).every(
      (at) =>
        offGarden(island, at) &&
        roads.every(
          (road) =>
            road.kind === "walk" || off(road, at) > road.width / 2 + FIGURE,
        ) &&
        walls.every(
          (w) =>
            at.x < w.x0 - FIGURE ||
            at.x > w.x1 + FIGURE ||
            at.z < w.z0 - FIGURE ||
            at.z > w.z1 + FIGURE,
        ),
    );
  return ways.find(clear) ?? null;
}

/**
 * An island's stops off its gate, relative to it: its `terminus` first (on
 * the home island, at Apartments' door), then its corners, then its
 * streets' ends; none within a few metres of another or of its gate's
 * stop's halt (`gate`).
 */
export function islesStreetStops(
  island: IslandLayout,
  roads: readonly IslesRoad[],
  gate: Point | null,
  terminus: Point | null,
): IslesStreetStop[] {
  const stops: IslesStreetStop[] = [];
  const taken = gate ? [gate] : [];
  const add = (key: string, halt: Point, sign: Point | null) => {
    const line = sign && lineOf(island, roads, halt, sign);
    if (!sign || !line) return;
    taken.push(halt);
    stops.push({ key, halt, sign, line });
  };
  if (terminus) {
    // Across the street from Apartments' door, beside its walk, so it
    // stands before no desk and clear of the door.
    const street = roads
      .filter((road) => road.kind === "street" && off(road, terminus) < MEET)
      .sort((a, b) => b.width - a.width)[0];
    const out = (street?.width ?? 0.9) / 2 + VERGE;
    add(`${island.key}#apartments`, terminus, {
      x: terminus.x + 0.6,
      z: terminus.z + out,
    });
  }
  const free = (p: Point) =>
    taken.every((one) => Math.hypot(one.x - p.x, one.z - p.z) >= APART);
  for (const corner of islesCorners(roads))
    if (free(corner))
      add(
        `${island.key}#${stops.length + 1}`,
        corner,
        verge(island, roads, corner),
      );
  for (const end of islesStreetEnds(roads))
    if (free(end))
      add(`${island.key}#${stops.length + 1}`, end, verge(island, roads, end));
  return stops;
}
