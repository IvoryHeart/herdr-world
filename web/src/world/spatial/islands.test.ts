import { describe, expect, test } from "bun:test";
import { islandCoast } from "./islandCoast";
import {
  ISLES_BUS_DEPOT,
  ISLES_HOME_STREETS,
  ISLES_HOME_TOWN,
  ISLES_TOWN_HALL,
  plotRect,
  archipelagoKey,
  ISLES_GAP,
  ISLES_SLOT_RADIUS,
  type IslandInput,
  type IslandLayout,
  islandBridges,
  islandInputs,
  islandsShown,
  islesDeskGrid,
  islesTowerCells,
  islandGroundRects,
  layoutIslands,
  publishedHostIslandKey,
  spiralCell,
} from "./islands";
import { ISLES_CIVIC_PLACES } from "./civicPlaces";
import { readPublishedHosts } from "./publishedHosts";

/** `count` groups, the first local, with 1–8 rooms of 2–9 tabs each. */
function groups(count: number, local = true): IslandInput[] {
  return Array.from({ length: count }, (_, g) => ({
    key: `group-${g}`,
    label: `host ${g}`,
    local: local && g === 0,
    rooms: Array.from({ length: 1 + ((g * 5) % 8) }, (_, r) => ({
      key: `group-${g}-room-${r}`,
      desks: 2 + ((g + r * 3) % 8),
    })),
  }));
}

const byKey = (islands: readonly IslandLayout[]) =>
  new Map(islands.map((island) => [island.key, island]));

/** The coasts drawn (islandCoast.ts) stand at least a gap apart, sampled finely. */
function expectApart(islands: readonly IslandLayout[]) {
  const coasts = islands.map((island) =>
    islandCoast(island.key, islandGroundRects(island), island.radius),
  );
  const nearest = (from: number, to: number) => {
    let least = Infinity;
    for (let k = 0; k < 360; k++) {
      const angle = (k / 360) * Math.PI * 2;
      const r = coasts[from]!(angle);
      const x = islands[from]!.x + Math.cos(angle) * r - islands[to]!.x;
      const z = islands[from]!.z + Math.sin(angle) * r - islands[to]!.z;
      least = Math.min(least, Math.hypot(x, z) - coasts[to]!(Math.atan2(z, x)));
    }
    return least;
  };
  for (let a = 0; a < islands.length; a++)
    for (let b = a + 1; b < islands.length; b++) {
      // Sampled 48 rays a side in the layout: allow its chord's sag.
      expect(nearest(a, b)).toBeGreaterThanOrEqual(ISLES_GAP * 0.9);
      expect(nearest(b, a)).toBeGreaterThanOrEqual(ISLES_GAP * 0.9);
    }
}

describe("square spiral", () => {
  test("cells are distinct and the first nine fill a 3 by 3 block", () => {
    const cells = Array.from({ length: 49 }, (_, n) => spiralCell(n).join());
    expect(new Set(cells).size).toBe(49);
    for (let n = 0; n < 9; n++) {
      const [x, z] = spiralCell(n);
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(1);
    }
    for (let n = 9; n < 25; n++) {
      const [x, z] = spiralCell(n);
      expect(Math.max(Math.abs(x), Math.abs(z))).toBe(2);
    }
  });
});

