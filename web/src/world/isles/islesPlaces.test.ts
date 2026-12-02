import { describe, expect, test } from "bun:test";
import { RECEPTION_QUEUE_SLOTS } from "../spatial/agentPlaces";
import {
  type IslandInput,
  islandBridges,
  layoutIslands,
} from "../spatial/islands";
import {
  benchCount,
  deskSpot,
  gateAngle,
  HOUSE_WIDTH,
  islandGates,
  islesRoads,
  loungeSpot,
  queueSpot,
  receptionSpot,
  shoreWobble,
  TOWER_WIDTH,
} from "./islesPlaces";

/*
 * Where things stand on an island (world-view design D3, D8): the
 * reception, its queue and the lounge on the beach band, clear of every
 * plot and of each other; desks inside their house's walls; a tower's
 * windows on its front.
 */

function island(rooms: number, desks = 4) {
  const input: IslandInput[] = [
    { key: "home", label: "home", local: true, rooms: [] },
    {
      key: `isle-${rooms}`,
      label: "isle",
      local: false,
      rooms: Array.from({ length: rooms }, (_, r) => ({
        key: `room-${r}`,
        desks,
      })),
    },
  ];
  const layout = layoutIslands(input);
  return { island: layout.islands[1]!, home: layout.islands[0]! };
}

function onBeach(
  at: { x: number; z: number },
  shape: ReturnType<typeof island>["island"],
) {
  const r = Math.hypot(at.x, at.z);
  const shore = shape.radius + shoreWobble(shape.key)(Math.atan2(at.z, at.x));
  // The grass stops a metre inside the shore: the beach is the band between.
  expect(r).toBeLessThan(shore);
  expect(r).toBeGreaterThan(shore - 1.2);
  for (const plot of shape.plots)
    expect(
      Math.max(Math.abs(at.x - plot.x), Math.abs(at.z - plot.z)),
    ).toBeGreaterThan(1.6);
}

describe("the beach: reception, queue and lounge", () => {
  for (const rooms of [0, 1, 4, 9, 24])
    test(`${rooms} rooms: everything stands on the beach, clear of plots and of each other`, () => {
      const { island: shape, home } = island(rooms);
      const gate = gateAngle(shape, home);
      const spots = [
        receptionSpot(shape, gate),
        ...Array.from({ length: RECEPTION_QUEUE_SLOTS }, (_, slot) =>
          queueSpot(shape, gate, slot),
        ),
        ...Array.from({ length: rooms * 3 }, (_, spot) =>
          loungeSpot(shape, gate, spot),
        ),
      ];
      for (const spot of spots) onBeach(spot, shape);
      // Every lounge spot the rooms give has a bench seat.
      expect(benchCount(shape, rooms * 3) * 3).toBeGreaterThanOrEqual(
        rooms * 3,
      );
      // No two spots share a place.
      for (let a = 0; a < spots.length; a++)
        for (let b = a + 1; b < spots.length; b++)
          expect(
            Math.hypot(spots[a]!.x - spots[b]!.x, spots[a]!.z - spots[b]!.z),
          ).toBeGreaterThan(0.3);
    });

  test("the gate faces the island its bridge comes from", () => {
    const { island: shape, home } = island(3);
    const gate = gateAngle(shape, home);
    expect(Math.cos(gate)).toBeCloseTo(
      (home.x - shape.x) / Math.hypot(home.x - shape.x, home.z - shape.z),
    );
    expect(gateAngle(home, null)).toBeCloseTo(Math.PI / 2);
  });
});

describe("desks and windows", () => {
  test("a house's desks sit inside its walls and light the nearest wall", () => {
    const { island: shape } = island(1, 6);
    const plot = shape.plots[0]!;
    for (let desk = 0; desk < 6; desk++) {
      const { seat, window } = deskSpot(plot, desk, 6);
      expect(Math.abs(seat.x - plot.x)).toBeLessThan(HOUSE_WIDTH / 2);
      expect(Math.abs(seat.z - plot.z)).toBeLessThan(HOUSE_WIDTH / 2);
      expect(
        Math.max(Math.abs(window.x - plot.x), Math.abs(window.z - plot.z)),
      ).toBeGreaterThan(HOUSE_WIDTH / 2);
    }
  });

  test("a tower's windows are on its front, three to a storey", () => {
    const { island: shape } = island(1, 12);
    const plot = shape.plots[0]!;
    expect(plot.kind).toBe("tower");
    const floors = new Set<number>();
    for (let desk = 0; desk < 12; desk++) {
      const { window } = deskSpot(plot, desk, 12);
      expect(window.z - plot.z).toBeGreaterThan(TOWER_WIDTH / 2);
      floors.add(Math.round(window.y * 100));
    }
    expect(floors.size).toBe(4);
  });
});

describe("the Hosts filter moves nothing (design D3)", () => {
  /** `count` groups, the first local, with 1–8 rooms each. */
  const groups = (count: number): IslandInput[] =>
    Array.from({ length: count }, (_, g) => ({
      key: `group-${g}`,
      label: `host ${g}`,
      local: g === 0,
      rooms: Array.from({ length: 1 + ((g * 5) % 8) }, (_, r) => ({
        key: `group-${g}-room-${r}`,
        desks: 2 + ((g + r * 3) % 8),
      })),
    }));
  const layout = layoutIslands(groups(31));
  const bridges = islandBridges(layout);
  const gates = islandGates(layout, bridges);
  const filters: [string, (index: number) => boolean][] = [
    ["nothing hidden", () => true],
    ["every third island hidden", (index) => index % 3 !== 1],
    ["only the outer ring shown", (index) => index === 0 || index > 8],
    ["only home shown", (index) => index === 0],
  ];

  for (const [name, keep] of filters)
    test(`${name}: every shown island's road reaches home, landing at its gate`, () => {
      const shownKeys = new Set(
        layout.islands.filter((_, index) => keep(index)).map(({ key }) => key),
      );
      const shown = (island: { key: string; home: boolean }) =>
        island.home || shownKeys.has(island.key);
      const roads = islesRoads(layout, bridges, shown);
      const roadOf = new Map(roads.map((road) => [road.bridge.island, road]));
      const byKey = new Map(
        layout.islands.map((island) => [island.key, island]),
      );
      for (const island of layout.islands) {
        if (!shown(island) || island.home) continue;
        // Along the same tree, whatever is hidden: causeways only where hidden.
        let at = island.key;
        for (
          let n = 0;
          n <= layout.islands.length && !byKey.get(at)!.home;
          n++
        ) {
          const road = roadOf.get(at)!;
          expect(road.causeway).toBe(!shown(byKey.get(at)!));
          at = road.bridge.from;
        }
        expect(byKey.get(at)!.home).toBe(true);
        // The road lands on the island's beach where its gate faces.
        const road = roadOf.get(island.key)!;
        const landing = Math.atan2(
          road.end.z - island.z,
          road.end.x - island.x,
        );
        expect(Math.cos(landing - gates.get(island.key)!)).toBeCloseTo(1, 6);
      }
      // A hidden island's bridge is drawn only on a shown island's road.
      const onRoads = new Set<string>();
      for (const island of layout.islands)
        if (shown(island))
          for (
            let road = roadOf.get(island.key);
            road;
            road = roadOf.get(road.bridge.from)
          )
            onRoads.add(road.bridge.island);
      expect(new Set(roadOf.keys())).toEqual(onRoads);
    });
});
