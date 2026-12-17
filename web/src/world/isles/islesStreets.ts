/**
 * An island's roads as one connected graph (owner try 4).
 *
 * - **The ring.** On the home island the bus's ring road inside the beach
 *   (`islesRingPoint`) is drawn as a street and joins the
 *   town's streets, so the bus drives the town on a road. Another island's
 *   ring is not drawn: its streets reach the bus's stop and its bridges by
 *   their paths, and its yard keeps its trees.
 * - **The town's streets.** On the home island, the prototype's avenue and
 *   lane (ISLES_HOME_STREETS), the street in front of the civic row before
 *   the avenue, and a street ahead of each further row of rooms; each runs
 *   east and west until it meets the ring. On another island, the edges of
 *   its plots' cells, as before, joined to the ring by its gate's path.
 * - **Doors.** A walk from every room's and place's door, straight out to
 *   the street ahead of it.
 * - **The gate and each landing.** A path from the ring (on the home
 *   island) or from the nearest street (elsewhere, through the ring's
 *   point there: the gate's is the bus's stop) out onto the beach, where
 *   the bridge lands.
 *
 * Pure: a function of the layout, so every browser draws the same roads.
 * Units are metres, relative to the island's centre.
 */

import {
  houseSize,
  ISLES_HOME_STREETS,
  type IslandLayout,
  type IslandPlot,
  plotRect,
} from "../spatial/islands";
import {
  type IslesBeach,
  shoreWobble,
  TOWER_DEPTH,
  TOWER_WIDTH,
} from "./islesPlaces";

/** The ring road: this far inside the island's shore, following its coast. */
const RING_INSET = 2.2;

const ringRadius = (island: IslandLayout, angle: number) =>
  island.radius + shoreWobble(island)(angle) - RING_INSET;

/** A point on an island's ring road, in world metres. */
export const islesRingPoint = (
  island: IslandLayout,
  angle: number,
): { x: number; z: number } => ({
  x: island.x + Math.cos(angle) * ringRadius(island, angle),
  z: island.z + Math.sin(angle) * ringRadius(island, angle),
});

/** The ring road's radius at `angle`, in metres. */
export const islesRingRadius = ringRadius;

export type IslesRoad = {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
  kind: "ring" | "street" | "walk" | "path";
};

/** The ring road's width, and a door's walk's. */
const RING_WIDTH = 0.7;
const WALK_WIDTH = 0.5;
/** A street of the plots' cells (another island's), and the gate's path. */
const STREET_WIDTH = 0.6;
const PATH_WIDTH = 0.8;
/** A new street's width on the home island: the lane's. */
const ROW_STREET = 0.9;
/** The ring drawn with a node at least every this much of a turn. */
const RING_STEP = Math.PI / 16;
/** The street in front of the home town's civic row, before the avenue. */
const CIVIC_FRONT_STREET = 10.85;
/** A row of rooms' street: midway to the next row (rows are 4.5 m apart). */
const ROW_AHEAD = 2.25;
/** A door reaches the street ahead within this; past it, its row gets one. */
const DOOR_REACH = 3;

/** @internal Exported for its test. A building's walls on the ground, relative to the island. */
export function islesFootprint(plot: IslandPlot) {
  const size =
    plot.kind === "civic"
      ? { w: plot.w ?? 4, d: plot.d ?? 4 }
      : plot.kind === "tower"
        ? { w: TOWER_WIDTH, d: TOWER_DEPTH }
        : houseSize(plot);
  return {
    x0: plot.x - size.w / 2,
    x1: plot.x + size.w / 2,
    z0: plot.z - size.d / 2,
    z1: plot.z + size.d / 2,
  };
}

/** @internal Exported for its test. Where a building's door opens: the middle of its front wall, toward +z. */
export function islesDoor(plot: IslandPlot) {
  return { x: plot.x, z: islesFootprint(plot).z1 };
}

