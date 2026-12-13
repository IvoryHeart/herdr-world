import { expect, test } from "bun:test";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import { islesBeaches, islesRoads } from "./islesPlaces";
import { islesIslandRoads, islesNearestOnRoad } from "./islesStreets";
import {
  islesArrivalDoors,
  islesBinWalkMs,
  islesWalkMs,
  islesWalkGraph,
  islesWalkLength,
  islesWalkPath,
  islesWalkPose,
  type IslesWalkPoint,
} from "./islesWalk";

/*
 * Owner try 5, item 7: a new agent walks from the University to its
 * office, along the roads the World view draws.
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

test("from the University every room's door is reached along the drawn roads and bridges, never across the water or through the grass", () => {
  const layout = layoutIslands(groups([4, 3, 2, 5, 1, 3, 2]));
  const bridges = islandBridges(layout);
  const graph = islesWalkGraph(layout, bridges);
  const beaches = islesBeaches(layout, bridges);
  // Every road drawn, in world metres, and every bridge.
  const drawn = layout.islands.flatMap((island) =>
    islesIslandRoads(island, island.plots, beaches.get(island.key)!).map(
      (road) => ({
        ...road,
        ax: road.ax + island.x,
        az: road.az + island.z,
        bx: road.bx + island.x,
        bz: road.bz + island.z,
      }),
    ),
  );
  const decks = islesRoads(layout, bridges, () => true).map((road) => ({
    ax: road.start.x,
    az: road.start.z,
    bx: road.end.x,
    bz: road.end.z,
    width: 0,
    kind: "path" as const,
  }));
  const onARoad = (p: IslesWalkPoint) =>
    [...drawn, ...decks].some((road) => {
      const near = islesNearestOnRoad(road, p.x, p.z);
      return Math.hypot(near.x - p.x, near.z - p.z) < 3.05;
    });
  const rooms = layout.islands.flatMap((island) =>
    island.plots.filter((plot) => plot.kind !== "civic"),
  );
  expect(rooms.length).toBeGreaterThan(15);
  for (const room of rooms) {
    const doors = islesArrivalDoors(layout, room.key)!;
    const path = islesWalkPath(graph, doors.from, doors.to)!;
    expect(path).not.toBeNull();
    expect(path[0]).toEqual(doors.from);
    expect(path.at(-1)).toEqual(doors.to);
    // Each stretch's middle and ends lie on a road (a loose end's join
    // to its nearest road is short).
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1]!;
      const b = path[k]!;
      for (const p of [a, b, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }])
        expect(onARoad(p)).toBe(true);
    }
    // No longer than a walk once round every island and back.
    expect(islesWalkLength(path)).toBeLessThan(layout.extent * 8);
  }
});

test("the walk is the shortest way: a room near the University is nearer than one on another island", () => {
  const layout = layoutIslands(groups([4, 3, 2]));
  const graph = islesWalkGraph(layout, islandBridges(layout));
  const length = (room: string) => {
    const doors = islesArrivalDoors(layout, room)!;
    return islesWalkLength(islesWalkPath(graph, doors.from, doors.to)!);
  };
  const home = layout.islands.find((island) => island.home)!;
  const far = layout.islands.find((island) => !island.home)!;
  const near = home.plots.find((plot) => plot.kind !== "civic")!;
  const away = far.plots.find((plot) => plot.kind !== "civic")!;
  expect(length(near.key)).toBeLessThan(length(away.key));
  expect(islesArrivalDoors(layout, "no-such-room")).toBeNull();
});

test("a walker stands on its path, faces the way it goes, and stops at the door facing it", () => {
  const path = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 3 },
  ];
  expect(islesWalkLength(path)).toBe(7);
  expect(islesWalkPose(path, -1)).toEqual({ x: 0, y: 0, z: 0, face: 0 });
  expect(islesWalkPose(path, 2)).toEqual({ x: 2, y: 0, z: 0, face: 0 });
  const turned = islesWalkPose(path, 5.5);
  expect(turned.x).toBe(4);
  expect(turned.z).toBeCloseTo(1.5);
  expect(turned.face).toBeCloseTo(Math.PI / 2);
  expect(islesWalkPose(path, 99)).toEqual({
    x: 4,
    y: 0,
    z: 3,
    face: Math.PI / 2,
  });
  // Heights blend along a stretch: from the ground onto a deck.
  const down = [
    { x: 0, y: 0.9, z: 0 },
    { x: 2, y: 0.7, z: 0 },
  ];
  expect(islesWalkPose(down, 1).y).toBeCloseTo(0.8);
});

test("one put in the bin walks to its stop at walking pace, however far, so it is seen on its way; a trip under way has it there just before the bus halts, though never faster than the fastest walk, slower than the bus (owner try 6, X25 and item 14)", () => {
  // Parked: 60 m at 1.2 m/s, not hurried into nine seconds.
  expect(islesBinWalkMs(60, null, null)).toBe(50_000);
  expect(islesBinWalkMs(6, null, null)).toBe(5_000);
  // Under way, the bus halting at its stop 12 s in, 2 s gone: there by
  // 9.5 s.
  expect(islesBinWalkMs(12, 12, 2_000)).toBe(9_500);
  // A short walk keeps its pace.
  expect(islesBinWalkMs(3, 12, 2_000)).toBe(2_500);
  // Never faster than 2 m/s, the bus's least being 2.5 m/s.
  expect(islesBinWalkMs(60, 12, 2_000)).toBe(30_000);
  expect(islesBinWalkMs(6, 12, 11_900)).toBe(3_000);
  // At most nine seconds' walk elsewhere, but no faster than that either.
  expect(islesWalkMs(9)).toBe(7_500);
  expect(islesWalkMs(30)).toBe(15_000);
});
