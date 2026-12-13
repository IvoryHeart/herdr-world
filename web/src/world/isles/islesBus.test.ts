import { islesLoungeSeat } from "./islesLounge";
import { describe, expect, test } from "bun:test";
import type { BinEntry } from "../../../../shared/bin";
import { townBusPose, townBusTimeline, townBusWay } from "../spatial/busDrive";
import {
  type IslandInput,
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
  islesStopSpot,
  toBus,
} from "./islesBus";
import { islesBeaches, queueSpot, receptionSpot } from "./islesPlaces";
import { islesRiderTargets } from "./islesTargets";

/*
 * The bin bus's roads in the World view (world-view design D9): every
 * island's stop is reached from the terminus, the bus never drives over a
 * plot or through the reception, its queue or the lounge, and those waiting
 * stand clear of all of them and of the road.
 */

const groups = (count: number): IslandInput[] =>
  Array.from({ length: count }, (_, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: g === 0,
    rooms: Array.from({ length: [6, 4, 0, 9, 2, 24, 3][g % 7]! }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 2 + ((g + r * 3) % 8),
    })),
  }));

/** A plot's pad: half its side, in metres (spatial/islands.ts). */
const PAD = 1.6;
/** Half the bus's width, and a figure's. */
const BUS = 0.3;
const FIGURE = 0.25;

function along(a: { x: number; z: number }, b: { x: number; z: number }) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
  return Array.from({ length: n + 1 }, (_, k) => ({
    x: a.x + ((b.x - a.x) * k) / n,
    z: a.z + ((b.z - a.z) * k) / n,
  }));
}

function world(count: number) {
  const layout = layoutIslands(groups(count));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
  const route = islesBusRoute(layout, bridges, beaches);
  // Every road, in metres, sampled.
  const road: { x: number; z: number }[] = [];
  route.graph.next.forEach((list, a) => {
    // Each road once, a one-way road too.
    for (const b of list)
      if (b > a || !route.graph.next[b]!.includes(a))
        road.push(
          ...along(
            fromBus(route.graph.nodes[a]!),
            fromBus(route.graph.nodes[b]!),
          ),
        );
  });
  // Every beach spot and the lounge's, in world metres, with its half size.
  const spots = layout.islands.flatMap((island) => {
    const beach = beaches.get(island.key)!;
    const at = (spot: { x: number; z: number }, half: number) => ({
      x: island.x + spot.x,
      z: island.z + spot.z,
      half,
    });
    return [
      at(receptionSpot(beach), 0.85),
      ...beach.queue.map((_, n) => at(queueSpot(beach, n), FIGURE)),
      // The lounge, in the island's centre (owner try 6, item 1).
      ...Array.from({ length: 60 }, (_, n) =>
        at(islesLoungeSeat(island, n).spot, FIGURE),
      ),
    ];
  });
  const pads = layout.islands.flatMap((island) =>
    island.plots.map((plot) => ({
      x: island.x + plot.x,
      z: island.z + plot.z,
    })),
  );
  return { layout, route, road, spots, pads };
}

const outsidePad = (
  point: { x: number; z: number },
  pad: { x: number; z: number },
) => Math.max(Math.abs(point.x - pad.x), Math.abs(point.z - pad.z)) - PAD;

