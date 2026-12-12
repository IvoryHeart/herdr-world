import { expect, test } from "bun:test";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import { islesBusRoute, islesStopSign } from "./islesBus";
import {
  ISLES_SIGN_FRONT_CLEAR,
  islesCorners,
  islesCornerStops,
} from "./islesCornerStops";
import { islesBeaches } from "./islesPlaces";
import {
  type IslesRoad,
  islesFootprint,
  islesIslandRoads,
} from "./islesStreets";

/*
 * Owner try 5, item 11: a bin bus stop at every street corner, so an agent
 * is put in the bin from anywhere.
 */

const road = (
  ax: number,
  az: number,
  bx: number,
  bz: number,
  kind: IslesRoad["kind"] = "street",
): IslesRoad => ({ ax, az, bx, bz, width: 0.9, kind });

test("a corner is where a street meets or crosses another street or the ring at an angle; the ring's bends and a street running on are none", () => {
  // A cross, a T, a street running straight on and a bend in the ring.
  const corners = islesCorners([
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
  // The cross at 0,0 and the T at 5,0; not 5,4 (straight on), not the
  // ring's bend at 12,10 and not where a door's walk meets a street.
  expect(at).toEqual(["0,0", "5,0"]);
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

test("every shown island's corners have a stop on their verge, clear of roads and buildings and of the gate's stop, keyed by its island", () => {
  const layout = layoutIslands(groups([13, 9, 4]));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
  const route = islesBusRoute(layout, bridges, beaches);
  const gates = new Map(
    [...route.stops.values()].map((stop) => [stop.key, islesStopSign(stop)]),
  );
  const all = islesCornerStops(layout, beaches, () => true, gates);
  // The home island has streets that meet: it has corner stops.
  const home = layout.islands.find((island) => island.home)!;
  expect(all.filter((stop) => stop.island === home.key).length).toBeGreaterThan(
    2,
  );
  for (const stop of all) {
    const island = layout.islands.find((one) => one.key === stop.island)!;
    expect(stop.key.startsWith(`${island.key}#`)).toBe(true);
    const local = { x: stop.at.x - island.x, z: stop.at.z - island.z };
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
    // stand before its desks (port-65, O3).
    for (const plot of island.plots) {
      const w = islesFootprint(plot);
      expect(
        local.x < w.x0 ||
          local.x > w.x1 ||
          local.z < w.z0 ||
          local.z > w.z1 + ISLES_SIGN_FRONT_CLEAR,
      ).toBe(true);
    }
    // None crowds its island's stop by the gate.
    const gate = gates.get(island.key);
    if (gate)
      expect(
        Math.hypot(stop.at.x - gate.x, stop.at.z - gate.z),
      ).toBeGreaterThanOrEqual(3);
  }
  // A hidden island has none.
  expect(
    islesCornerStops(layout, beaches, (key) => key !== home.key, gates).some(
      (stop) => stop.island === home.key,
    ),
  ).toBe(false);
});
