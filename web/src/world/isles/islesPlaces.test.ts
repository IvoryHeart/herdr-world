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
  deskSpot,
  gateAngle,
  houseSize,
  islesBeaches,
  islesJoinsLast,
  islesOfficePlan,
  islesRoads,
  queueSpot,
  receptionSpot,
  shoreWobble,
  TOWER_DEPTH,
  TOWER_WIDTH,
} from "./islesPlaces";

/*
 * Where things stand on an island (world-view design D3, D8): the
 * reception and its queue on the beach band, clear of every
 * plot and of each other; desks inside their house's walls; an
 * office's windows round its walls, its desks in Town's rows on one floor.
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

describe("the beach: reception and queue", () => {
  for (const count of [1, 9, 30, 31])
    test(`${count} groups: everything stands on the beach, clear of plots, each other and every bridge`, () => {
      const layout = layoutIslands(groups(count));
      const bridges = islandBridges(layout);
      const beaches = islesBeaches(layout, bridges);
      const shown = () => true;
      const roads = islesRoads(layout, bridges, shown);
      for (const shape of layout.islands) {
        const beach = beaches.get(shape.key)!;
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
  test("a room of sixteen tabs, some of two panes, stands Town's desktop rows of five as rows on one floor, its desks inside the walls and apart (port-67, the real shape)", () => {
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
    expect(plot.floors).toBe(1);
    const plan = islesOfficePlan(plot);
    const seat = (tab: number) => plan.seats[tabs.indexOf(tab)]!;
    // Each of Town's rows is a row, in order from the back.
    const lines = rows.map((row) => new Set(row.map((tab) => seat(tab).z)));
    expect(lines.map((line) => line.size)).toEqual([1, 1, 1, 1]);
    const depths = lines.map((line) => [...line][0]!);
    for (let k = 1; k < depths.length; k++)
      expect(depths[k]! - depths[k - 1]!).toBeGreaterThan(1);
    // Every desk inside the walls, none touching the next, its panes on it.
    for (const row of rows)
      row.forEach((tab, k) => {
        const { desk, z } = seat(tab);
        expect(Math.abs(desk.x) + desk.width / 2).toBeLessThan(
          plan.floor.w / 2,
        );
        expect(Math.abs(z)).toBeLessThan(plan.floor.d / 2);
        if (!k) return;
        const last = seat(row[k - 1]!).desk;
        expect(
          desk.x - desk.width / 2 - last.x - last.width / 2,
        ).toBeGreaterThan(0.03);
      });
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

  test("a closed office's windows stand round its walls, one a desk, none over another", () => {
    const { island: shape } = island(1, 12);
    const plot = shape.plots[0]!;
    expect(plot).toMatchObject({ kind: "tower", floors: 1 });
    const windows = Array.from(
      { length: 12 },
      (_, desk) => deskSpot(plot, desk, 12).window,
    );
    for (const window of windows) {
      // On a wall, a hair out of it, facing out.
      const x = Math.abs(window.x - plot.x) - TOWER_WIDTH / 2;
      const z = Math.abs(window.z - plot.z) - TOWER_DEPTH / 2;
      expect(Math.max(x, z)).toBeGreaterThan(0);
      expect(Math.max(x, z)).toBeLessThan(0.05);
    }
    // The row nearest the street is lit on the front.
    expect(
      windows.filter((one) => one.z - plot.z > TOWER_DEPTH / 2),
    ).toHaveLength(4);
    const places = windows.map(({ x, y, z }) =>
      [x, y, z].map((n) => n.toFixed(2)).join(),
    );
    expect(new Set(places).size).toBe(12);
  });

  test("an office holds Town's rows on one floor, the first at the back, left to right; a tab's two panes are one desk with two monitors side by side, never two desks (port-66, X16)", () => {
    // Town's rows of a room of seven tabs, the third with two panes.
    const tabs = [0, 1, 2, 2, 3, 4, 5, 6];
    const town = [[0, 1, 2], [3, 4, 5], [6]];
    const inputs: IslandInput[] = [
      {
        key: "home",
        label: "home",
        local: true,
        rooms: [
          {
            key: "r",
            desks: 8,
            tower: islesTowerCells(tabs, town),
          },
        ],
      },
    ];
    const plot = layoutIslands(inputs).islands[0]!.plots.find(
      (one) => one.key === "r",
    )!;
    expect(plot).toMatchObject({ kind: "tower", floors: 1 });
    const plan = islesOfficePlan(plot);
    const spots = tabs.map((_, unit) => deskSpot(plot, unit, tabs));
    // Its places are the open floor's, drawn in to the closed walls, and all
    // stand on the one floor: each desk where its own is on the open floor at
    // the walls' scale, and its panes round its middle, as small as it is.
    expect(new Set(spots.map(({ seat }) => seat.y)).size).toBe(1);
    spots.forEach(({ seat }, unit) => {
      const open = plan.seats[unit]!;
      const { size = 1 } = spots[unit]!;
      const middle = (open.desk.x * (TOWER_WIDTH - 0.2)) / plan.floor.w;
      expect(seat.x - plot.x).toBeCloseTo(
        middle + (open.x - open.desk.x) * size,
        9,
      );
      expect(
        ((seat.z - plot.z) * plan.floor.d) / (TOWER_DEPTH - 0.2),
      ).toBeCloseTo(open.z, 9);
    });
    // Drawn that small, every desk with its chair lies inside the walls and
    // none touches another.
    const tops = spots.flatMap(({ seat, size = 1 }, unit) => {
      const { desk, first } = plan.seats[unit]!;
      if (!first) return [];
      const x = (desk.x * (TOWER_WIDTH - 0.2)) / plan.floor.w;
      const half = (desk.width * size) / 2;
      const z = seat.z - plot.z;
      return [
        { x0: x - half, x1: x + half, z0: z - 0.6 * size, z1: z + 0.2 * size },
      ];
    });
    expect(tops).toHaveLength(new Set(tabs).size);
    for (const top of tops) {
      expect(top.x0).toBeGreaterThan(-TOWER_WIDTH / 2);
      expect(top.x1).toBeLessThan(TOWER_WIDTH / 2);
      expect(top.z0).toBeGreaterThan(-TOWER_DEPTH / 2);
      expect(top.z1).toBeLessThan(TOWER_DEPTH / 2);
      for (const other of tops)
        if (other !== top)
          expect(
            top.x1 <= other.x0 ||
              other.x1 <= top.x0 ||
              top.z1 <= other.z0 + 1e-9 ||
              other.z1 <= top.z0 + 1e-9,
          ).toBe(true);
    }
    // A row of desks per row of Town's, in its order from the back, each
    // left to right.
    const lines = [...new Set(plan.seats.map(({ z }) => z))];
    expect(lines).toEqual([...lines].sort((a, b) => a - b));
    expect(
      lines.map((z) => [
        ...new Set(
          tabs
            .map((tab, unit) => ({ tab, ...plan.seats[unit]! }))
            .filter((one) => one.z === z)
            .sort((a, b) => a.x - b.x)
            .map(({ tab }) => tab),
        ),
      ]),
    ).toEqual(town);
    // Tab 2's two panes stand at one desk: the first draws it, whole
    // monitors side by side on it, a window each.
    const two = [spots[2]!, spots[3]!];
    expect(two.map((spot) => spot.desk?.first)).toEqual([true, false]);
    expect(two[0]!.desk!.x).toBe(two[1]!.desk!.x);
    expect(two[0]!.window.x).toBe(two[1]!.window.x);
    for (const unit of [2, 3]) {
      const { x, desk } = plan.seats[unit]!;
      expect(spots[unit]!.monitor).toBe(1);
      expect(Math.abs(x - desk.x) + 0.3).toBeLessThanOrEqual(desk.width / 2);
    }
    // A tab of one pane has its own desk, whole.
    expect(spots[1]!.desk).toBeUndefined();
    expect(spots[1]!.monitor).toBeUndefined();
    // Nothing joins in an office: one desk a tab already.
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
