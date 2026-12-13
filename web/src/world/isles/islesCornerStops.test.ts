import { expect, test } from "bun:test";
import {
  type IslandInput,
  type IslandLayout,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import {
  islesBusRoute,
  islesNearestStop,
  islesStopSign,
  toBus,
} from "./islesBus";
import {
  ISLES_SIGN_FRONT_CLEAR,
  islesCorners,
  islesStreetEnds,
  islesStreetStops,
} from "./islesCornerStops";
import { islesBeaches } from "./islesPlaces";
import {
  type IslesRoad,
  islesDoor,
  islesFootprint,
  islesIslandRoads,
} from "./islesStreets";
import { islesWalkGraph, islesWalkLength, islesWalkPath } from "./islesWalk";

/*
 * Owner try 5, item 11: a bin bus stop at every street corner, so an agent
 * is put in the bin from anywhere; owner try 6, item 13: at every street
 * end too, the bus halting at each, and one put in the bin walking to the
 * nearest.
 */

const road = (
  ax: number,
  az: number,
  bx: number,
  bz: number,
  kind: IslesRoad["kind"] = "street",
): IslesRoad => ({ ax, az, bx, bz, width: 0.9, kind });

test("a corner is where a street meets or crosses another street or the ring at an angle; the ring's bends and a street running on are none", () => {
  // A cross, a T, a street running straight on and a bend in the ring;
  // a street's 20° bend, and a street meeting a flat coast's ring at 12°
  // (port-69, X32).
  const corners = islesCorners([
    road(20, 0, 30, 0),
    road(30, 0, 39.4, 3.42),
    road(20, 20, 30, 20),
    road(25, 18.94, 35, 21.06, "ring"),
    road(-5, 0, 5, 0),
    road(0, -5, 0, 5),
    road(5, -4, 5, 4),
    road(5, 4, 5, 8),
    road(10, 10, 12, 10, "ring"),
    road(12, 10, 12, 12, "ring"),
    road(-5, -6, -5, 0, "walk"),
  ]);
  const at = corners
    .map(({ x, z }) => `${Math.round(x)},${Math.round(z)}`)
    .sort();
  // The cross at 0,0 and the T at 5,0, the bend at 30,0 and the flat
  // ring's meeting at 30,20; not 5,4 (straight on), not the ring's bend
  // at 12,10 and not where a door's walk meets a street.
  expect(at).toEqual(["0,0", "30,0", "30,20", "5,0"]);
});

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

test("every island's stops off its gate stand on their verge, clear of roads and buildings and apart from its gate's stop, keyed by its island; the home island's streets have several (owner try 5, item 11)", () => {
  const layout = layoutIslands(groups([13, 9, 4]));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
  const route = islesBusRoute(layout, bridges, beaches);
  const all = [...route.stops.values()].filter((stop) => !stop.gate);
  const home = layout.islands.find((island) => island.home)!;
  expect(all.filter((stop) => stop.island === home).length).toBeGreaterThan(2);
  for (const stop of all) {
    const island = stop.island;
    expect(stop.key.startsWith(`${island.key}#`)).toBe(true);
    const sign = islesStopSign(stop);
    const local = { x: sign.x - island.x, z: sign.z - island.z };
    // Off every road and out of every building.
    for (const one of islesIslandRoads(
      island,
      island.plots,
      beaches.get(island.key)!,
    )) {
      const dx = one.bx - one.ax;
      const dz = one.bz - one.az;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((local.x - one.ax) * dx + (local.z - one.az) * dz) /
            (dx * dx + dz * dz || 1),
        ),
      );
      expect(
        Math.hypot(one.ax + dx * t - local.x, one.az + dz * t - local.z),
      ).toBeGreaterThan(one.width / 2);
    }
    // Out of every building, and not in front of one, where it would
    // stand before its desks (port-65, O3); Apartments' own stop stands
    // across the street from its door.
    for (const plot of island.plots) {
      const w = islesFootprint(plot);
      expect(
        local.x < w.x0 ||
          local.x > w.x1 ||
          local.z < w.z0 ||
          local.z >
            w.z1 + (plot.key === "apartments" ? 0 : ISLES_SIGN_FRONT_CLEAR),
      ).toBe(true);
    }
    // None crowds its island's stop by the gate.
    const gate = route.stops.get(island.key)!;
    expect(
      Math.hypot(stop.halt.x - gate.halt.x, stop.halt.z - gate.halt.z),
    ).toBeGreaterThanOrEqual(3);
  }
});