/** The ring road's corners, relative to the island, through every angle it must pass. */
function ring(island: IslandLayout, angles: readonly number[]) {
  const turn = 2 * Math.PI;
  const all = [
    ...angles.map((angle) => ((angle % turn) + turn) % turn),
    ...Array.from(
      { length: Math.round(turn / RING_STEP) },
      (_, k) => k * RING_STEP,
    ),
  ].sort((a, b) => a - b);
  return all
    .filter((angle, n) => n === 0 || angle - all[n - 1]! > 1e-6)
    .map((angle) => {
      const at = islesRingPoint(island, angle);
      return { x: at.x - island.x, z: at.z - island.z };
    });
}

/** Where the grass meets the beach at `angle`, `inset` metres in (islesDressing.ts). */
function islesGrassEdge(island: IslandLayout, angle: number, inset: number) {
  const r = island.radius - 1.2 + shoreWobble(island)(angle) - inset;
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}

/** Where the ring crosses the line z = `at`, east and west of `[from, to]`. */
function ringCrossings(
  corners: readonly { x: number; z: number }[],
  at: number,
  from: number,
  to: number,
) {
  let west = from;
  let east = to;
  let westBest = -Infinity;
  let eastBest = Infinity;
  corners.forEach((p, n) => {
    const q = corners[(n + 1) % corners.length]!;
    if (p.z === q.z || (p.z - at) * (q.z - at) > 0) return;
    const x = p.x + ((at - p.z) * (q.x - p.x)) / (q.z - p.z);
    if (x <= from && x > westBest) westBest = x;
    if (x >= to && x < eastBest) eastBest = x;
  });
  if (Number.isFinite(westBest)) west = westBest;
  if (Number.isFinite(eastBest)) east = eastBest;
  return [west, east] as const;
}

/** `[from, to]` spans joined where they touch or overlap. */
function joined(spans: [number, number][]) {
  const out: [number, number][] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && from <= last[1] + 1e-6) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

/** @internal Exported for its test. The nearest point on a road to (x, z). */
export function islesNearestOnRoad(road: IslesRoad, x: number, z: number) {
  const dx = road.bx - road.ax;
  const dz = road.bz - road.az;
  const length = dx * dx + dz * dz || 1;
  const t = Math.min(
    1,
    Math.max(0, ((x - road.ax) * dx + (z - road.az) * dz) / length),
  );
  const at = { x: road.ax + t * dx, z: road.az + t * dz };
  return { ...at, distance: Math.hypot(x - at.x, z - at.z) };
}

/** The roads of the home island's town: its streets, each met by the ring, and its doors' walks. */
function homeTown(
  plots: readonly IslandPlot[],
  corners: readonly { x: number; z: number }[],
) {
  const roads: IslesRoad[] = [];
  // East-west streets: [z, from, to, width].
  const across: [number, number, number, number][] = [];
  for (const [ax, az, bx, bz, width] of ISLES_HOME_STREETS)
    if (az === bz) across.push([az, Math.min(ax, bx), Math.max(ax, bx), width]);
    else roads.push({ ax, az, bx, bz, width, kind: "street" });
  const buildings = plots.filter((plot) => plot.key !== "town-centre");
  if (buildings.some((plot) => plot.kind === "civic"))
    across.push([CIVIC_FRONT_STREET, -16.4, 16.4, ROW_STREET]);
  const ahead = (door: { x: number; z: number }) =>
    across
      .filter(([z]) => z > door.z && z - door.z <= DOOR_REACH)
      .sort((a, b) => a[0] - b[0])[0];
  for (const plot of [...buildings].sort((a, b) => a.z - b.z)) {
    const door = islesDoor(plot);
    if (ahead(door)) continue;
    // Its row's street, between it and the next row.
    const z = plot.z + ROW_AHEAD;
    const row = buildings.filter((one) => Math.abs(one.z - plot.z) < 0.01);
    across.push([
      z,
      Math.min(...row.map((one) => one.x)) - 2,
      Math.max(...row.map((one) => one.x)) + 2,
      ROW_STREET,
    ]);
  }
  for (const [z, from, to, width] of across) {
    const [west, east] = ringCrossings(corners, z, from, to);
    roads.push({ ax: west, az: z, bx: east, bz: z, width, kind: "street" });
  }
  for (const plot of buildings) {
    const door = islesDoor(plot);
    const street = ahead(door);
    if (!street) continue;
    const to = street[0] - street[3] / 2;
    if (to - door.z > 0.05)
      roads.push({
        ax: door.x,
        az: door.z,
        bx: door.x,
        bz: to,
        width: WALK_WIDTH,
        kind: "walk",
      });
  }
  return roads;
}

