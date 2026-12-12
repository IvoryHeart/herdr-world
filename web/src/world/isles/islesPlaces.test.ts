import { describe, expect, test } from "bun:test";
import { RECEPTION_QUEUE_SLOTS } from "../spatial/agentPlaces";
import { TOWN_DESK_COLUMNS, townRoomRows } from "../spatial/roomDesks";
import {
  type IslandInput,
  islandBridges,
  islesTowerCells,
  layoutIslands,
} from "../spatial/islands";
import {
  benchCount,
  benchSpot,
  deskSpot,
  gateAngle,
  houseSize,
  islesBeaches,
  islesJoinsLast,
  ISLES_TOWER_DESK,
  islesRoads,
  loungeSpot,
  queueSpot,
  receptionSpot,
  shoreWobble,
  TOWER_DEPTH,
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
  const shore = shape.radius + shoreWobble(shape)(Math.atan2(at.z, at.x));
  // The grass stops a metre inside the shore: the beach is the band between.
  expect(r).toBeLessThan(shore);
  expect(r).toBeGreaterThan(shore - 1.2);
  for (const plot of shape.plots)
    expect(
      Math.max(Math.abs(at.x - plot.x), Math.abs(at.z - plot.z)),
    ).toBeGreaterThan(1.6);
}

/** `count` groups, the first local, with 0–24 rooms each. */
const groups = (count: number): IslandInput[] =>
  Array.from({ length: count }, (_, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: g === 0,
    rooms: Array.from({ length: [1, 4, 0, 9, 2, 24, 3][g % 7]! }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 2 + ((g + r * 3) % 8),
    })),
  }));

/** Distance from point p to the segment a–b, in the plane. */
function toSegment(
  p: { x: number; z: number },
  a: { x: number; z: number },
  b: { x: number; z: number },
) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)),
  );
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

