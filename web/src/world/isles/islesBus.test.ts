import { describe, expect, test } from "bun:test";
import type { BinEntry } from "../../../../shared/bin";
import { townBusWay } from "../spatial/busDrive";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import {
  fromBus,
  ISLES_STOP_SHOWN,
  islesBinRiders,
  islesBusRoute,
  islesStopSpot,
  toBus,
} from "./islesBus";
import {
  benchCount,
  benchSpot,
  islesBeaches,
  queueSpot,
  receptionSpot,
} from "./islesPlaces";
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
    for (const b of list)
      if (b > a)
        road.push(
          ...along(
            fromBus(route.graph.nodes[a]!),
            fromBus(route.graph.nodes[b]!),
          ),
        );
  });
  // Every beach spot, in world metres, with its half size.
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
      ...Array.from({ length: benchCount(beach, 60) }, (_, n) =>
        at(benchSpot(beach, n), FIGURE),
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
