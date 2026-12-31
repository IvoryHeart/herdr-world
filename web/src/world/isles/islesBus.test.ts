import { describe, expect, test } from "bun:test";
import type { BinEntry } from "../../../../shared/bin";
import { townBusPose, townBusTimeline } from "../spatial/busDrive";
import {
  ISLES_BUS_DEPOT,
  ISLES_HOME_TOWN,
  ISLES_TOWN_HALL,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import {
  fromBus,
  ISLES_STOP_SHOWN,
  islesAboard,
  islesStopWaiting,
  islesBinRiders,
  islesBusRoute,
  islesNearestStop,
  islesStopSpot,
  toBus,
} from "./islesBus";
import { islesBeaches } from "./islesPlaces";
import { islesRiderTargets } from "./islesTargets";
import { islesDoor } from "./islesStreets";
import { islesWalkGraph } from "./islesWalk";
import { BUS, world } from "./islesBus.fixture";

/*
 * The bin bus in the World view (world-view design D9): those in the bin
 * at their stops, the bus's trip from Apartments' door and back, and the
 * depot beside Apartments. Its roads are in islesBusRoads.test.ts, the
 * walks to and from it in islesBusWalks.test.ts.
 */

describe("those in the bin", () => {
  const layout = layoutIslands([
    {
      key: "local",
      label: "Local",
      local: true,
      rooms: [{ key: "home/r0", desks: 2 }],
    },
    {
      key: "far",
      label: "Far",
      local: false,
      rooms: [{ key: "far/r0", desks: 2 }],
    },
  ]);
  const bridges = islandBridges(layout);
  const route = islesBusRoute(layout, bridges, islesBeaches(layout, bridges));
  const walks = islesWalkGraph(layout, bridges);
  const stopOf = (agent: { roomKey: string }) =>
    islesNearestStop(layout, walks, route.stops.values(), agent.roomKey);
  const agent = (
    key: string,
    roomKey: string,
    pane: string,
    generation = 1,
  ) => ({
    key,
    roomKey,
    currentPaneRef: { connectionId: "c", generation, nativeId: pane },
  });
  const entry = (id: string, pane: string, generation = 1): BinEntry => ({
    id,
    connection_id: "c",
    connection_generation: generation,
    workspace_id: "w",
    tab_id: "t",
    pane_id: pane,
    terminal_id: `term-${pane}`,
    label: pane,
    view: "world",
    riding: false,
    preserve_tab: false,
  });
  const agents = [
    agent("x", "home/r0", "p1"),
    agent("y", "far/r0", "p2"),
    agent("z", "far/r0", "p3"),
    agent("old", "far/r0", "p4", 1),
  ];

  const everyIsland = new Set(layout.islands.map((island) => island.key));

  test("each waits at a stop on its room's island, in the bin's order", () => {
    const riders = islesBinRiders(
      [
        entry("e3", "p3"),
        entry("e1", "p1"),
        entry("e2", "p2"),
        entry("e4", "p4", 2),
      ],
      agents,
      stopOf,
      everyIsland,
    );
    // p4's runtime generation changed: not that agent.
    expect(
      riders.map(({ entry, agent, stop, slot }) => [
        entry.id,
        agent.key,
        stop.island.key,
        slot,
      ]),
    ).toEqual([
      ["e3", "z", "far", 0],
      ["e1", "x", "local", 0],
      ["e2", "y", "far", 1],
    ]);
  });

  test("none waits for a host the Hosts filter hides, so the bus never goes there", () => {
    const entries = [entry("e1", "p1"), entry("e2", "p2"), entry("e3", "p3")];
    const riders = islesBinRiders(entries, agents, stopOf, new Set(["local"]));
    expect(
      riders.map(({ entry, stop }) => [entry.id, stop.island.key]),
    ).toEqual([["e1", "local"]]);
    // Control: with "far" shown, its two wait there too.
    expect(
      islesBinRiders(entries, agents, stopOf, everyIsland).map(
        ({ stop }) => stop.island.key,
      ),
    ).toEqual(["local", "far", "far"]);
  });

  test("each in the list is named, waiting or riding, at its island", () => {
    const riders = islesBinRiders(
      [entry("e2", "p2"), { ...entry("e3", "p3"), riding: true }],
      agents.map((a) => ({ ...a, displayLabel: `agent ${a.key}` })),
      stopOf,
      everyIsland,
    );
    const targets = islesRiderTargets(
      riders.map((rider) => ({
        ...rider,
        aboard: rider.entry.riding,
        at: islesStopSpot(rider.stop, rider.slot),
      })),
    );
    expect(
      targets.map(({ key, kind, island, name, item }) => ({
        key,
        kind,
        island,
        name,
        item,
      })),
    ).toEqual([
      {
        key: "rider:e2",
        kind: "rider",
        island: "far",
        name: "agent y, in the bin, waiting at the stop",
        item: "e2",
      },
      {
        key: "rider:e3",
        kind: "rider",
        island: "far",
        name: "agent z, in the bin, riding the bus",
        item: "e3",
      },
    ]);
  });

  test("past the line's length they stand where the last shown one does", () => {
    for (const stop of [route.stops.get("far")!, stopOf(agents[1]!)!]) {
      const last = islesStopSpot(stop, ISLES_STOP_SHOWN - 1);
      expect(islesStopSpot(stop, ISLES_STOP_SHOWN + 3)).toEqual(last);
      expect(islesStopSpot(stop, 0)).not.toEqual(last);
    }
  });
});

test("on one island the bus parks at Apartments' door, sets off at once for the gate's stop across the island, halts at each stop and is home when the trip ends (port-61, owner try 6 items 7 and 13)", () => {
  const layout = layoutIslands([
    {
      key: "local",
      label: "local",
      local: true,
      rooms: Array.from({ length: 17 }, (_, r) => ({
        key: `room-${r}`,
        desks: 1 + (r % 4),
      })),
    },
  ]);
  const bridges = islandBridges(layout);
  const route = islesBusRoute(layout, bridges, islesBeaches(layout, bridges));
  const island = layout.islands[0]!;
  const terminus = toBus(route.terminus!);
  const door = islesDoor(
    island.plots.find((plot) => plot.key === "apartments")!,
  );
  // On the street before Apartments' door.
  expect(route.terminus!.x - island.x).toBeCloseTo(door.x, 6);
  const out = route.terminus!.z - island.z - door.z;
  expect(out).toBeGreaterThan(0);
  expect(out).toBeLessThan(1.2);
  for (const stop of [
    route.stops.get(island.key)!,
    // Every street's stop but the terminus's own, where it parks.
    ...[...route.stops.values()].filter(
      (one) => !one.gate && one.key !== `${island.key}#apartments`,
    ),
  ]) {
    const timeline = townBusTimeline(
      route.graph,
      terminus,
      [{ key: stop.key, at: toBus(stop.halt) }],
      1,
      1,
      60_000,
    );
    const halt = timeline.halts.get(stop.key)!;
    const at = (ms: number) => fromBus(townBusPose(timeline, terminus, ms));
    // To the gate's stop, across the island, it sets off at once; to a
    // near one Town's timeline waits at the door, so it is home on time.
    if (stop.gate) expect(timeline.start).toBeLessThan(5);
    const there = at(halt.open * 1000);
    expect(
      Math.hypot(there.x - stop.halt.x, there.z - stop.halt.z),
    ).toBeLessThan(0.01);
    const home = at(59_999);
    expect(
      Math.hypot(home.x - route.terminus!.x, home.z - route.terminus!.z),
    ).toBeLessThan(0.01);
  }
});

test("the Bus depot stands beside Apartments, its front on the same street, and the bus's terminus is at Apartments' door, its roads clear of the depot's and the Town hall's walls (owner try 6, X27 and item 13)", () => {
  const flats = ISLES_HOME_TOWN.apartments;
  // In Apartments' row, the next building along it, its front in line.
  expect(Math.abs(ISLES_BUS_DEPOT.z - flats.z)).toBeLessThan(1);
  const gap =
    Math.abs(ISLES_BUS_DEPOT.x - flats.x) - (ISLES_BUS_DEPOT.w + flats.w) / 2;
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(2);
  expect(ISLES_BUS_DEPOT.z + ISLES_BUS_DEPOT.d / 2).toBeCloseTo(
    flats.z + flats.d / 2,
    6,
  );
  for (const count of [1, 9, 31]) {
    const { layout, route, road } = world(count);
    const home = layout.islands.find((island) => island.home)!;
    // Its terminus is a stop, at Apartments' door.
    const door = islesDoor(
      home.plots.find((plot) => plot.key === "apartments")!,
    );
    const stop = route.stops.get(`${home.key}#apartments`)!;
    expect(stop.halt).toEqual(route.terminus!);
    expect(route.terminus!.x - home.x).toBeCloseTo(door.x, 6);
    for (const wall of [ISLES_BUS_DEPOT, ISLES_TOWN_HALL])
      for (const point of road) {
        const out = Math.max(
          Math.abs(point.x - home.x - wall.x) - wall.w / 2,
          Math.abs(point.z - home.z - wall.z) - wall.d / 2,
        );
        expect(out).toBeGreaterThan(BUS);
      }
  }
});

test("one riding is aboard only once the bus halts at its stop, and waits there till then (port-62)", () => {
  const layout = layoutIslands([
    {
      key: "local",
      label: "local",
      local: true,
      rooms: Array.from({ length: 17 }, (_, r) => ({
        key: `room-${r}`,
        desks: 1 + (r % 4),
      })),
    },
  ]);
  const bridges = islandBridges(layout);
  const route = islesBusRoute(layout, bridges, islesBeaches(layout, bridges));
  const stop = route.stops.get("local")!;
  const timeline = townBusTimeline(
    route.graph,
    toBus(route.terminus!),
    [{ key: stop.key, at: toBus(stop.halt) }],
    1,
    1,
    60_000,
  );
  const halt = timeline.halts.get(stop.key)!.at;
  // The bus is across the island for most of the trip before it halts.
  expect(halt).toBeGreaterThan(20);
  const riders = [
    { entry: { id: "on", riding: true }, stop },
    { entry: { id: "next", riding: false }, stop },
  ];
  const aboard = (ms: number | null) => [
    ...islesAboard(riders, timeline.halts, ms),
  ];
  expect(aboard(0)).toEqual([]);
  expect(aboard(halt * 1000 - 500)).toEqual([]);
  expect(aboard(halt * 1000)).toEqual(["on"]);
  // Its time out before the service says so: every one riding is aboard.
  expect(aboard(null)).toEqual(["on"]);
  // The stop counts those still there: two, then one once the bus halts.
  const waiting = (ms: number) => {
    const on = islesAboard(riders, timeline.halts, ms);
    return islesStopWaiting(
      riders.map((rider) => ({ ...rider, aboard: on.has(rider.entry.id) })),
    ).get(stop.key);
  };
  expect(waiting(halt * 1000 - 500)).toBe(2);
  expect(waiting(halt * 1000)).toBe(1);
});
