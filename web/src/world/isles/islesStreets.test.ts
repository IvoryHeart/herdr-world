import { describe, expect, test } from "bun:test";
import {
  type IslandInput,
  ISLES_BUS_DEPOT,
  ISLES_TOWN_HALL,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import { islesBusRoute } from "./islesBus";
import { islesBeaches, islesRoads } from "./islesPlaces";
import {
  type IslesRoad,
  islesDoor,
  islesFootprint,
  islesIslandRoads,
  islesNearestOnRoad,
} from "./islesStreets";

/*
 * Owner try 4: one connected road graph per island. Every door, place and
 * stop is on it, its roads reach its bridges, and no road runs through a
 * building.
 */

const groups = (sizes: readonly number[]): IslandInput[] =>
  sizes.map((rooms, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: g === 0,
    rooms: Array.from({ length: rooms }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 1 + ((g + r * 3) % 9),
    })),
  }));

type Point = { x: number; z: number };

/** The distance between two roads' centre lines. */
function apart(a: IslesRoad, b: IslesRoad) {
  const cross = (o: Point, p: Point, q: Point) =>
    (p.x - o.x) * (q.z - o.z) - (p.z - o.z) * (q.x - o.x);
  const [a0, a1] = [
    { x: a.ax, z: a.az },
    { x: a.bx, z: a.bz },
  ];
  const [b0, b1] = [
    { x: b.ax, z: b.az },
    { x: b.bx, z: b.bz },
  ];
  if (
    cross(a0, a1, b0) * cross(a0, a1, b1) < 0 &&
    cross(b0, b1, a0) * cross(b0, b1, a1) < 0
  )
    return 0;
  return Math.min(
    islesNearestOnRoad(a, b0.x, b0.z).distance,
    islesNearestOnRoad(a, b1.x, b1.z).distance,
    islesNearestOnRoad(b, a0.x, a0.z).distance,
    islesNearestOnRoad(b, a1.x, a1.z).distance,
  );
}

/** How many separate pieces the roads fall into: touching roads are one. */
function pieces(roads: readonly IslesRoad[]) {
  const parent = roads.map((_, n) => n);
  const find = (n: number): number =>
    parent[n] === n ? n : (parent[n] = find(parent[n]!));
  roads.forEach((a, i) => {
    roads.forEach((b, j) => {
      if (j <= i) return;
      if (apart(a, b) <= (a.width + b.width) / 2 + 1e-6)
        parent[find(i)] = find(j);
    });
  });
  return new Set(roads.map((_, n) => find(n))).size;
}

/** The road nearest (x, z), and how far (x, z) is from its edge. */
function nearest(roads: readonly IslesRoad[], x: number, z: number) {
  return Math.min(
    ...roads.map(
      (road) => islesNearestOnRoad(road, x, z).distance - road.width / 2,
    ),
  );
}

function world(sizes: readonly number[]) {
  const layout = layoutIslands(groups(sizes));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
  return { layout, bridges, beaches };
}

// The second island of [6, 0, 4] has no rooms: its paths meet at its stop.
const CASES = [
  [3, 2],
  [6, 0, 4],
  [13, 9, 1],
  [27, 24],
  [40, 6, 3, 2],
] as const;

describe("an island's roads", () => {
  for (const sizes of CASES) {
    const { layout, bridges, beaches } = world(sizes);
    const route = islesBusRoute(layout, bridges, beaches);
    const landings = islesRoads(layout, bridges, () => true);
    for (const island of layout.islands) {
      const beach = beaches.get(island.key)!;
      const roads = islesIslandRoads(island, island.plots, beach);
      const name = `${island.home ? "home" : island.key} of ${sizes.join("/")}`;

      test(`are one connected graph (${name})`, () => {
        // The home island's ring is drawn; another's streets reach its stop by their paths.
        expect(roads.some((road) => road.kind === "ring")).toBe(island.home);
        expect(pieces(roads)).toBe(1);
      });

      test(`reach every door, place and stop (${name})`, () => {
        const away = island.plots
          .filter((plot) => plot.key !== "town-centre")
          .map((plot) => {
            const door = islesDoor(plot);
            return { key: plot.key, off: nearest(roads, door.x, door.z) };
          })
          .filter(({ off }) => off > 0.05);
        expect(away).toEqual([]);
        // The bus's stop stands on a road: the ring, or the gate's path.
        const stop = route.stops.get(island.key)!;
        expect(
          Math.min(
            ...roads.map(
              (road) =>
                islesNearestOnRoad(
                  road,
                  stop.halt.x - island.x,
                  stop.halt.z - island.z,
                ).distance,
            ),
          ),
        ).toBeLessThan(0.01);
      });

      if (!island.plots.length)
        test(`with no room, its paths end at its stop, not in its middle (${name})`, () => {
          // An unreachable machine's island (port-56): its bridge's path
          // walks to the bus's stop, and no road reaches further in.
          const stop = route.stops.get(island.key)!;
          const inner = Math.hypot(
            stop.halt.x - island.x,
            stop.halt.z - island.z,
          );
          const ends = roads.flatMap((road) => [
            Math.hypot(road.ax, road.az),
            Math.hypot(road.bx, road.bz),
          ]);
          expect(roads.length).toBeGreaterThan(0);
          expect(Math.min(...ends)).toBeGreaterThan(inner - 0.5);
        });

      test(`reach its bridges (${name})`, () => {
        const ends = landings.flatMap((road) => [
          ...(road.bridge.from === island.key ? [road.start] : []),
          ...(road.bridge.island === island.key ? [road.end] : []),
        ]);
        expect(ends.length).toBeGreaterThan(0);
        const short = ends
          .map((end) => nearest(roads, end.x - island.x, end.z - island.z))
          .filter((off) => off > 0.8);
        expect(short).toEqual([]);
      });

      test(`run through no building (${name})`, () => {
        const buildings = island.plots
          .filter((plot) => plot.key !== "town-centre")
          .map((plot) => ({ key: plot.key, ...islesFootprint(plot) }));
        if (island.home)
          buildings.push(
            { key: "hall", ...box(ISLES_TOWN_HALL) },
            { key: "depot", ...box(ISLES_BUS_DEPOT) },
          );
        const through: string[] = [];
        roads.forEach((road, n) => {
          const steps = Math.max(
            1,
            Math.ceil(Math.hypot(road.bx - road.ax, road.bz - road.az) / 0.1),
          );
          for (const building of buildings) {
            // A road may meet a wall (a walk its door, a street a corner),
            // never pass inside one.
            const inset = 0.15;
            for (let k = 0; k <= steps; k++) {
              const x = road.ax + ((road.bx - road.ax) * k) / steps;
              const z = road.az + ((road.bz - road.az) * k) / steps;
              if (
                x > building.x0 + inset &&
                x < building.x1 - inset &&
                z > building.z0 + inset &&
                z < building.z1 - inset
              ) {
                through.push(`${road.kind} ${n} through ${building.key}`);
                break;
              }
            }
          }
        });
        expect(through).toEqual([]);
      });
    }
  }
});

function box(footprint: { x: number; z: number; w: number; d: number }) {
  return {
    x0: footprint.x - footprint.w / 2,
    x1: footprint.x + footprint.w / 2,
    z0: footprint.z - footprint.d / 2,
    z1: footprint.z + footprint.d / 2,
  };
}