describe("the bin bus's roads", () => {
  for (const count of [1, 2, 3, 9, 30, 31])
    test(`${count} groups: every stop is reached, and the road keeps clear of plots and the beach`, () => {
      const { route, road, spots, pads, layout } = world(count);
      expect(route.stops.size).toBe(layout.islands.length);
      const way = townBusWay(
        route.graph,
        toBus(route.terminus!),
        [...route.stops.values()].map((stop) => ({
          key: stop.key,
          at: toBus(stop.halt),
        })),
      );
      expect(new Set(way.order)).toEqual(new Set(route.stops.keys()));
      for (const point of road) {
        for (const pad of pads)
          expect(outsidePad(point, pad)).toBeGreaterThan(BUS + 0.2);
        for (const spot of spots)
          expect(
            Math.hypot(point.x - spot.x, point.z - spot.z),
          ).toBeGreaterThan(spot.half + BUS);
      }
    });

  for (const count of [1, 9, 31])
    test(`${count} groups: those waiting stand clear of the road, the plots and the beach`, () => {
      const { route, road, spots, pads } = world(count);
      for (const stop of route.stops.values())
        for (let slot = 0; slot < ISLES_STOP_SHOWN; slot++) {
          const at = islesStopSpot(stop, slot);
          for (const point of road)
            expect(Math.hypot(point.x - at.x, point.z - at.z)).toBeGreaterThan(
              BUS + FIGURE - 0.05,
            );
          for (const pad of pads)
            expect(outsidePad(at, pad)).toBeGreaterThan(FIGURE);
          for (const spot of spots)
            expect(Math.hypot(at.x - spot.x, at.z - spot.z)).toBeGreaterThan(
              spot.half + FIGURE,
            );
        }
    });
});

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

  test("each waits at the stop of its room's island, in the bin's order", () => {
    const riders = islesBinRiders(
      [
        entry("e3", "p3"),
        entry("e1", "p1"),
        entry("e2", "p2"),
        entry("e4", "p4", 2),
      ],
      agents,
      layout,
      route.stops,
      everyIsland,
    );
    // p4's runtime generation changed: not that agent.
    expect(
      riders.map(({ entry, agent, stop, slot }) => [
        entry.id,
        agent.key,
        stop.key,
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
    const riders = islesBinRiders(
      entries,
      agents,
      layout,
      route.stops,
      new Set(["local"]),
    );
    expect(riders.map(({ entry, stop }) => [entry.id, stop.key])).toEqual([
      ["e1", "local"],
    ]);
    // Control: with "far" shown, its two wait there too.
    expect(
      islesBinRiders(entries, agents, layout, route.stops, everyIsland).map(
        ({ stop }) => stop.key,
      ),
    ).toEqual(["local", "far", "far"]);
  });

  test("each in the list is named, waiting or riding, at its island", () => {
    const riders = islesBinRiders(
      [entry("e2", "p2"), { ...entry("e3", "p3"), riding: true }],
      agents.map((a) => ({ ...a, displayLabel: `agent ${a.key}` })),
      layout,
      route.stops,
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
    const stop = route.stops.get("far")!;
    const last = islesStopSpot(stop, ISLES_STOP_SHOWN - 1);
    expect(islesStopSpot(stop, ISLES_STOP_SHOWN + 3)).toEqual(last);
    expect(islesStopSpot(stop, 0)).not.toEqual(last);
  });
});

test("on one island the bus drives its ring road once round to the stop by its terminus and back, not a hop (port-61)", () => {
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
  const stop = route.stops.get(island.key)!;
  // The case reported: the stop stands by the terminus.
  expect(
    Math.hypot(
      stop.halt.x - route.terminus!.x,
      stop.halt.z - route.terminus!.z,
    ),
  ).toBeLessThan(island.radius / 4);
  const timeline = townBusTimeline(
    route.graph,
    terminus,
    [{ key: stop.key, at: toBus(stop.halt) }],
    1,
    1,
    60_000,
  );
  const halt = timeline.halts.get(stop.key)!;
  // It sets off at once, and is across its island before it halts.
  const at = (ms: number) => fromBus(townBusPose(timeline, terminus, ms));
  const far = Math.max(
    ...Array.from({ length: 40 }, (_, n) => {
      const p = at((halt.at * 1000 * n) / 40);
      return Math.hypot(p.x - route.terminus!.x, p.z - route.terminus!.z);
    }),
  );
  expect(far).toBeGreaterThan(island.radius);
  expect(timeline.start).toBeLessThan(5);
  // It halts at its stop and is home when the trip ends.
  const there = at(halt.open * 1000);
  expect(Math.hypot(there.x - stop.halt.x, there.z - stop.halt.z)).toBeLessThan(
    0.01,
  );
  const home = at(59_999);
  expect(
    Math.hypot(home.x - route.terminus!.x, home.z - route.terminus!.z),
  ).toBeLessThan(0.01);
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