describe("archipelago layout", () => {
  for (const count of [1, 9, 30, 31])
    test(`${count} groups: deterministic, home first, no overlaps`, () => {
      const input = groups(count);
      const layout = layoutIslands(input);
      expect(layoutIslands(structuredClone(input))).toEqual(layout);
      expect(layout.islands).toHaveLength(count);
      const [home, ...others] = layout.islands;
      expect(home).toMatchObject({ key: "group-0", home: true, x: 0, z: 0 });
      expect(home!.plots.slice(0, ISLES_CIVIC_PLACES.length)).toEqual(
        ISLES_CIVIC_PLACES.map((key) =>
          expect.objectContaining({ key, kind: "civic" }),
        ),
      );
      expect(others.map((island) => island.key)).toEqual(
        input.slice(1).map((group) => group.key),
      );
      expect(others.map((island) => island.slot)).toEqual(
        others.map((_, n) => n + 1),
      );
      expectApart(layout.islands);
      for (const island of layout.islands)
        expect(
          Math.hypot(island.x, island.z) + island.radius,
        ).toBeLessThanOrEqual(layout.extent + 1e-9);
    });

  test("the first ring holds eight islands, the second sixteen", () => {
    const layout = layoutIslands(groups(26));
    const distance = (island: IslandLayout) => Math.hypot(island.x, island.z);
    const ring1 = layout.islands.slice(1, 9).map(distance);
    const ring2 = layout.islands.slice(9, 25).map(distance);
    expect(Math.max(...ring1)).toBeLessThan(Math.min(...ring2));
    expect(Math.max(...ring2)).toBeLessThan(distance(layout.islands[25]!));
  });

  test("the home island is the prototype's town: civic footprints, streets in front, rooms in its slots nearest the plaza first", () => {
    const rooms = Array.from({ length: 16 }, (_, n) => ({
      key: `room-${n}`,
      desks: n % 2 ? 2 : 9,
    }));
    const layout = layoutIslands([
      { key: "here", label: "Here", local: true, rooms },
    ]);
    const home = layout.islands[0]!;
    for (const key of ISLES_CIVIC_PLACES)
      expect(home.plots.find((plot) => plot.key === key)).toMatchObject(
        ISLES_HOME_TOWN[key],
      );
    // The first three rooms are the prototype's houses west of the plaza,
    // in Herdr's order out from the plaza (owner try 4, step 10).
    expect(home.plots.slice(7, 10).map(({ x, z }) => [x, z])).toEqual([
      [-5, 1.25],
      [-9, 1.25],
      [-13, 1.25],
    ]);
    // No two plots, nor a plot and the town's scenery, share ground.
    const rects = [
      ...home.plots.map(plotRect),
      plotRect(ISLES_TOWN_HALL),
      plotRect(ISLES_BUS_DEPOT),
    ];
    for (let a = 0; a < rects.length; a++)
      for (let b = a + 1; b < rects.length; b++) {
        const one = rects[a]!;
        const two = rects[b]!;
        const apart =
          one.x1 <= two.x0 + 1e-9 ||
          two.x1 <= one.x0 + 1e-9 ||
          one.z1 <= two.z0 + 1e-9 ||
          two.z1 <= one.z0 + 1e-9;
        expect({ a, b, apart }).toEqual({ a, b, apart: true });
      }
    // No street runs through a plot.
    for (const [ax, az, bx, bz, width] of ISLES_HOME_STREETS)
      for (const rect of rects) {
        const x0 = Math.min(ax, bx) - width / 2;
        const x1 = Math.max(ax, bx) + width / 2;
        const z0 = Math.min(az, bz) - width / 2;
        const z1 = Math.max(az, bz) + width / 2;
        const crosses =
          x0 < rect.x1 - 0.05 &&
          rect.x0 + 0.05 < x1 &&
          z0 < rect.z1 - 0.05 &&
          rect.z0 + 0.05 < z1;
        expect({ street: [ax, az, bx, bz], rect, crosses }).toMatchObject({
          crosses: false,
        });
      }
    // Every plot is on the island.
    for (const rect of rects)
      for (const x of [rect.x0, rect.x1])
        for (const z of [rect.z0, rect.z1])
          expect(Math.hypot(x, z)).toBeLessThan(home.radius);
  });

  test("with no local group the home island holds the civic places alone", () => {
    const layout = layoutIslands(groups(4, false));
    expect(layout.islands[0]).toMatchObject({
      key: "home",
      group: null,
      home: true,
    });
    expect(layout.islands[0]!.plots.map((plot) => plot.key)).toEqual([
      ...ISLES_CIVIC_PLACES,
    ]);
    expect(layout.islands.slice(1).map((island) => island.key)).toEqual([
      "group-0",
      "group-1",
      "group-2",
      "group-3",
    ]);
  });

  test("the home island is the first local group in published order", () => {
    const input = groups(5, false);
    input[2] = { ...input[2]!, local: true };
    input[4] = { ...input[4]!, local: true };
    const layout = layoutIslands(input);
    expect(layout.islands[0]!.key).toBe("group-2");
    expect(
      layout.islands.find((island) => island.key === "group-4")!.home,
    ).toBe(false);
  });

  test("removing a group keeps earlier islands and moves later ones as a fresh layout does", () => {
    const input = groups(12);
    const before = byKey(layoutIslands(input).islands);
    const without = input.filter((group) => group.key !== "group-5");
    const after = layoutIslands(without);
    expect(after).toEqual(layoutIslands(structuredClone(without)));
    for (const key of ["group-0", "group-1", "group-2", "group-3", "group-4"])
      expect(byKey(after.islands).get(key)).toEqual(before.get(key));
    // group-6 takes group-5's slot.
    expect(byKey(after.islands).get("group-6")!.slot).toBe(5);
    expectApart(after.islands);
  });

  test("inserting a group moves only the islands after it", () => {
    const input = groups(10);
    const before = byKey(layoutIslands(input).islands);
    const inserted = [
      ...input.slice(0, 3),
      { key: "new", label: "new", local: false, rooms: [] },
      ...input.slice(3),
    ];
    const after = byKey(layoutIslands(inserted).islands);
    for (const key of ["group-0", "group-1", "group-2"])
      expect(after.get(key)).toEqual(before.get(key));
    expect(after.get("new")!.slot).toBe(3);
    expect(after.get("group-3")!.slot).toBe(4);
    expectApart([...after.values()]);
  });

  test("a reorder swaps slots, the same way on every run", () => {
    const input = groups(6);
    const swapped = [input[0]!, input[2]!, input[1]!, ...input.slice(3)];
    const one = layoutIslands(swapped);
    expect(one).toEqual(layoutIslands(structuredClone(swapped)));
    const before = byKey(layoutIslands(input).islands);
    const after = byKey(one.islands);
    expect(after.get("group-2")!.slot).toBe(1);
    expect(after.get("group-1")!.slot).toBe(2);
    expect(after.get("group-5")).toEqual(before.get("group-5"));
  });

  test("a room crossing six tabs becomes an office on the same plot", () => {
    const input: IslandInput[] = [
      groups(1)[0]!,
      {
        key: "remote",
        label: "remote",
        local: false,
        rooms: [
          { key: "a", desks: 3 },
          { key: "b", desks: 6 },
        ],
      },
    ];
    const before = layoutIslands(input);
    const grown = structuredClone(input);
    grown[1]!.rooms = [
      { key: "a", desks: 3 },
      { key: "b", desks: 7 },
    ];
    const after = layoutIslands(grown);
    const plotOf = (layout: typeof before) =>
      layout.islands[1]!.plots.find((plot) => plot.key === "b")!;
    expect(plotOf(before)).toMatchObject({ kind: "house", floors: 1 });
    expect(plotOf(after)).toMatchObject({ kind: "tower", floors: 1 });
    expect([plotOf(after).x, plotOf(after).z]).toEqual([
      plotOf(before).x,
      plotOf(before).z,
    ]);
    expect(after.islands[1]!.radius).toBe(before.islands[1]!.radius);
  });

  test("an office is one floor however many its desks: 40 stand in 10 rows of four", () => {
    const layout = layoutIslands([
      {
        key: "local",
        label: "local",
        local: true,
        rooms: [
          {
            key: "big",
            desks: 40,
            tower: islesTowerCells(
              Array.from({ length: 40 }, (_, tab) => tab),
              Array.from({ length: 10 }, (_, row) =>
                [0, 1, 2, 3].map((slot) => row * 4 + slot),
              ),
            ),
          },
        ],
      },
    ]);
    expect(layout.islands[0]!.plots.at(-1)).toMatchObject({
      key: "big",
      kind: "tower",
      floors: 1,
      desks: 40,
    });
    const { cells } = layout.islands[0]!.plots.at(-1)!;
    expect(cells).toHaveLength(40);
    expect(new Set(cells!.map((cell) => cell.floor)).size).toBe(10);
  });

  test("an island that outgrows its slot moves outward and overlaps nothing", () => {
    const input = groups(12);
    const big = structuredClone(input);
    big[3] = {
      ...big[3]!,
      rooms: Array.from({ length: 40 }, (_, r) => ({
        key: `big-${r}`,
        desks: 4,
      })),
    };
    const before = byKey(layoutIslands(input).islands);
    const layout = layoutIslands(big);
    const after = byKey(layout.islands);
    const grown = after.get("group-3")!;
    const was = before.get("group-3")!;
    expect(grown.radius).toBeGreaterThan(ISLES_SLOT_RADIUS);
    // Outward along the same ray.
    expect(Math.hypot(grown.x, grown.z)).toBeGreaterThan(
      Math.hypot(was.x, was.z),
    );
    expect(Math.atan2(grown.z, grown.x)).toBeCloseTo(
      Math.atan2(was.z, was.x),
      9,
    );
    // Islands placed before it stay.
    for (const key of ["group-0", "group-1", "group-2"])
      expect(after.get(key)).toEqual(before.get(key));
    expectApart(layout.islands);
  });
});