describe("the beach: reception, queue and lounge", () => {
  for (const count of [1, 9, 30, 31])
    test(`${count} groups: everything stands on the beach, clear of plots, each other and every bridge`, () => {
      const layout = layoutIslands(groups(count));
      const bridges = islandBridges(layout);
      const beaches = islesBeaches(layout, bridges);
      const shown = () => true;
      const roads = islesRoads(layout, bridges, shown);
      for (const shape of layout.islands) {
        const beach = beaches.get(shape.key)!;
        const rooms = shape.plots.filter(
          (plot) => plot.kind !== "civic",
        ).length;
        const benches = benchCount(beach, rooms * 3);
        // Every lounge spot the rooms give has a seat: six to a table.
        expect(benches * 6).toBeGreaterThanOrEqual(rooms * 3);
        // The queue's first slots stand on the bridge into the gate (T4),
        // the rest on the beach.
        const queued = Array.from(
          { length: RECEPTION_QUEUE_SLOTS },
          (_, slot) => queueSpot(beach, slot),
        );
        const onDeck = queued.slice(0, beach.deck.length);
        const own = roads.find((road) => road.bridge.island === shape.key);
        if (own) {
          expect(onDeck.length).toBeGreaterThan(0);
          const length = Math.hypot(
            own.end.x - own.start.x,
            own.end.z - own.start.z,
          );
          for (const at of onDeck) {
            const world = { x: at.x + shape.x, z: at.z + shape.z };
            // On the deck (1.3 m wide at its narrowest), inside its rails…
            expect(toSegment(world, own.start, own.end)).toBeLessThan(0.65);
            // …past the gatehouse and short of the far island's beach.
            const fromEnd = Math.hypot(
              world.x - own.end.x,
              world.z - own.end.z,
            );
            expect(fromEnd).toBeGreaterThan(1.5);
            expect(fromEnd).toBeLessThan(length - 1.1);
          }
        } else expect(onDeck).toEqual([]);
        const spots = [
          { at: receptionSpot(beach), half: 0.85 },
          ...queued.slice(onDeck.length).map((at) => ({ at, half: 0.2 })),
          ...Array.from({ length: benches }, (_, n) => ({
            at: benchSpot(beach, n),
            half: 0.8,
          })),
          ...Array.from({ length: rooms * 3 }, (_, spot) => ({
            at: loungeSpot(beach, spot),
            half: 0.2,
          })),
        ];
        for (const { at } of spots) onBeach(at, shape);
        // No two spots share a place, on the beach or the deck.
        const placed = [...spots, ...onDeck.map((at) => ({ at, half: 0.2 }))];
        for (let a = 0; a < placed.length; a++)
          for (let b = a + 1; b < placed.length; b++)
            expect(
              Math.hypot(
                placed[a]!.at.x - placed[b]!.at.x,
                placed[a]!.at.z - placed[b]!.at.z,
              ),
            ).toBeGreaterThan(0.3);
        // No deck (its widest, 1.4 m either side) runs through a spot.
        for (const road of roads) {
          if (
            road.bridge.from !== shape.key &&
            road.bridge.island !== shape.key
          )
            continue;
          for (const { at, half } of spots) {
            const world = { x: at.x + shape.x, z: at.z + shape.z };
            expect(toSegment(world, road.start, road.end)).toBeGreaterThan(
              1.4 + half,
            );
          }
        }
      }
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
  test("a room of sixteen tabs, some of two panes, stands Town's desktop rows of five as floors, each floor one row, its desks inside the walls and apart (port-67, the real shape)", () => {
    // Sixteen tabs; tabs 3, 8 and 13 hold a second pane with its agent.
    const tabs = Array.from({ length: 16 }, (_, tab) =>
      [3, 8, 13].includes(tab) ? [tab, tab] : [tab],
    ).flat();
    const keys = Array.from({ length: 16 }, (_, tab) => `t${tab}`);
    const rows = townRoomRows(keys, TOWN_DESK_COLUMNS.wide, new Map());
    // Town's rows on a desktop: five, five, five, one.
    expect(rows.map((row) => row.length)).toEqual([5, 5, 5, 1]);
    const inputs: IslandInput[] = [
      {
        key: "home",
        label: "home",
        local: true,
        rooms: [
          { key: "r", desks: tabs.length, tower: islesTowerCells(tabs, rows) },
        ],
      },
    ];
    const plot = layoutIslands(inputs).islands[0]!.plots.find(
      (one) => one.key === "r",
    )!;
    expect(plot.floors).toBe(4);
    const spots = tabs.map((_, unit) => deskSpot(plot, unit, tabs));
    // Each Town row on one floor of its own, in order from the top.
    const floorOf = (tab: number) =>
      Math.round(spots[tabs.indexOf(tab)]!.seat.y * 100);
    for (const row of rows) expect(new Set(row.map(floorOf)).size).toBe(1);
    expect(new Set(rows.map((row) => floorOf(row[0]!))).size).toBe(4);
    // A floor of five: each desk inside the walls, none touching the next.
    const firstFloor = rows[0]!.map((tab) => spots[tabs.indexOf(tab)]!);
    for (const spot of firstFloor) {
      const desk = spot.desk!;
      expect(Math.abs(desk.x - plot.x) + desk.width / 2).toBeLessThan(
        TOWER_WIDTH / 2 - 0.15,
      );
    }
    for (let k = 1; k < firstFloor.length; k++)
      expect(
        firstFloor[k]!.desk!.x -
          firstFloor[k - 1]!.desk!.x -
          firstFloor[k]!.desk!.width,
      ).toBeGreaterThan(0.03);
  });

  test("a house's desks sit inside its walls and light the nearest wall", () => {
    const { island: shape } = island(1, 6);
    const plot = shape.plots[0]!;
    const { w, d } = houseSize(plot);
    for (let desk = 0; desk < 6; desk++) {
      const { seat, window } = deskSpot(plot, desk, 6);
      expect(Math.abs(seat.x - plot.x)).toBeLessThan(w / 2);
      expect(Math.abs(seat.z - plot.z)).toBeLessThan(d / 2);
      // In a side wall, beside its desk's row.
      expect(Math.abs(window.x - plot.x)).toBeGreaterThan(w / 2);
      expect(Math.abs(window.z - plot.z)).toBeLessThan(d / 2);
    }
  });

  test("a tower's windows are on its front, four to a storey (a Town row, port-64 X16)", () => {
    const { island: shape } = island(1, 12);
    const plot = shape.plots[0]!;
    expect(plot.kind).toBe("tower");
    const floors = new Set<number>();
    for (let desk = 0; desk < 12; desk++) {
      const { window } = deskSpot(plot, desk, 12);
      expect(window.z - plot.z).toBeGreaterThan(TOWER_DEPTH / 2);
      floors.add(Math.round(window.y * 100));
    }
    expect(floors.size).toBe(3);
  });

  test("a tower's first tabs are on its top floor, left to right, each floor holding Town's row; a tab's two panes are one desk with two monitors side by side, never two desks (port-66, X16)", () => {
    // Town's rows of a room of seven tabs, the third with two panes: the
    // first row's four desks on one floor, then a floor each.
    const tabs = [0, 1, 2, 2, 3, 4, 5, 6];
    const inputs: IslandInput[] = [
      {
        key: "home",
        label: "home",
        local: true,
        rooms: [
          {
            key: "r",
            desks: 8,
            tower: islesTowerCells(tabs, [[0, 1, 2], [3, 4, 5], [6]]),
          },
        ],
      },
    ];
    const plot = layoutIslands(inputs).islands[0]!.plots.find(
      (one) => one.key === "r",
    )!;
    expect(plot.kind).toBe("tower");
    const spots = tabs.map((_, unit) => deskSpot(plot, unit, tabs).seat);
    const storey = (unit: number) => Math.round(spots[unit]!.y * 100);
    // Tab 0's desk highest, tab 6's lowest: Town's order from the top.
    const heights = [...new Set(tabs.map((_, unit) => storey(unit)))];
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect(heights).toHaveLength(plot.floors);
    expect(storey(0)).toBe(heights[0]!);
    expect(storey(7)).toBe(heights.at(-1)!);
    // Each floor's desks left to right in Town's order.
    for (let unit = 1; unit < tabs.length; unit++)
      if (storey(unit) === storey(unit - 1))
        expect(spots[unit]!.x).toBeGreaterThan(spots[unit - 1]!.x);
    // Tab 2's two panes stand on one desk: the first draws it, both
    // monitors narrower than a whole one, side by side within its flat.
    const two = [2, 3].map((unit) => deskSpot(plot, unit, tabs));
    expect(two.map((spot) => spot.desk?.first)).toEqual([true, false]);
    expect(two[0]!.desk!.x).toBe(two[1]!.desk!.x);
    expect(two[0]!.window.x).toBe(two[1]!.window.x);
    for (const spot of two) {
      expect(spot.monitor).toBeLessThan(1);
      expect(Math.abs(spot.seat.x - spot.desk!.x)).toBeLessThan(
        ISLES_TOWER_DESK / 2,
      );
    }
    // A tab of one pane has its own desk, whole.
    expect(deskSpot(plot, 1, tabs).desk).toBeUndefined();
    expect(deskSpot(plot, 1, tabs).monitor).toBeUndefined();
    // Nothing joins in a tower: one desk a tab already.
    expect(
      tabs.map((_, unit) => islesJoinsLast(plot, tabs, unit)).some(Boolean),
    ).toBe(false);
  });
});

describe("the Hosts filter moves nothing (design D3)", () => {
  const layout = layoutIslands(groups(31));
  const bridges = islandBridges(layout);
  const beaches = islesBeaches(layout, bridges);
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
        expect(Math.cos(landing - beaches.get(island.key)!.gate)).toBeCloseTo(
          1,
          6,
        );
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