test("a landing's path leaving the ring or a street is a corner; a path's own bend is none (port-70, X32)", () => {
  expect(
    islesCorners([
      // The ring along a coast, and a path from it down to the shore.
      road(0, 10, 10, 10, "ring"),
      road(4, 10, 4, 14, "path"),
      road(4, 14, 6, 16, "path"),
    ]),
  ).toEqual([{ x: 4, z: 10 }]);
  expect(islesCorners([road(0, 0, 10, 0), road(5, 0, 5, 4, "path")])).toEqual([
    { x: 5, z: 0 },
  ]);
});

test("a stop stands at every corner and every street end the bus reaches, its halt on the road there; one at Apartments' door (owner try 6, item 13)", () => {
  for (const sizes of [[13, 9, 4], [6], [24, 2, 0, 9]]) {
    const layout = layoutIslands(groups(sizes));
    const bridges = islandBridges(layout);
    const beaches = islesBeaches(layout, bridges);
    const route = islesBusRoute(layout, bridges, beaches);
    const home = layout.islands.find((island) => island.home)!;
    expect(route.stops.has(`${home.key}#apartments`)).toBe(true);
    const roads = islesIslandRoads(home, home.plots, beaches.get(home.key)!);
    const halts = [...route.stops.values()]
      .filter((stop) => stop.island === home)
      .map((stop) => ({ x: stop.halt.x - home.x, z: stop.halt.z - home.z }));
    // On the home island every corner and street end has a stop within a
    // few metres (none crowds another closer than that).
    for (const p of [...islesCorners(roads), ...islesStreetEnds(roads)])
      expect(
        Math.min(...halts.map((h) => Math.hypot(h.x - p.x, h.z - p.z))),
      ).toBeLessThan(3);
    // Each halt is a node of the bus's roads.
    const nodes = new Set(
      route.graph.nodes.map((node) => `${node.x},${node.y}`),
    );
    for (const stop of route.stops.values())
      expect(nodes.has(`${toBus(stop.halt).x},${toBus(stop.halt).y}`)).toBe(
        true,
      );
  }
});

test("one put in the bin waits at the stop on its island nearest its room's door by the roads, not the gate's when another is nearer (owner try 6, item 13)", () => {
  const layout = layoutIslands(groups([13, 9, 4]));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
  const route = islesBusRoute(layout, bridges, beaches);
  const walks = islesWalkGraph(layout, bridges);
  let notGate = 0;
  for (const island of layout.islands)
    for (const plot of island.plots) {
      if (plot.kind === "civic") continue;
      const stop = islesNearestStop(
        layout,
        walks,
        route.stops.values(),
        plot.key,
      )!;
      expect(stop.island).toBe(island);
      const door = islesDoor(plot);
      const from = { x: island.x + door.x, z: island.z + door.z };
      const far = (one: { halt: { x: number; z: number } }) =>
        islesWalkLength(islesWalkPath(walks, from, one.halt)!);
      const mine = far(stop);
      for (const other of route.stops.values())
        if (other.island === island)
          expect(mine).toBeLessThanOrEqual(far(other) + 1e-6);
      if (!stop.gate) notGate++;
    }
  expect(notGate).toBeGreaterThan(5);
});

test("a street's dead end far from any corner has its own stop; a street running on into another has none there (owner try 6, item 13)", () => {
  const island = {
    key: "a",
    home: false,
    plots: [],
  } as unknown as IslandLayout;
  // A street from the ring's side out to a dead end 8 m on, and a cross
  // street 4 m along it.
  const roads = [
    road(10, -6, 10, 6, "ring"),
    road(10, 0, 18, 0),
    road(14, -3, 14, 3),
  ];
  expect(islesStreetEnds(roads)).toEqual(
    expect.arrayContaining([
      { x: 18, z: 0 },
      { x: 14, z: -3 },
      { x: 14, z: 3 },
    ]),
  );
  expect(islesStreetEnds(roads)).not.toContainEqual({ x: 10, z: 0 });
  const stops = islesStreetStops(island, roads, null, null);
  const at = (x: number, z: number) =>
    stops.some((stop) => Math.hypot(stop.halt.x - x, stop.halt.z - z) < 1e-6);
  // The corners, where the street meets the ring and the cross street.
  expect(at(10, 0)).toBe(true);
  expect(at(14, 0)).toBe(true);
  // The dead end, 4 m past the last corner.
  expect(at(18, 0)).toBe(true);
});