describe("island inputs", () => {
  const host = (key: string, connectionId: string, buildingKey?: string) => ({
    key,
    connectionId,
    displayLabel: key,
    ...(buildingKey ? { buildingKey } : {}),
  });
  const room = (
    key: string,
    hostKey: string,
    order: number,
    desks: number,
    extra: object = {},
  ) => ({
    key,
    hostKey,
    order,
    observedDeskCount: desks,
    // Tabs whose panes are not seen yet: a desk each.
    desks: Array.from({ length: desks }, () => ({ paneDevices: [] })),
    ...extra,
  });
  const office = {
    hosts: [
      host("h-remote", "remote"),
      host("h-local", "local-tui"),
      host("h-core", "local-core", "h-local"),
    ],
    rooms: [
      room("r2", "h-local", 2, 4),
      room("core-1", "h-core", 1, 1, {
        buildingKey: "h-local",
        buildingOrder: 1000,
      }),
      room("r1", "h-local", 1, 9),
      room("x1", "h-remote", 1, 2),
    ],
  } as unknown as Parameters<typeof islandInputs>[0];
  const grouping = {
    grouping: "machine",
    hosts: [],
    endpoints: [],
    groups: [
      {
        key: "local",
        host: "local",
        label: "This computer",
        members: [
          { connection_id: "local-tui", runtime: "herdr", label: "tui" },
          { connection_id: "local-core", runtime: "herdr-core", label: "core" },
        ],
      },
      {
        key: "ssh:remote",
        host: "ssh:remote",
        label: "remote",
        members: [{ connection_id: "remote", runtime: "herdr", label: "r" }],
      },
    ],
  } as unknown as Parameters<typeof islandInputs>[1];

  test("one island per building, in published group order, rooms in published order, each with its rows of desks", () => {
    // One row of `n` desks of a tab each, as a house opens too.
    const row = (n: number) => ({
      floors: 1,
      cells: Array.from({ length: n }, (_, slot) => ({
        floor: 0,
        slot,
        across: n,
        share: 0,
        of: 1,
      })),
    });
    expect(islandInputs(office, grouping)).toEqual([
      {
        key: "h-local",
        label: "h-local",
        local: true,
        rooms: [
          {
            key: "r1",
            desks: 9,
            rows: 5,
            // With no Town rows given, three a row in tab order, its
            // first tabs at the back.
            tower: {
              floors: 3,
              cells: Array.from({ length: 9 }, (_, unit) => ({
                floor: Math.floor(unit / 3),
                slot: unit % 3,
                across: 3,
                share: 0,
                of: 1,
              })),
            },
          },
          { key: "r2", desks: 4, rows: 2, tower: row(4) },
          { key: "core-1", desks: 1, rows: 1, tower: row(1) },
        ],
      },
      {
        key: "h-remote",
        label: "h-remote",
        local: false,
        rooms: [{ key: "x1", desks: 2, rows: 1, tower: row(2) }],
      },
    ]);
  });

  test("every room keeps Town's rows for its open floor, a row of five as Town's desktop rows are (port-67), whether it stands closed as an office or a house", () => {
    // Town's rows of r1: four, then five (Town's rows on a desktop).
    const asked: string[] = [];
    const inputs = islandInputs(office, grouping, [], (room) => {
      asked.push(room.key);
      if (room.key !== "r1") return [];
      return [
        [0, 1, 2, 3],
        [4, 5, 6, 7, 8],
      ];
    });
    const r1 = inputs[0]!.rooms.find((room) => room.key === "r1")!;
    expect([...asked].sort()).toEqual(["core-1", "r1", "r2", "x1"]);
    expect(r1.tower!.floors).toBe(2);
    expect(
      r1.tower!.cells.map(({ floor, slot, across }) => [floor, slot, across]),
    ).toEqual([
      [0, 0, 4],
      [0, 1, 4],
      [0, 2, 4],
      [0, 3, 4],
      [1, 0, 5],
      [1, 1, 5],
      [1, 2, 5],
      [1, 3, 5],
      [1, 4, 5],
    ]);
    const plot = layoutIslands(inputs).islands[0]!.plots.find(
      (one) => one.key === "r1",
    )!;
    expect(plot).toMatchObject({ kind: "tower", floors: 1, rows: 2 });
    expect(plot.cells).toBe(r1.tower!.cells);
    const house = inputs[0]!.rooms.find((room) => room.key === "r2")!;
    const small = layoutIslands(inputs).islands[0]!.plots.find(
      (one) => one.key === "r2",
    )!;
    expect(small.kind).toBe("house");
    expect(small.cells).toBe(house.tower!.cells);
  });

  test("an office's rows follow Town's order of tabs, not tab order, a tab of two panes one desk with two monitors, and a tab Town leaves out on the last (port-66, X16)", () => {
    // Tabs 0..6, tab 2 with two panes: eight desks.
    const tabs = [0, 1, 2, 2, 3, 4, 5, 6];
    // Town's rows: tab 4 pinned first, then 0..3, 5; tab 6 not placed.
    const { floors, cells } = islesTowerCells(tabs, [
      [4, 0, 1],
      [2, 3, 5],
    ]);
    const where = (unit: number) => {
      const cell = cells[unit]!;
      return `${cell.floor}:${cell.slot}/${cell.across} ${cell.share}/${cell.of}`;
    };
    // Row one is three desks: one floor. Row two is three desks too, tab
    // 2's two panes two monitors on its one desk: one floor, Town's row.
    // Tab 6 last, alone.
    expect(floors).toBe(3);
    expect(tabs.map((_, unit) => where(unit))).toEqual([
      "0:1/3 0/1",
      "0:2/3 0/1",
      "1:0/3 0/2",
      "1:0/3 1/2",
      "1:1/3 0/1",
      "0:0/3 0/1",
      "1:2/3 0/1",
      "2:0/1 0/1",
    ]);
    // A Town row of four tabs, each of two panes, is still one floor.
    const wide = islesTowerCells([0, 0, 1, 1, 2, 2, 3, 3], [[0, 1, 2, 3]]);
    expect(wide.floors).toBe(1);
    expect(wide.cells.map((cell) => cell.slot)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
  });

  test("groups World has not published yet follow in the projection's order", () => {
    expect(
      islandInputs(office, undefined).map(({ key, local }) => [key, local]),
    ).toEqual([
      ["h-remote", false],
      ["h-local", false],
    ]);
  });
});

describe("what the view draws", () => {
  const all = (layout: ReturnType<typeof layoutIslands>) =>
    new Set(layout.islands.map((island) => island.key));

  test("a revision that changes nothing drawn keeps the key", () => {
    // Each World revision projects and lays out again: new objects, same key.
    const one = layoutIslands(groups(9));
    const two = layoutIslands(groups(9));
    expect(one).not.toBe(two);
    expect(archipelagoKey(two, all(two))).toBe(archipelagoKey(one, all(one)));
    // A house's tab count within its house size draws the same house.
    const busier = groups(9);
    busier[2]!.rooms[0]!.desks = 3;
    const quieter = groups(9);
    quieter[2]!.rooms[0]!.desks = 4;
    const a = layoutIslands(busier);
    const b = layoutIslands(quieter);
    expect(archipelagoKey(a, all(a))).toBe(archipelagoKey(b, all(b)));
  });

  test("an island arriving, leaving, rebuilt or hidden changes the key", () => {
    const base = layoutIslands(groups(9));
    const key = archipelagoKey(base, all(base));
    const more = layoutIslands(groups(10));
    expect(archipelagoKey(more, all(more))).not.toBe(key);
    const fewer = layoutIslands(groups(8));
    expect(archipelagoKey(fewer, all(fewer))).not.toBe(key);
    const tower = groups(9);
    tower[3]!.rooms[0]!.desks = 20;
    const rebuilt = layoutIslands(tower);
    expect(archipelagoKey(rebuilt, all(rebuilt))).not.toBe(key);
    const hidden = all(base);
    hidden.delete(base.islands[4]!.key);
    expect(archipelagoKey(base, hidden)).not.toBe(key);
  });
});

/** How far point (px, pz) is from the segment a–b. */
function segmentDistance(
  px: number,
  pz: number,
  a: { x: number; z: number },
  b: { x: number; z: number },
) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(
    0,
    Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz)),
  );
  return Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz));
}