/** Another island's streets: the edges of its plots' cells, and its doors' walks. */
function cellStreets(plots: readonly IslandPlot[]) {
  const across = new Map<number, [number, number][]>();
  const along = new Map<number, [number, number][]>();
  const add = (
    lines: Map<number, [number, number][]>,
    at: number,
    span: [number, number],
  ) => {
    const key = Math.round(at * 100) / 100;
    lines.set(key, [...(lines.get(key) ?? []), span]);
  };
  const roads: IslesRoad[] = [];
  for (const plot of plots) {
    const { x0, x1, z0, z1 } = plotRect(plot);
    for (const z of [z0, z1]) add(across, z, [x0, x1]);
    for (const x of [x0, x1]) add(along, x, [z0, z1]);
    const door = islesDoor(plot);
    const to = z1 - STREET_WIDTH / 2;
    if (to - door.z > 0.05)
      roads.push({
        ax: door.x,
        az: door.z,
        bx: door.x,
        bz: to,
        width: WALK_WIDTH,
        kind: "walk",
      });
  }
  for (const [z, spans] of across)
    for (const [from, to] of joined(spans))
      roads.push({
        ax: from - STREET_WIDTH / 2,
        az: z,
        bx: to + STREET_WIDTH / 2,
        bz: z,
        width: STREET_WIDTH,
        kind: "street",
      });
  for (const [x, spans] of along)
    for (const [from, to] of joined(spans))
      roads.push({
        ax: x,
        az: from,
        bx: x,
        bz: to,
        width: STREET_WIDTH,
        kind: "street",
      });
  return roads;
}

/** An island's roads, every one joined to every other. */
export function islesIslandRoads(
  island: IslandLayout,
  plots: readonly IslandPlot[],
  beach: Pick<IslesBeach, "gate" | "landings">,
): IslesRoad[] {
  const ends = [beach.gate, ...beach.landings];
  const corners = ring(island, ends);
  const roads: IslesRoad[] = (island.home ? corners : []).map((p, n) => {
    const q = corners[(n + 1) % corners.length]!;
    return {
      ax: p.x,
      az: p.z,
      bx: q.x,
      bz: q.z,
      width: RING_WIDTH,
      kind: "ring",
    };
  });
  const town = island.home ? homeTown(plots, corners) : cellStreets(plots);
  roads.push(...town);
  const streets = town.filter((road) => road.kind === "street");
  // The gate's path and each landing's: from the ring on the home island,
  // whose streets all meet it; elsewhere from the nearest street, across
  // the ring; out onto the beach. An island with no street (no room seen,
  // as an unreachable machine's) walks its landings to its gate's bus stop
  // instead, so no path ends in the grass (port-56).
  const gateAt = islesRingPoint(island, beach.gate);
  const stop = { x: gateAt.x - island.x, z: gateAt.z - island.z };
  for (const angle of ends) {
    const end = islesGrassEdge(island, angle, -0.6);
    const at = islesRingPoint(island, angle);
    const onRing = { x: at.x - island.x, z: at.z - island.z };
    const from = island.home
      ? onRing
      : !streets.length
        ? angle === beach.gate
          ? onRing
          : stop
        : streets
            .map((road) => islesNearestOnRoad(road, onRing.x, onRing.z))
            .sort((a, b) => a.distance - b.distance)[0]!;
    const legs =
      from === onRing
        ? [[onRing, end]]
        : [
            [from, onRing],
            [onRing, end],
          ];
    for (const [a, b] of legs as [typeof onRing, typeof onRing][])
      if (Math.hypot(b.x - a.x, b.z - a.z) >= 0.3)
        roads.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          width: PATH_WIDTH,
          kind: "path",
        });
  }
  return roads;
}