describe("bridges", () => {
  for (const count of [1, 9, 30, 31])
    test(`${count} groups: one bridge per island, every road leads home, none crosses an island`, () => {
      const layout = layoutIslands(groups(count));
      const bridges = islandBridges(layout);
      expect(bridges).toHaveLength(count - 1);
      expect(islandBridges(layout)).toEqual(bridges);
      const islands = byKey(layout.islands);
      const fromOf = new Map(bridges.map(({ island, from }) => [island, from]));
      for (const island of layout.islands) {
        let at = island.key;
        for (
          let steps = 0;
          steps <= count && at !== layout.islands[0]!.key;
          steps++
        )
          at = fromOf.get(at)!;
        expect(at).toBe(layout.islands[0]!.key);
      }
      for (const { island, from } of bridges) {
        const a = islands.get(from)!;
        const b = islands.get(island)!;
        for (const other of layout.islands) {
          if (other === a || other === b) continue;
          expect(segmentDistance(other.x, other.z, a, b)).toBeGreaterThan(
            other.radius,
          );
        }
      }
    });
});

describe("published machines with no runtime observed", () => {
  const office = {
    hosts: [{ key: "h", connectionId: "c-1" }],
    rooms: [],
  } as unknown as Parameters<typeof islandInputs>[0];
  const hosts = readPublishedHosts([
    {
      host_id: "local",
      type: "local",
      label: "here",
      state: "ready",
      connection_ids: ["c-1"],
      runtimes: [],
    },
    {
      host_id: "ssh:bare",
      type: "ssh",
      label: "bare",
      state: "empty",
      connection_ids: [],
      runtimes: [],
    },
    {
      host_id: "ssh:far",
      type: "ssh",
      label: "far",
      state: "unavailable",
      connection_ids: ["c-9"],
      runtimes: [],
    },
  ]);

  test("each is an island with no rooms after the groups, in catalogue order", () => {
    expect(
      islandInputs(office, undefined, hosts).map(({ key, rooms }) => [
        key,
        rooms.length,
      ]),
    ).toEqual([
      ["h", 0],
      [publishedHostIslandKey("ssh:bare"), 0],
      [publishedHostIslandKey("ssh:far"), 0],
    ]);
  });

  test("the Hosts filter hides one only when it leaves out all its connections", () => {
    const shown = islandsShown(office, new Set(["c-1"]), hosts);
    expect(shown.has(publishedHostIslandKey("ssh:bare"))).toBe(true);
    expect(shown.has(publishedHostIslandKey("ssh:far"))).toBe(false);
    expect(
      islandsShown(office, new Set(["c-9"]), hosts).has(
        publishedHostIslandKey("ssh:far"),
      ),
    ).toBe(true);
  });

  test("the home island's rooms stand in Herdr's order along one path round the town; a room added or closed moves only those after it (owner try 4, step 10)", () => {
    const homeRooms = (keys: readonly string[]) =>
      layoutIslands([
        {
          key: "here",
          label: "Here",
          local: true,
          rooms: keys.map((key) => ({ key, desks: 2 })),
        },
      ])
        .islands[0]!.plots.filter((plot) => plot.kind !== "civic")
        .map(({ key, x, z }) => ({ key, x, z }));
    const keys = Array.from({ length: 40 }, (_, n) => `r${n + 1}`);
    const at = homeRooms(keys);
    expect(at.map(({ key }) => key)).toEqual(keys);
    // One path: out west along the avenue, the row behind west to east,
    // its east end, the row in front east to west, its west end; then the
    // next ring, a row further out, the same way.
    const xs = (from: number, to: number) =>
      at.slice(from, to).map(({ x }) => x);
    expect(xs(0, 3)).toEqual([-5, -9, -13]);
    expect(xs(3, 10)).toEqual([-12, -8, -4, 0, 4, 8, 12]);
    expect(xs(12, 19)).toEqual([12, 8, 4, 0, -4, -8, -12]);
    expect(xs(20, 27)).toEqual([-12, -8, -4, 0, 4, 8, 12]);
    expect(xs(27, 34)).toEqual([12, 8, 4, 0, -4, -8, -12]);
    // Each next room on the path stands near the last, never across the
    // town (24 m or more): at most down the east end past the Warehouse
    // (15 m).
    for (let n = 1; n < 20; n++)
      expect({
        n,
        near: Math.hypot(at[n]!.x - at[n - 1]!.x, at[n]!.z - at[n - 1]!.z) < 16,
      }).toEqual({ n, near: true });
    // Herdr opens a room at 5: those before keep their ground, each after
    // steps on to the next; closing it puts them back.
    const added = homeRooms([...keys.slice(0, 4), "new", ...keys.slice(4)]);
    expect(added.slice(0, 4)).toEqual(at.slice(0, 4));
    for (let n = 4; n < at.length; n++)
      expect({
        key: added[n + 1]!.key,
        x: added[n + 1]!.x,
        z: added[n + 1]!.z,
      }).toEqual({
        key: at[n]!.key,
        x: at[n + 1]?.x ?? added[n + 1]!.x,
        z: at[n + 1]?.z ?? added[n + 1]!.z,
      });
    expect(homeRooms(keys.filter((key) => key !== "r5"))).toEqual(
      at
        .filter(({ key }) => key !== "r5")
        .map(({ key }, n) => ({ key, x: at[n]!.x, z: at[n]!.z })),
    );
  });
});

test("a house's desks: two to a row in tab order, a tab of two or three a row of its own, a bigger tab in rows of up to three (port-58)", () => {
  const rows = (tabs: number[]) =>
    islesDeskGrid(tabs).map(({ row, column, across }) => [row, column, across]);
  // Lone desks pair up.
  expect(rows([0, 1, 2])).toEqual([
    [0, 0, 2],
    [0, 1, 2],
    [1, 0, 1],
  ]);
  // Billing's agent and its two shells: one row of three, after auth alone.
  expect(rows([0, 1, 1, 1, 2])).toEqual([
    [0, 0, 1],
    [1, 0, 3],
    [1, 1, 3],
    [1, 2, 3],
    [2, 0, 1],
  ]);
  // A tab of four: two rows of two.
  expect(rows([0, 0, 0, 0]).map(([row]) => row)).toEqual([0, 0, 1, 1]);
});
