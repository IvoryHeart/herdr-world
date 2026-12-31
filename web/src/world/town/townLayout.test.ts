import { expect, test } from "bun:test";
import { townLandscape } from "./townLandscape";
import { townHarbourLot } from "./townHarbour";
import { townLevel, townZoomLimits } from "./townCamera";
import { MARGIN, ROAD_GAP, townPhoneShape } from "./townLots";
import { TOWN_POST_ROOM } from "./townPostLot";
import {
  layoutTown,
  TOWN_ROOM_TIERS,
  townDeskSlots,
  townGeometryKey,
  townSeat,
  TOWN_SHAPES,
  townShapeFor,
  TownGround,
  type TownInput,
  type TownLayout,
  type TownShape,
} from "./townLayout";
import { townPinnedOrder } from "../spatial/pinOrder";
import {
  TOWN_DEFAULT_RENDERED_DESKS,
  townRoomRows,
  townRoomTiers,
  townTierFor,
} from "../spatial/roomDesks";
import {
  townRoomTidy,
  townRoomNeighbor,
  townRoomPlacement,
  townRoomsMoved,
  townRoomSpotAt,
  townRoomSwap,
} from "./townRoomPlace";

/** Tiles per desk cell, as townLayout draws them. */
const CELL_TILES = 5;
/** Lobby rows above the rooms, as townLayout draws them. */
const LOBBY_ROWS = 7;
/** A street's band: pavement, three lanes, pavement. */
const ROAD_BAND = 5;

const desks = (room: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${room}/tab-${index}`);

function town(hosts: Record<string, number[]>): TownInput {
  return {
    hosts: Object.keys(hosts).map((key, displayOrder) => ({
      key,
      displayOrder,
    })),
    rooms: Object.entries(hosts).flatMap(([hostKey, counts]) =>
      counts.map((count, order) => ({
        key: `${hostKey}/room-${order}`,
        hostKey,
        order,
        deskKeys: desks(`${hostKey}/room-${order}`, count),
      })),
    ),
  };
}

function cellOf(layout: TownLayout, deskKey: string) {
  for (const building of layout.buildings)
    for (const room of building.rooms)
      for (const cell of room.cells) if (cell.deskKey === deskKey) return cell;
  return null;
}

const overlaps = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("Town's rows of a room, as the World view's towers stand them, are the rows layoutTown places, pins first, on every screen", () => {
  for (const count of [7, 9, 14, 31])
    for (const shape of ["phone", "portrait", "wide"] as const)
      for (const pinned of [
        new Map<string, number | null>(),
        new Map<string, number | null>([
          [`a/room-0/tab-${count - 1}`, 0],
          [`a/room-0/tab-2`, null],
        ]),
      ]) {
        const input = town({ a: [count] });
        const { layout } = layoutTown(
          input,
          TOWN_SHAPES[shape],
          undefined,
          undefined,
          undefined,
          pinned,
        );
        const keys = input.rooms[0]!.deskKeys;
        const placed = layout.buildings[0]!.rooms[0]!.cells.filter(
          (cell) => cell.deskKey,
        ).sort((a, b) => a.row - b.row || a.col - b.col);
        const rows: number[][] = [];
        for (const cell of placed)
          (rows[cell.row] ??= []).push(keys.indexOf(cell.deskKey!));
        expect(
          townRoomRows(keys, TOWN_SHAPES[shape].deskColumns, pinned),
        ).toEqual(rows.filter(Boolean));
      }
});

test("each capacity step contains the previous one", () => {
  for (let i = 1; i < TOWN_ROOM_TIERS.length; i += 1) {
    const [cols, rows] = TOWN_ROOM_TIERS[i]!;
    const [prevCols, prevRows] = TOWN_ROOM_TIERS[i - 1]!;
    expect(cols).toBeGreaterThanOrEqual(prevCols);
    expect(rows).toBeGreaterThanOrEqual(prevRows);
    expect(cols * rows).toBeGreaterThan(prevCols * prevRows);
  }
});

test("rooms always keep a free desk spot up to the rendered bound", () => {
  for (let count = 0; count <= TOWN_DEFAULT_RENDERED_DESKS; count += 1) {
    const [cols, rows] = TOWN_ROOM_TIERS[townTierFor(count)]!;
    expect(cols * rows).toBeGreaterThan(count);
  }
});

test("every host becomes one building with exactly its rooms and desks", () => {
  const { layout } = layoutTown(
    town({ a: [3, 15, 1], b: [7], c: [0, 2] }),
    "wide",
  );
  expect(layout.buildings.map((b) => b.hostKey)).toEqual(["a", "b", "c"]);
  for (const building of layout.buildings)
    for (const room of building.rooms) {
      expect(room.hostKey).toBe(building.hostKey);
      expect(room.key.startsWith(`${building.hostKey}/`)).toBe(true);
    }
  const placed = layout.buildings.flatMap((b) =>
    b.rooms.flatMap((r) =>
      r.cells.flatMap((c) => (c.deskKey ? [c.deskKey] : [])),
    ),
  );
  expect(placed.length).toBe(3 + 15 + 1 + 7 + 0 + 2);
  expect(new Set(placed).size).toBe(placed.length);
  expect(layout.deskCells.size).toBe(placed.length);
});

test("rooms and buildings never overlap and stay inside their building", () => {
  for (const formFactor of ["wide", "narrow"] as const) {
    const { layout } = layoutTown(
      town({ a: [15, 15, 15, 15, 15, 15, 15, 15], b: [4, 9], c: [1] }),
      formFactor,
    );
    layout.buildings.forEach((building, index) => {
      for (const other of layout.buildings.slice(index + 1))
        expect(overlaps(building, other)).toBe(false);
      building.rooms.forEach((room, roomIndex) => {
        expect(room.x).toBeGreaterThanOrEqual(building.x + 1);
        expect(room.x + room.w).toBeLessThanOrEqual(
          building.x + building.w - 1,
        );
        // Reception above the rooms; the bar in a bottom corner, clear of them.
        expect(room.y).toBeGreaterThanOrEqual(building.lobbyY + LOBBY_ROWS);
        expect(room.y + room.h).toBeLessThanOrEqual(building.y + building.h);
        for (const other of building.rooms.slice(roomIndex + 1))
          expect(overlaps(room, other)).toBe(false);
        expect(overlaps(room, building.lounge)).toBe(false);
      });
    });
    expect(layout.width * layout.height).toBe(layout.ground.length);
  }
});

test("wide towns place buildings in one row and narrow towns stack them", () => {
  const input = town({ a: [3], b: [3], c: [3] });
  const wide = layoutTown(input, "wide").layout;
  const narrow = layoutTown(input, "narrow").layout;
  expect(new Set(wide.buildings.map((b) => b.y + b.h)).size).toBe(1);
  expect(new Set(narrow.buildings.map((b) => b.x)).size).toBe(1);
  const ys = narrow.buildings.map((b) => b.y);
  expect([...ys].sort((p, q) => p - q)).toEqual(ys);
});

test("a new tab takes the first free spot and nothing else moves", () => {
  const first = layoutTown(town({ a: [5, 3] }), "wide");
  const before = new Map(
    desks("a/room-0", 5).map((key) => [key, cellOf(first.layout, key)]),
  );
  const grown = town({ a: [6, 3] });
  const second = layoutTown(grown, "wide", first.memory);
  for (const [key, cell] of before) {
    const after = cellOf(second.layout, key)!;
    expect([after.col, after.row]).toEqual([cell!.col, cell!.row]);
  }
  expect(cellOf(second.layout, "a/room-0/tab-5")).not.toBeNull();
});

test("a closed tab leaves no gap: later desks close up in order", () => {
  const first = layoutTown(town({ a: [5] }), "wide");
  const input = town({ a: [5] });
  const keys = [...input.rooms[0]!.deskKeys];
  const removed = keys.splice(2, 1)[0]!;
  const freed = cellOf(first.layout, removed)!;
  const second = layoutTown(
    { ...input, rooms: [{ ...input.rooms[0]!, deskKeys: keys }] },
    "wide",
    first.memory,
  );
  // Desks before the closed one keep their spots.
  for (const key of keys.slice(0, 2)) {
    const was = cellOf(first.layout, key)!;
    const now = cellOf(second.layout, key)!;
    expect([now.col, now.row]).toEqual([was.col, was.row]);
  }
  // The next desk takes the freed spot, and the rest follow in order.
  const next = cellOf(second.layout, keys[2]!)!;
  expect([next.col, next.row]).toEqual([freed.col, freed.row]);
  const room = second.layout.buildings[0]!.rooms[0]!;
  const occupied = room.cells.filter((cell) => cell.deskKey);
  expect(occupied.map((cell) => cell.deskKey)).toEqual(keys);
  expect(room.cells.indexOf(occupied[occupied.length - 1]!)).toBe(
    keys.length - 1,
  );
});

test("desk slots follow Herdr's tab order, so a reorder moves desks", () => {
  const first = layoutTown(town({ a: [6] }), "wide");
  const input = town({ a: [6] });
  const keys = [...input.rooms[0]!.deskKeys];
  // Herdr moved the last tab to the front.
  const reordered = [keys[5]!, ...keys.slice(0, 5)];
  const second = layoutTown(
    { ...input, rooms: [{ ...input.rooms[0]!, deskKeys: reordered }] },
    "wide",
    first.memory,
  );
  const room = second.layout.buildings[0]!.rooms[0]!;
  expect(
    room.cells.filter((cell) => cell.deskKey).map((cell) => cell.deskKey),
  ).toEqual(reordered);
  const was = cellOf(first.layout, keys[0]!)!;
  const now = cellOf(second.layout, keys[5]!)!;
  expect([now.col, now.row]).toEqual([was.col, was.row]);
});

test("at every capacity step, slot i is the i-th desk in reading order", () => {
  let result = layoutTown(town({ a: [1] }), "wide");
  for (let count = 2; count <= TOWN_DEFAULT_RENDERED_DESKS; count += 1) {
    result = layoutTown(town({ a: [count] }), "wide", result.memory);
    const room = result.layout.buildings[0]!.rooms[0]!;
    desks("a/room-0", count).forEach((key, index) => {
      const cell = cellOf(result.layout, key)!;
      expect([cell.col, cell.row]).toEqual([
        index % room.cols,
        Math.floor(index / room.cols),
      ]);
    });
  }
});

test("a live room shrinks to fit remaining desks, and a rebuild re-derives from native order", () => {
  const big = layoutTown(town({ a: [10] }), "wide");
  const liveResult = layoutTown(town({ a: [2] }), "wide", big.memory);
  const live = liveResult.layout;
  expect(live.buildings[0]!.rooms[0]!.h).toBeLessThan(
    big.layout.buildings[0]!.rooms[0]!.h,
  );
  expect([
    live.buildings[0]!.rooms[0]!.cols,
    live.buildings[0]!.rooms[0]!.rows,
  ]).toEqual([...TOWN_ROOM_TIERS[townTierFor(2)]!]);
  const rebuilt = layoutTown(town({ a: [2] }), "wide").layout;
  const room = rebuilt.buildings[0]!.rooms[0]!;
  expect([room.cols, room.rows]).toEqual([...TOWN_ROOM_TIERS[townTierFor(2)]!]);
  expect(room.cells.slice(0, 2).map((c) => c.deskKey)).toEqual(
    desks("a/room-0", 2),
  );
});

test("an expanded room shrinks after closures and stays expanded", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const expanded = town({ a: [130] });
    Object.assign(expanded.rooms[0]!, { deskFold: "expanded" });
    const first = layoutTown(expanded, shape);
    const closedInput = town({ a: [2] });
    Object.assign(closedInput.rooms[0]!, { deskFold: "expanded" });
    const closed = layoutTown(closedInput, shape, first.memory);
    const expandedRoom = first.layout.buildings[0]!.rooms[0]!;
    const closedRoom = closed.layout.buildings[0]!.rooms[0]!;
    expect(closedRoom.h).toBeLessThan(expandedRoom.h);
    expect(closedRoom.cells.filter((cell) => cell.deskKey)).toHaveLength(2);
    expect(closedRoom.foldActionCells).toBeDefined();

    const foldedInput = town({ a: [2] });
    Object.assign(foldedInput.rooms[0]!, { deskFold: "folded" });
    const folded = layoutTown(foldedInput, shape, closed.memory);
    expect([closedRoom.cols, closedRoom.rows]).toEqual([
      folded.layout.buildings[0]!.rooms[0]!.cols,
      folded.layout.buildings[0]!.rooms[0]!.rows,
    ]);
    expect(folded.layout.buildings[0]!.rooms[0]!.h).toBe(closedRoom.h);
    expect(folded.layout.deskCells.size).toBe(2);
  }
});

test("foldable rooms reserve adjacent bottom-right action tiles", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const input = town({ a: [26] });
    input.rooms[0]!.deskFold = "folded";
    const result = layoutTown(input, shape).layout;
    const room = result.buildings[0]!.rooms[0]!;
    const [seat, fold] = room.foldActionCells!;
    expect(seat.deskKey).toBeNull();
    expect(fold.deskKey).toBeNull();
    expect(seat.row).toBe(fold.row);
    expect(fold.col).toBe(seat.col + 1);
    expect(fold.row).toBe(room.rows - 1);
    expect(fold.col).toBe(room.cols - 1);
    expect(result.deskCells.size).toBe(26);
  }
});

test("held join seats cannot occupy either reserved fold action cell", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    for (const actionIndex of [0, 1]) {
      const input = town({ a: [26] });
      input.rooms[0]!.deskFold = "folded";
      const initial = layoutTown(input, shape).layout;
      const initialRoom = initial.buildings[0]!.rooms[0]!;
      const reserved = initialRoom.foldActionCells![actionIndex]!;
      const pinnedKey = input.rooms[0]!.deskKeys[0]!;
      const result = layoutTown(
        input,
        shape,
        new Map(),
        new Map([[pinnedKey, { col: reserved.col, row: reserved.row }]]),
      ).layout;
      const room = result.buildings[0]!.rooms[0]!;
      const [seat, fold] = room.foldActionCells!;
      expect([seat.deskKey, fold.deskKey]).toEqual([null, null]);
      expect(cellOf(result, pinnedKey)).toMatchObject({
        col: reserved.col,
        row: reserved.row,
      });
      expect(result.deskCells.size).toBe(26);
    }
  }
});

test("Fold preserves a held join seat beyond the expanded target", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const expanded = town({ a: [260] });
    expanded.rooms[0]!.deskFold = "expanded";
    const first = layoutTown(expanded, shape);
    const pinnedKey = expanded.rooms[0]!.deskKeys[259]!;
    const cell = cellOf(first.layout, pinnedKey)!;
    const folded = town({ a: [24] });
    folded.rooms[0]!.deskFold = "folded";
    folded.rooms[0]!.deskKeys = [
      ...folded.rooms[0]!.deskKeys.slice(0, 23),
      pinnedKey,
    ];
    const next = layoutTown(
      folded,
      shape,
      first.memory,
      new Map([[pinnedKey, { col: cell.col, row: cell.row }]]),
    );
    const kept = cellOf(next.layout, pinnedKey)!;
    expect([kept.col, kept.row]).toEqual([cell.col, cell.row]);
    expect(next.layout.deskCells.size).toBe(24);
    expect(
      next.layout.buildings[0]!.rooms[0]!.cells.some(
        (candidate) => candidate.deskKey === null,
      ),
    ).toBe(true);
  }
});

test("every admitted desk beyond the normal target keeps a visible cell", () => {
  const { layout } = layoutTown(
    town({ a: [TOWN_DEFAULT_RENDERED_DESKS + 4] }),
    "wide",
  );
  const room = layout.buildings[0]!.rooms[0]!;
  expect(room.cells.filter((c) => c.deskKey).length).toBe(
    TOWN_DEFAULT_RENDERED_DESKS + 4,
  );
  expect(room.cells.some((c) => !c.deskKey)).toBe(true);
  expect(room.overflowDeskKeys).toEqual([]);
});

test("rooms extend to show every desk of real rooms, wide and narrow", () => {
  for (const formFactor of ["wide", "narrow"] as const)
    for (const count of [24, 50, 100, TOWN_DEFAULT_RENDERED_DESKS, 130, 260]) {
      const { layout } = layoutTown(town({ a: [count, 6, 3] }), formFactor);
      const building = layout.buildings[0]!;
      const room = building.rooms[0]!;
      expect(room.overflowDeskKeys).toEqual([]);
      // Every desk has a cell, in tab order, with a free spot left over.
      expect(room.cells.filter((c) => c.deskKey).map((c) => c.deskKey)).toEqual(
        desks("a/room-0", count),
      );
      expect(room.cells.some((c) => !c.deskKey)).toBe(true);
      // The building grows around its rooms, which never overlap, and the
      // town around its buildings.
      for (const placed of building.rooms) {
        expect(placed.x).toBeGreaterThanOrEqual(building.x);
        expect(placed.y).toBeGreaterThanOrEqual(building.y);
        expect(placed.x + placed.w).toBeLessThanOrEqual(
          building.x + building.w,
        );
        expect(placed.y).toBeGreaterThanOrEqual(building.lobbyY + LOBBY_ROWS);
        expect(overlaps(placed, building.lounge)).toBe(false);
        for (const cell of placed.cells) {
          expect(cell.x + CELL_TILES).toBeLessThanOrEqual(placed.x + placed.w);
          expect(cell.y + CELL_TILES).toBeLessThanOrEqual(placed.y + placed.h);
        }
        for (const other of building.rooms)
          if (other !== placed) expect(overlaps(placed, other)).toBe(false);
      }
      expect(layout.width).toBeGreaterThanOrEqual(building.x + building.w);
      expect(layout.height).toBeGreaterThanOrEqual(building.y + building.h);
    }
});

test("a room grows square to eight desks wide, then extends downward", () => {
  expect(TOWN_ROOM_TIERS[townTierFor(19)]).toEqual([5, 4]);
  expect(TOWN_ROOM_TIERS[townTierFor(24)]).toEqual([5, 5]);
  expect(TOWN_ROOM_TIERS[townTierFor(50)]).toEqual([8, 7]);
  expect(TOWN_ROOM_TIERS[townTierFor(100)]).toEqual([8, 13]);
  expect(TOWN_ROOM_TIERS[townTierFor(TOWN_DEFAULT_RENDERED_DESKS)]).toEqual([
    8, 16,
  ]);
});

test("reception queue and lounge spots sit on walkable building floor", () => {
  const { layout } = layoutTown(town({ a: [4, 4, 4, 4] }), "wide");
  const building = layout.buildings[0]!;
  for (const spot of [...building.queue, ...building.lounge.spots]) {
    expect(spot.x).toBeGreaterThan(building.x);
    expect(spot.x).toBeLessThan(building.x + building.w - 1);
    expect(spot.y).toBeGreaterThan(building.y + 1);
    expect(spot.y).toBeLessThan(building.y + building.h);
    expect(layout.ground[spot.y * layout.width + spot.x]).toBe(
      TownGround.building,
    );
  }
});

test("seat entries lie in an aisle beside the table", () => {
  const { layout } = layoutTown(town({ a: [6] }), "wide");
  const cell = layout.buildings[0]!.rooms[0]!.cells[0]!;
  for (let seat = 0; seat < 4; seat += 1) {
    const { entry } = townSeat(cell, seat);
    expect(entry.x === cell.x || entry.x === cell.x + 5).toBe(true);
  }
});

test("layout is deterministic for the same input", () => {
  const input = town({ a: [3, 9], b: [1, 1, 1, 1] });
  const one = layoutTown(input, "wide").layout;
  const two = layoutTown(input, "wide").layout;
  expect(Buffer.from(one.ground)).toEqual(Buffer.from(two.ground));
});

test("a desk's furniture follows its panes", () => {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "host", displayOrder: 0 }],
      rooms: [
        {
          key: "room",
          hostKey: "host",
          order: 0,
          deskKeys: ["solo", "pair", "trio", "team"],
          deskSeats: [1, 2, 3, 4],
        },
      ],
    },
    "wide",
  );
  const cells = new Map(
    layout.buildings[0]!.rooms[0]!.cells.flatMap((cell) =>
      cell.deskKey ? [[cell.deskKey, cell] as const] : [],
    ),
  );
  expect([...cells.values()].map((cell) => cell.seats)).toEqual([1, 2, 3, 4]);
  const solo = townSeat(cells.get("solo")!, 0);
  const pair = [0, 1].map((seat) => townSeat(cells.get("pair")!, seat));
  // A solo desk and a face-to-face pair sit at the table's middle.
  expect(solo.cx - solo.tableX).toBe(32);
  expect(pair.map((seat) => [seat.cx - seat.tableX, seat.top])).toEqual([
    [32, true],
    [32, false],
  ]);
  expect(townDeskSlots(3).length).toBe(4);
});

test("pinned desks take a room's first seats in tab order; unpinned, tab order again", () => {
  const input = town({ a: [5] });
  const keys = input.rooms[0]!.deskKeys;
  const pinned = new Map([
    [keys[3]!, null],
    [keys[1]!, null],
  ]);
  const first = layoutTown(
    input,
    "wide",
    new Map(),
    undefined,
    undefined,
    pinned,
  );
  const order = (layout: TownLayout) =>
    layout.buildings[0]!.rooms[0]!.cells.filter((cell) => cell.deskKey).map(
      (cell) => cell.deskKey,
    );
  // Pinned desks first, in their tab order; the rest follow in theirs.
  expect(order(first.layout)).toEqual([
    keys[1],
    keys[3],
    keys[0],
    keys[2],
    keys[4],
  ]);
  // Herdr reorders the tabs: the pinned desks still lead, in the new order.
  const reordered = [...keys].reverse();
  const second = layoutTown(
    { ...input, rooms: [{ ...input.rooms[0]!, deskKeys: reordered }] },
    "wide",
    first.memory,
    undefined,
    undefined,
    pinned,
  );
  expect(order(second.layout).slice(0, 2)).toEqual([keys[3], keys[1]]);
  // Unpinned, every desk follows tab order again.
  const unpinned = layoutTown(input, "wide", second.memory);
  expect(order(unpinned.layout)).toEqual([...keys]);
});

test("pinned desks keep the order given on the rug; one pinned later joins the end", () => {
  const input = town({ a: [5] });
  const keys = input.rooms[0]!.deskKeys;
  const order = (pinned: Map<string, number | null>) =>
    layoutTown(input, "wide", new Map(), undefined, undefined, pinned)
      .layout.buildings[0]!.rooms[0]!.cells.filter((cell) => cell.deskKey)
      .map((cell) => cell.deskKey);
  // Reordered on the rug: tab-3 first, then tab-1.
  const saved = new Map<string, number | null>([
    [keys[1]!, 1],
    [keys[3]!, 0],
  ]);
  expect(order(saved).slice(0, 3)).toEqual([keys[3], keys[1], keys[0]]);
  // Pinned since, without a saved place: after the saved ones, then tab order.
  saved.set(keys[4]!, null);
  saved.set(keys[0]!, null);
  expect(order(saved)).toEqual([keys[3], keys[1], keys[0], keys[4], keys[2]]);
  expect(townPinnedOrder(keys, saved)).toEqual([
    keys[3],
    keys[1],
    keys[0],
    keys[4],
  ]);
});

test("a pinned desk takes its first seat before a team join holds it", () => {
  const input = town({ a: [4] });
  const keys = input.rooms[0]!.deskKeys;
  // A join holds cell 0 for tab-2; tab-3 is pinned and takes it instead.
  const held = new Map([[keys[2]!, { col: 0, row: 0 }]]);
  const placed = layoutTown(
    input,
    "wide",
    new Map(),
    held,
    undefined,
    new Map([[keys[3]!, null]]),
  );
  expect(cellOf(placed.layout, keys[3]!)).toMatchObject({ col: 0, row: 0 });
  expect(placed.layout.deskCells.size).toBe(4);
  // Without the pin, the join keeps its held seat.
  const joined = layoutTown(input, "wide", new Map(), held);
  expect(cellOf(joined.layout, keys[2]!)).toMatchObject({ col: 0, row: 0 });
});

test("a folded room shows its pinned desks first", () => {
  const input = town({ a: [40] });
  input.rooms[0]!.deskFold = "folded";
  const last = input.rooms[0]!.deskKeys[39]!;
  const placed = layoutTown(
    input,
    "wide",
    new Map(),
    undefined,
    undefined,
    new Map([[last, null]]),
  );
  expect(cellOf(placed.layout, last)).toMatchObject({ col: 0, row: 0 });
});

test("a room grows to hold a held join seat", () => {
  const keys = desks("a/room-0", 2);
  const far = layoutTown(
    town({ a: [2] }),
    "wide",
    new Map(),
    new Map([[keys[0]!, { col: 3, row: 2 }]]),
  );
  const room = far.layout.buildings[0]!.rooms[0]!;
  expect(room.cols).toBeGreaterThan(3);
  expect(room.rows).toBeGreaterThan(2);
  expect(cellOf(far.layout, keys[0]!)).toMatchObject({ col: 3, row: 2 });
});

test("the container's size picks the shape, not one breakpoint", () => {
  // Rooms per row on Auto: each building chooses, up to what fits the width.
  const auto = (shape: TownShape, roomColumns: number) => ({
    ...shape,
    roomColumns,
    autoRooms: true,
  });
  expect(townShapeFor(390, 844)).toBe(TOWN_SHAPES.phone);
  expect(townShapeFor(1080, 1920)).toEqual(auto(TOWN_SHAPES.portrait, 4));
  expect(townShapeFor(960, 1080)).toEqual(auto(TOWN_SHAPES.portrait, 4));
  expect(townShapeFor(700, 600)).toEqual(auto(TOWN_SHAPES.medium, 2));
  expect(townShapeFor(1100, 800)).toEqual(auto(TOWN_SHAPES.medium, 4));
  expect(townShapeFor(1440, 900)).toEqual(auto(TOWN_SHAPES.wide, 5));
  // A chosen count holds for every building, a phone's too.
  expect(townShapeFor(390, 844, 2)).toEqual({
    ...TOWN_SHAPES.phone,
    roomColumns: 2,
  });
  expect(townShapeFor(1100, 800, 3)).toEqual({
    ...TOWN_SHAPES.medium,
    roomColumns: 3,
  });
  for (const shape of Object.values(TOWN_SHAPES)) {
    const tiers = townRoomTiers(shape.deskColumns);
    const [cols, rows] = tiers[tiers.length - 1]!;
    expect(cols).toBe(shape.deskColumns);
    expect(cols * rows).toBeGreaterThan(TOWN_DEFAULT_RENDERED_DESKS);
  }
});

/** The columns of a building's rooms, by their left edge, in room order. */
const columnsOf = (layout: TownLayout) => {
  const columns = new Map<number, string[]>();
  for (const room of layout.buildings[0]!.rooms)
    columns.set(room.x, [...(columns.get(room.x) ?? []), room.key]);
  return [...columns.values()];
};

test("a phone spreads compact rooms across the floor, three per row (#889)", () => {
  // The spread phone layout of 0.3.0, not one long column of rooms.
  const input = town({ a: [2, 2, 2, 2, 2, 2] });
  const { layout } = layoutTown(input, TOWN_SHAPES.phone);
  const columns = columnsOf(layout);
  expect(columns).toHaveLength(3);
  for (const column of columns) expect(column).toHaveLength(2);
  const rooms = layout.buildings[0]!.rooms;
  const rows = [...new Set(rooms.map((room) => room.y))];
  expect(rows).toHaveLength(2);
  for (const y of rows)
    expect(rooms.filter((room) => room.y === y)).toHaveLength(3);
  // Far shorter than the same rooms in one column: less to scroll.
  const column = layoutTown(input, { ...TOWN_SHAPES.phone, roomColumns: 1 });
  expect(layout.buildings[0]!.h).toBeLessThan(
    column.layout.buildings[0]!.h * 0.6,
  );
  // The first view fits the building's width at the overview level, where
  // each room shows its card.
  const phone = {
    width: 390,
    height: 844,
    inset: { top: 70, right: 0, bottom: 90, left: 0 },
  };
  const limits = townZoomLimits(layout, phone);
  expect(townLevel(limits.home, limits)).toBe("overview");
});

test("a phone keeps rooms four desks wide and grows big rooms downward", () => {
  const { layout } = layoutTown(
    town({ a: [100, 50, 24, 3, 2, 1], b: [3] }),
    TOWN_SHAPES.phone,
  );
  expect(layout.formFactor).toBe("narrow");
  expect(columnsOf(layout)).toHaveLength(3);
  const rooms = layout.buildings[0]!.rooms;
  for (const room of rooms) expect(room.cols).toBeLessThanOrEqual(4);
  expect(rooms[0]!.rows).toBeGreaterThan(4);
  // The first row of rooms stands level, under the reception lobby.
  expect(new Set(rooms.slice(0, 3).map((room) => room.y)).size).toBe(1);
  // Buildings stack.
  expect(layout.buildings[1]!.y).toBeGreaterThan(
    layout.buildings[0]!.y + layout.buildings[0]!.h,
  );
});

test("wide, medium and portrait shapes lay rooms out in columns", () => {
  const input = town({ a: [24, 6, 6, 3, 3, 3], b: [4] });
  const columns = (shape: (typeof TOWN_SHAPES)[keyof typeof TOWN_SHAPES]) =>
    columnsOf(layoutTown(input, shape).layout).length;
  expect(columns(TOWN_SHAPES.wide)).toBe(3);
  expect(columns(TOWN_SHAPES.medium)).toBe(2);
  expect(columns(TOWN_SHAPES.portrait)).toBe(2);
  expect(layoutTown(input, TOWN_SHAPES.portrait).layout.formFactor).toBe(
    "narrow",
  );
  const wide = layoutTown(input, TOWN_SHAPES.wide).layout;
  // Side by side on one street.
  expect(wide.buildings[1]!.y).toBe(
    wide.buildings[0]!.y + wide.buildings[0]!.h - wide.buildings[1]!.h,
  );
});

test("a room that grows moves only the rooms below it in its column", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const before = layoutTown(town({ a: [3, 3, 3, 3, 3, 3] }), shape);
    // The first room grows by many desks; it gains rows (and maybe columns).
    const after = layoutTown(
      town({ a: [60, 3, 3, 3, 3, 3] }),
      shape,
      before.memory,
    );
    const at = (layout: TownLayout) =>
      new Map(layout.buildings[0]!.rooms.map((room) => [room.key, room]));
    const was = at(before.layout);
    const now = at(after.layout);
    const grown = now.get("a/room-0")!;
    expect(grown.rows).toBeGreaterThan(was.get("a/room-0")!.rows);
    for (const [key, room] of now) {
      if (key === "a/room-0") continue;
      const old = was.get(key)!;
      const sameColumn = old.x === was.get("a/room-0")!.x;
      // Every room keeps its column; only rooms under the grown one move down.
      if (sameColumn)
        expect(room.y - old.y).toBe(grown.h - was.get("a/room-0")!.h);
      else expect(room.y).toBe(old.y);
    }
  }
});

test("reception, queue and bar stay on walkable floor in every shape", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const { layout } = layoutTown(town({ a: [100, 24, 4, 4] }), shape);
    const building = layout.buildings[0]!;
    const highest = Math.min(...building.rooms.map((room) => room.y));
    const lowest = Math.max(...building.rooms.map((room) => room.y + room.h));
    // Reception is at the top of the building and the bar at the bottom.
    expect(building.lobbyY).toBe(building.y + 2);
    expect(building.counter.y).toBeGreaterThan(building.lobbyY);
    for (const spot of building.queue) {
      expect(spot.y).toBeGreaterThan(building.counter.y);
      expect(spot.y).toBeLessThan(highest);
    }
    // The bar sits in a bottom corner, never across the whole bottom.
    expect(building.lounge.y + building.lounge.h).toBe(
      building.y + building.h - 1,
    );
    expect(building.lounge.w).toBeLessThan(building.w - 4);
    expect(lowest).toBeLessThanOrEqual(building.y + building.h);
    // The bar keeps at least the old lounge's twelve spots, all distinct.
    const spots = building.lounge.spots;
    expect(spots.length).toBeGreaterThanOrEqual(12);
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(spots.length);
    for (const spot of spots) {
      expect(spot.y).toBeGreaterThanOrEqual(building.lounge.y);
      expect(spot.y).toBeLessThan(building.lounge.y + building.lounge.h);
      expect(spot.x).toBeGreaterThanOrEqual(building.lounge.x);
      expect(spot.x).toBeLessThan(building.lounge.x + building.lounge.w);
      // No one stands on the bar counter.
      expect(
        spot.y === building.lounge.bar.y &&
          spot.x >= building.lounge.bar.x &&
          spot.x < building.lounge.bar.x + building.lounge.bar.w,
      ).toBe(false);
    }
    for (const spot of [...building.queue, ...building.lounge.spots]) {
      expect(layout.ground[spot.y * layout.width + spot.x]).toBe(
        TownGround.building,
      );
      for (const room of building.rooms)
        expect(
          spot.x >= room.x &&
            spot.x < room.x + room.w &&
            spot.y >= room.y &&
            spot.y < room.y + room.h,
        ).toBe(false);
    }
  }
});

type Lot = { x: number; y: number; w: number; h: number };

/** Which sides of a lot touch a road: the street above or below, a side road. */
function roadSides(layout: TownLayout, lot: Lot, facade: number) {
  const bottom = lot.y + lot.h + facade;
  const above = layout.roads.some(
    (road) => road + ROAD_BAND <= lot.y && lot.y - (road + ROAD_BAND) <= 12,
  );
  const below = layout.roads.some(
    (road) => road >= bottom && road - bottom <= 4,
  );
  const spans = (v: TownLayout["verticalRoads"][number]) =>
    v.y0 <= lot.y && v.y1 >= bottom;
  const left = layout.verticalRoads.some(
    (v) => spans(v) && v.x + ROAD_BAND === lot.x,
  );
  const right = layout.verticalRoads.some(
    (v) => spans(v) && v.x === lot.x + lot.w,
  );
  return [above, below, left, right].filter(Boolean).length;
}

const HOST_SETS: Record<string, number[]>[] = [
  { a: [3] },
  { a: [3], b: [2] },
  { a: [3], b: [2], c: [5] },
  { a: [3], b: [2], c: [5], d: [1] },
  { a: [3], b: [2], c: [5], d: [1], e: [4], f: [2] },
  // Mixed widths: stacked lots narrower than the widest keep their road.
  { a: [24], b: [24, 24] },
  { a: [24, 24, 24], b: [3], c: [24, 24] },
  // A first lot far shorter than its neighbour still meets the street above.
  { a: [24, 4], b: [35] },
];

test("every building has roads on at least three sides", () => {
  for (const shape of Object.values(TOWN_SHAPES))
    for (const hosts of HOST_SETS) {
      const { layout } = layoutTown(town(hosts), shape);
      for (const building of layout.buildings)
        expect(roadSides(layout, building, 2)).toBeGreaterThanOrEqual(3);
      // Streets and side roads are road ground.
      for (const road of layout.roads)
        expect(layout.ground[(road + 2) * layout.width + 1]).toBe(
          TownGround.road,
        );
    }
});

test("a road runs down each side of the town, matching street to street", () => {
  for (const shape of Object.values(TOWN_SHAPES))
    for (const hosts of [{ a: [3] }, ...HOST_SETS]) {
      const { layout } = layoutTown(town(hosts), shape);
      const { width, ground } = layout;
      const at = (x: number, y: number) => ground[y * width + x];
      const land = townLandscape(layout);
      const streets = [...layout.roads].sort((a, b) => a - b);
      for (let row = 1; row < streets.length; row += 1) {
        const y0 = streets[row - 1]! + ROAD_BAND;
        const y1 = streets[row]!;
        const lots = layout.buildings
          .filter((b) => b.y >= y0 && b.y < y1)
          .sort((a, b) => a.x - b.x);
        const first = lots[0]!;
        const last = lots[lots.length - 1]!;
        const sides = layout.verticalRoads.filter(
          (v) => v.y0 === y0 && v.y1 === y1,
        );
        const leftRoad = sides.find((v) => v.x + ROAD_BAND === first.x);
        const rightRoad = sides.find((v) => v.x === last.x + last.w);
        expect(leftRoad?.edge).toBe(true);
        expect(rightRoad?.edge).toBeUndefined();
        // Nothing stands left of the left road but land.
        expect(Math.min(...sides.map((v) => v.x))).toBe(leftRoad!.x);
        // The same pavement, carriageway and pavement, from the street above
        // to the street below, as the right road.
        for (const road of [leftRoad!, rightRoad!]) {
          for (let y = y0; y < y1; y += 1) {
            expect([y, at(road.x, y), at(road.x + 4, y)]).toEqual([
              y,
              TownGround.walk,
              TownGround.walk,
            ]);
            for (let x = road.x + 1; x < road.x + 4; x += 1)
              expect(at(x, y)).toBe(TownGround.road);
            expect(land.objectAt(road.x + 2, y)).toBeNull();
          }
          for (let x = road.x; x < road.x + ROAD_BAND; x += 1) {
            expect(at(x, y0 - 2)).toBe(TownGround.road);
            expect(at(x, y1 + 2)).toBe(TownGround.road);
          }
        }
        // The landscape starts beyond it: grass ground right outside.
        for (let y = y0; y < y1; y += 1)
          expect(at(leftRoad!.x - 1, y)).toBe(TownGround.grass);
      }
    }
});

test("the town center stands at the top, just across the first street", () => {
  for (const shape of Object.values(TOWN_SHAPES))
    for (const hosts of [...HOST_SETS, {}]) {
      const { layout } = layoutTown(town(hosts), shape);
      const { center, buildings } = layout;
      const first = Math.min(...layout.roads);
      expect(center.x).toBeGreaterThanOrEqual(3);
      expect(center.x + center.w).toBeLessThanOrEqual(layout.width - 3);
      // Above the first street, its front steps right on the pavement with
      // no courtyard between: no building, road or plaza column beside it.
      expect(center.street).toBe(first);
      expect(center.y + center.h).toBe(first);
      for (const building of buildings)
        expect(building.y).toBeGreaterThan(first + ROAD_BAND);
      for (const road of layout.verticalRoads)
        expect(road.y0).toBeGreaterThan(first);
      // Centred over the first row of buildings (the town's, without any).
      // A phone's stacked column keeps its post office left of the center:
      // there the center moves right off the axis only as far as that takes
      // (#1033), the lot at the column's left edge.
      const row = buildings.filter((b) => b.y < layout.roads[1]!);
      if (row.length) {
        const axis =
          (Math.min(...row.map((b) => b.x)) +
            Math.max(...row.map((b) => b.x + b.w))) /
          2;
        const off = Math.abs(center.x + center.w / 2 - axis);
        if (layout.formFactor === "narrow" && off > 1) {
          expect(center.x + center.w / 2).toBeGreaterThan(axis);
          expect(center.x - TOWN_POST_ROOM).toBe(MARGIN + ROAD_GAP);
        } else expect(off).toBeLessThanOrEqual(1);
      }
      // A phone's center fits its narrowest building's view.
      if (townPhoneShape(shape))
        for (const building of buildings)
          expect(center.w).toBeLessThanOrEqual(building.w);
      // Its steps stand on a paved apron at the pavement; no tree on it.
      const middle = center.x + Math.floor(center.w / 2);
      for (let y = center.y + center.h - 2; y < center.street; y += 1)
        expect(layout.ground[y * layout.width + middle]).toBe(TownGround.plaza);
      expect(layout.ground[center.street * layout.width + middle]).toBe(
        TownGround.walk,
      );
      // The pavement's lamps leave its steps and wings clear.
      for (const lamp of layout.lamps)
        expect(
          lamp.y === center.street &&
            lamp.x >= center.x - 1 &&
            lamp.x <= center.x + center.w,
        ).toBe(false);
      const land = townLandscape(layout);
      for (let y = center.y - 1; y <= center.street; y += 1)
        for (let x = center.x - 1; x <= center.x + center.w; x += 1)
          expect(land.objectAt(x, y)).toBeNull();
    }
});

test("wide buildings stand side by side, one street apart, under the center", () => {
  const shape = TOWN_SHAPES.wide;
  let previous: TownLayout | null = null;
  for (const count of [1, 2, 3, 4, 6, 9]) {
    const hosts = Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`h${i}`, [4, 2]]),
    );
    const { layout } = layoutTown(town(hosts), shape);
    const { center } = layout;
    // Neighbours in a row are separated only by their side road.
    const row = layout.buildings
      .filter((b) => b.y < layout.roads[1]!)
      .sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i += 1)
      expect(row[i]!.x - (row[i - 1]!.x + row[i - 1]!.w)).toBe(ROAD_BAND);
    // The center faces the first row across one street and its yard.
    expect(center.street).toBe(layout.roads[0]!);
    expect(Math.min(...row.map((b) => b.y))).toBe(
      layout.roads[0]! + ROAD_BAND + 2,
    );
    // It stays put at the top whatever the town's size.
    if (previous) expect(center.y).toBe(previous.center.y);
    previous = layout;
  }
});

test("the first street runs above the first row and on past the last crossing", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const { layout } = layoutTown(town({ a: [3], b: [2] }), shape);
    const top = Math.min(...layout.roads);
    expect(top).toBeLessThan(Math.min(...layout.buildings.map((b) => b.y)));
    // Crossings meet the topmost street from below; the bus stop needs four
    // walkable pavement tiles right of the last one, before the margin.
    const crossings = layout.verticalRoads.filter(
      (v) => v.y1 === top || v.y0 === top + ROAD_BAND,
    );
    expect(crossings.length).toBeGreaterThan(0);
    const last = Math.max(...crossings.map((v) => v.x));
    for (let x = last + ROAD_BAND; x < last + ROAD_BAND + 4; x += 1)
      expect(layout.ground[top * layout.width + x]).toBe(TownGround.walk);
    expect(last + ROAD_BAND + 4).toBeLessThanOrEqual(layout.width - 3);
    // The street is open to the town's right edge, or a wide town's
    // promenade, the sea beyond it.
    const end = townHarbourLot(layout)?.streetEnd ?? layout.width;
    expect(layout.ground[(top + 2) * layout.width + end - 1]).toBe(
      TownGround.road,
    );
  }
});

test("front doors open onto the street above and bar doors onto the one below", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const { layout } = layoutTown(town({ a: [3], b: [2] }), shape);
    for (const building of layout.buildings) {
      for (let y = building.y - 1; ; y -= 1) {
        const type = layout.ground[y * layout.width + building.entryX];
        expect(type).toBe(TownGround.walk);
        if (layout.roads.some((road) => y === road + ROAD_BAND - 1)) break;
      }
      expect(
        layout.ground[(building.roadY - 1) * layout.width + building.barDoorX],
      ).toBe(TownGround.walk);
    }
  }
});

test("rooms clear of the bar reach the bottom; the bar stays under its own column", () => {
  // Two columns: the tall left one runs down beside the bar and its Add room
  // doorway, which sit under the wide right one without making the building
  // taller.
  const { layout } = layoutTown(town({ a: [100, 24] }), TOWN_SHAPES.wide);
  const building = layout.buildings[0]!;
  const [tall, short] = building.rooms;
  const bottom = building.y + building.h;
  expect(tall!.x + tall!.w).toBeLessThanOrEqual(building.lounge.x);
  expect(tall!.y + tall!.h).toBe(bottom - 2);
  expect(short!.y + short!.h).toBeLessThanOrEqual(building.lounge.y);
  expect(tall!.x + tall!.w).toBeLessThan(building.addRoom.x);
  expect(building.lounge.y + building.lounge.h).toBe(bottom - 1);
  expect(
    building.barDoorX >= building.lounge.x &&
      building.barDoorX < building.lounge.x + building.lounge.w,
  ).toBe(true);
});

test("the bar sits beneath the last room column in every shape and size", () => {
  for (const shape of Object.values(TOWN_SHAPES))
    for (const rooms of [
      [],
      [1],
      [3],
      [9],
      [24],
      [35],
      [100],
      [24, 4],
      [4, 100],
      [4, 4, 4],
    ]) {
      const { layout } = layoutTown(town({ a: rooms }), shape);
      const building = layout.buildings[0]!;
      const { lounge, rooms: placed } = building;
      const wall = building.x + building.w - 2;
      expect(lounge.w).toBeGreaterThanOrEqual(12);
      expect(lounge.w).toBeLessThanOrEqual(20);
      expect(lounge.spots.length).toBeGreaterThanOrEqual(12);
      expect(lounge.spots.length).toBeLessThanOrEqual(15);
      // With no rooms, the bar keeps the bottom-right corner.
      if (!placed.length) expect(lounge.x + lounge.w).toBe(wall);
      if (!placed.length) continue;
      const lastX = Math.max(...placed.map((room) => room.x));
      const column = placed.filter((room) => room.x === lastX);
      const columnRight = Math.max(...column.map((room) => room.x + room.w));
      // Under the column, not beside it, and below its lowest room; its right
      // end is the column's (the right wall when no floor is spare), unless
      // the Add room doorway by the left wall pushed a sofa-corner bar right
      // (a wider bar gives up stools for it instead).
      expect(lounge.x).toBeLessThan(columnRight);
      if (lounge.x + lounge.w !== Math.min(columnRight + 1, wall)) {
        expect(building.addRoom.x).toBe(building.x + 2);
        expect(lounge.w).toBe(12);
      }
      for (const room of column)
        expect(room.y + room.h).toBeLessThanOrEqual(lounge.y);
    }
});

test("rooms keep their place inside the building", () => {
  const { layout } = layoutTown(town({ a: [3, 9, 2] }), TOWN_SHAPES.wide);
  const building = layout.buildings[0]!;
  // Rooms start under the reception lobby, nine rows below the roof line.
  expect(Math.min(...building.rooms.map((room) => room.y))).toBe(
    building.y + 9,
  );
});

const roomsAt = (layout: TownLayout) =>
  new Map(
    layout.buildings
      .flatMap((building) => building.rooms)
      .map((room) => [
        room.key,
        { x: room.x, y: room.y, w: room.w, h: room.h },
      ]),
  );

/** The input with its rooms in this order (Herdr's, after a move). */
function ordered(input: TownInput, order: readonly string[]): TownInput {
  return {
    ...input,
    rooms: input.rooms.map((room) =>
      order.includes(room.key)
        ? { ...room, order: order.indexOf(room.key) }
        : room,
    ),
  };
}

/**
 * Every room of every building stands clear of the others, inside its walls,
 * and clear of the bar and the + Add room doorway beside it.
 */
function expectClear(layout: TownLayout) {
  for (const building of layout.buildings) {
    expectAddRoomBesideBar(building);
    const rooms = building.rooms;
    for (const room of rooms) {
      expect(room.x).toBeGreaterThanOrEqual(building.x + 2);
      expect(room.y).toBeGreaterThanOrEqual(building.y + 9);
      expect(room.x + room.w).toBeLessThanOrEqual(building.x + building.w - 2);
      expect(room.y + room.h).toBeLessThanOrEqual(building.y + building.h - 2);
      // The bar and the Add room doorway stay clear of every room.
      expect(overlaps(room, building.lounge)).toBe(false);
      expect(overlaps(room, building.addRoom)).toBe(false);
      for (const other of rooms)
        if (other !== room)
          expect(
            overlaps(
              { x: room.x - 1, y: room.y - 1, w: room.w + 2, h: room.h + 2 },
              other,
            ),
          ).toBe(false);
    }
  }
}

test("a dropped room lands where the preview showed, as a reload lays it out", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const input = town({ a: [3, 3, 3, 3, 3, 3], b: [24, 1] });
    const live = layoutTown(input, shape);
    const building = live.layout.buildings[0]!;
    // Every spot in the building, a few tiles apart, for the first room.
    for (let ty = building.y; ty < building.y + building.h; ty += 4)
      for (let tx = building.x; tx < building.x + building.w; tx += 5) {
        const spot = townRoomSpotAt(live.layout, "a/room-0", tx, ty)!;
        const placement = townRoomPlacement(
          live.layout,
          "a",
          new Map([["a/room-0", spot]]),
        )!;
        // Herdr's order follows the rooms' reading order.
        const moved = ordered(input, placement.order);
        const after = layoutTown(
          moved,
          shape,
          live.memory,
          undefined,
          placement.spots,
        );
        expect(roomsAt(after.layout)).toEqual(placement.rooms);
        // The room stands exactly where it was dropped.
        const placed = after.layout.buildings[0]!.rooms.find(
          (room) => room.key === "a/room-0",
        )!;
        const lot = after.layout.buildings[0]!;
        expect({ x: placed.x - lot.x, y: placed.y - lot.y }).toEqual(spot);
        expectClear(after.layout);
        // A reload (no memory) shows the same; so does a device that has
        // not seen Herdr's new order yet.
        const reload = layoutTown(
          moved,
          shape,
          new Map(),
          undefined,
          placement.spots,
        );
        expect(townGeometryKey(reload.layout)).toBe(
          townGeometryKey(after.layout),
        );
        const stale = layoutTown(
          input,
          shape,
          live.memory,
          undefined,
          placement.spots,
        );
        expect(roomsAt(stale.layout)).toEqual(placement.rooms);
      }
  }
});

test("a room moved onto others pushes them down, and the building grows to fit", () => {
  const input = town({ a: [3, 3, 3, 3] });
  const live = layoutTown(input, TOWN_SHAPES.wide);
  const at = roomsAt(live.layout);
  const building = live.layout.buildings[0]!;
  // Room 3 dropped onto room 0's spot: room 0 makes way below it.
  const was = at.get("a/room-0")!;
  const placement = townRoomPlacement(
    live.layout,
    "a",
    new Map([["a/room-3", { x: was.x - building.x, y: was.y - building.y }]]),
  )!;
  expect(placement.changed).toBe(true);
  const now = placement.rooms;
  expect(now.get("a/room-3")).toMatchObject({ x: was.x, y: was.y });
  expect(now.get("a/room-0")!.y).toBeGreaterThan(was.y);
  expect(placement.order[0]).toBe("a/room-3");
  const after = layoutTown(
    ordered(input, placement.order),
    TOWN_SHAPES.wide,
    live.memory,
    undefined,
    placement.spots,
  );
  expectClear(after.layout);
  // Dropped back on its own spot, nothing changes.
  const own = at.get("a/room-1")!;
  expect(
    townRoomPlacement(
      live.layout,
      "a",
      new Map([["a/room-1", { x: own.x - building.x, y: own.y - building.y }]]),
    )!.changed,
  ).toBe(false);
});

test("placed rooms stay clear when a room grows or a new one opens", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    const input = town({ a: [3, 3, 3] });
    const live = layoutTown(input, shape);
    const building = live.layout.buildings[0]!;
    const placement = townRoomPlacement(
      live.layout,
      "a",
      new Map([["a/room-2", { x: 2, y: building.h - 2 - 6 }]]),
    )!;
    // Room 0 grows under its saved spot, and a fourth room opens unsaved.
    const grown = town({ a: [40, 3, 3, 3] });
    const after = layoutTown(
      grown,
      shape,
      live.memory,
      undefined,
      placement.spots,
    );
    expectClear(after.layout);
    expect(after.layout.buildings[0]!.rooms).toHaveLength(4);
  }
});

test("Move before and after swap a room with its reading-order neighbour", () => {
  const input = town({ a: [3, 3, 3], b: [3, 3] });
  const live = layoutTown(input, TOWN_SHAPES.wide).layout;
  const at = roomsAt(live);
  expect(townRoomNeighbor(live, "a/room-0", -1)).toBeNull();
  expect(townRoomNeighbor(live, "a/room-0", 1)!.key).toBe("a/room-1");
  const swapped = townRoomSwap(live, "a/room-1", -1)!;
  expect(swapped.rooms.get("a/room-1")).toMatchObject({
    x: at.get("a/room-0")!.x,
    y: at.get("a/room-0")!.y,
  });
  expect(swapped.order.slice(0, 2)).toEqual(["a/room-1", "a/room-0"]);
  // The last room of a building has nothing after it.
  expect(townRoomSwap(live, "b/room-1", 1)).toBeNull();
});

test("a carried room's spot stays inside its own building", () => {
  // Four rooms leave the first one room to move down as well as across.
  const live = layoutTown(
    town({ a: [3, 3, 3, 3], b: [3] }),
    TOWN_SHAPES.wide,
  ).layout;
  const building = live.buildings[0]!;
  const room = building.rooms[0]!;
  expect(townRoomSpotAt(live, room.key, -50, -50)).toEqual({ x: 2, y: 9 });
  expect(townRoomSpotAt(live, room.key, 9999, 9999)).toEqual({
    x: building.w - 2 - room.w,
    y: building.h - 2 - room.h,
  });
  // Spots are whole tiles from the building's corner.
  expect(
    townRoomSpotAt(live, room.key, building.x + 10.4, building.y + 9.6),
  ).toEqual({ x: 10, y: 10 });
  // A room is placed only in its own host's building.
  expect(
    townRoomPlacement(live, "b", new Map([[room.key, { x: 2, y: 9 }]])),
  ).toBeNull();
});

test("a move, not a reflow: saved spots or the workspace order changed", () => {
  const input = town({ a: [3, 3, 3], b: [2] });
  const before = layoutTown(input, TOWN_SHAPES.wide);
  const grown = layoutTown(
    town({ a: [30, 3, 3, 3], b: [2] }),
    TOWN_SHAPES.wide,
    before.memory,
  );
  expect(townRoomsMoved(before.layout, grown.layout)).toBe(false);
  const reordered = layoutTown(
    ordered(input, ["a/room-2", "a/room-0", "a/room-1"]),
    TOWN_SHAPES.wide,
    before.memory,
  );
  expect(townRoomsMoved(before.layout, reordered.layout)).toBe(true);
  const spots = new Map([["a/room-0", { x: 2, y: 30 }]]);
  const placed = layoutTown(
    input,
    TOWN_SHAPES.wide,
    before.memory,
    undefined,
    spots,
  );
  expect(townRoomsMoved(before.layout, placed.layout)).toBe(true);
  // The same saved spots again are no move.
  const again = layoutTown(
    input,
    TOWN_SHAPES.wide,
    placed.memory,
    undefined,
    spots,
  );
  expect(townRoomsMoved(placed.layout, again.layout)).toBe(false);
});

/**
 * A building's + Add room doorway: one tile left of the bar, in its rows
 * under the counter, inside the left wall, and clear of the facade below.
 */
function expectAddRoomBesideBar(building: TownLayout["buildings"][number]) {
  const { addRoom, lounge } = building;
  expect(addRoom.x + addRoom.w + 1).toBe(lounge.x);
  expect(addRoom.y).toBe(lounge.y + 1);
  expect(addRoom.y + addRoom.h).toBe(lounge.y + lounge.h);
  expect(addRoom.y + addRoom.h).toBeLessThan(building.y + building.h);
  expect(addRoom.x).toBeGreaterThanOrEqual(building.x + 2);
  expect(overlaps(addRoom, lounge)).toBe(false);
}

/** The input with one more room on `hostKey`: a new workspace, one tab. */
function withNewRoom(input: TownInput, hostKey: string, key: string) {
  const order = input.rooms.filter((room) => room.hostKey === hostKey).length;
  return {
    ...input,
    rooms: [...input.rooms, { key, hostKey, order, deskKeys: [`${key}/t`] }],
  };
}

/** Where a building's Add room doorway stands, from its bar's corner. */
const doorwayAtBar = (layout: TownLayout, hostKey: string) => {
  const { addRoom, lounge } = layout.buildings.find(
    (b) => b.hostKey === hostKey,
  )!;
  return { ...addRoom, x: addRoom.x - lounge.x, y: addRoom.y - lounge.y };
};

test("every building's Add room doorway stands just left of its bar", () => {
  for (const shape of Object.values(TOWN_SHAPES))
    for (const rooms of [[], [1], [3], [24], [100], [24, 4], [4, 100]]) {
      const { layout } = layoutTown(town({ a: rooms, b: [2, 2] }), shape);
      expectClear(layout);
    }
});

test("the Add room doorway stays beside the bar as rooms open, move and tidy", () => {
  for (const shape of Object.values(TOWN_SHAPES)) {
    let input = town({ a: [3, 15, 1], b: [], c: [24, 2, 2, 2, 7] });
    let live = layoutTown(input, shape);
    const at = (hostKey: string) => doorwayAtBar(live.layout, hostKey);
    const fixed = at("a");
    for (let added = 0; added < 4; added += 1)
      for (const hostKey of ["a", "b", "c"]) {
        input = withNewRoom(input, hostKey, `${hostKey}/new-${added}`);
        live = layoutTown(input, shape, live.memory);
        expectClear(live.layout);
        expect(at(hostKey)).toEqual(fixed);
      }
    // Move a room to the bottom left, by the doorway, then tidy.
    const moved = townRoomPlacement(
      live.layout,
      "a",
      new Map([["a/room-0", { x: 2, y: 200 }]]),
    )!;
    live = layoutTown(input, shape, live.memory, undefined, moved.spots);
    expectClear(live.layout);
    expect(at("a")).toEqual(fixed);
    const tidy = townRoomTidy(live.layout, "a")!;
    live = layoutTown(input, shape, live.memory, undefined, tidy.spots);
    expectClear(live.layout);
    expect(at("a")).toEqual(fixed);
  }
});

/** Distinct left edges of a building's rooms: how many rooms per row it has. */
const roomsPerRowOf = (layout: TownLayout) =>
  new Set(layout.buildings[0]!.rooms.map((room) => room.x)).size;

/** A building's width over its floor's height. */
const aspectOf = (layout: TownLayout) =>
  layout.buildings[0]!.w / layout.buildings[0]!.floorH;

test("on Auto a building of many rooms stays about square, a small one compact (#1188)", () => {
  // The chat docked beside Town: about 1100 px wide.
  const shape = townShapeFor(1100, 800);
  const many = layoutTown(town({ local: Array(20).fill(1) }), shape).layout;
  expect(roomsPerRowOf(many)).toBeGreaterThan(2);
  expect(aspectOf(many)).toBeGreaterThanOrEqual(0.9);
  expect(aspectOf(many)).toBeLessThanOrEqual(1.5);
  // Two rooms per row, as this width gave before, made a tower.
  const tower = layoutTown(town({ local: Array(20).fill(1) }), {
    ...shape,
    roomColumns: 2,
    autoRooms: false,
  }).layout;
  expect(aspectOf(tower)).toBeLessThan(0.7);
  const few = layoutTown(town({ local: [1, 1] }), shape).layout;
  expect(roomsPerRowOf(few)).toBeLessThanOrEqual(2);
  // While the scene is live, a room that grows keeps the building's rooms per
  // row: only rooms below it in its column move.
  const grownCounts = Array(20).fill(1);
  grownCounts[1] = 40;
  const first = layoutTown(town({ local: Array(20).fill(1) }), shape);
  const grown = layoutTown(
    town({ local: grownCounts }),
    shape,
    first.memory,
  ).layout;
  expect(roomsPerRowOf(grown)).toBe(roomsPerRowOf(first.layout));
  const columnOf = (layout: TownLayout) => {
    const xs = [...new Set(layout.buildings[0]!.rooms.map((r) => r.x))].sort(
      (a, b) => a - b,
    );
    return layout.buildings[0]!.rooms.map((room) => xs.indexOf(room.x));
  };
  expect(columnOf(grown)).toEqual(columnOf(first.layout));
  const column = columnOf(first.layout)[1];
  first.layout.buildings[0]!.rooms.forEach((room, index) => {
    if (columnOf(first.layout)[index] !== column)
      expect(grown.buildings[0]!.rooms[index]!.y).toBe(room.y);
  });
  // Never more per row than fits the width.
  const narrow = layoutTown(
    town({ local: Array(40).fill(1) }),
    townShapeFor(700, 600),
  ).layout;
  expect(roomsPerRowOf(narrow)).toBe(2);
});

test("a chosen rooms per row reflows at once, even with remembered columns (#1188)", () => {
  const input = town({ local: Array(12).fill(1) });
  const four = layoutTown(input, townShapeFor(1100, 800, 4));
  expect(roomsPerRowOf(four.layout)).toBe(4);
  const two = layoutTown(input, townShapeFor(1100, 800, 2), four.memory);
  expect(roomsPerRowOf(two.layout)).toBe(2);
  const again = layoutTown(input, townShapeFor(1100, 800, 4), two.memory);
  expect(roomsPerRowOf(again.layout)).toBe(4);
  // Each of the four columns holds three rooms, none left empty.
  const columns = new Map<number, number>();
  for (const room of again.layout.buildings[0]!.rooms)
    columns.set(room.x, (columns.get(room.x) ?? 0) + 1);
  expect([...columns.values()]).toEqual([3, 3, 3, 3]);
});

test("one saved room spot never narrows a building to its width (#1188)", () => {
  // A host's building with one room moved by hand (its saved spot) and the
  // rest never moved, as a merged runtime's rooms are: they still fill the
  // rows the shape allows, and the saved room keeps its spot.
  const input = town({ local: Array(21).fill(1) });
  const saved = new Map([["local/room-0", { x: 2, y: 9 }]]);
  const { layout } = layoutTown(
    input,
    TOWN_SHAPES.wide,
    new Map(),
    undefined,
    saved,
  );
  const building = layout.buildings[0]!;
  const first = building.rooms[0]!;
  expect({ x: first.x - building.x, y: first.y - building.y }).toEqual({
    x: 2,
    y: 9,
  });
  expect(roomsPerRowOf(layout)).toBe(3);
  const rooms = building.rooms;
  for (const [i, a] of rooms.entries())
    for (const b of rooms.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
  // Without a saved spot the same rooms stack to the same width.
  const stacked = layoutTown(input, TOWN_SHAPES.wide).layout;
  expect(building.w).toBe(stacked.buildings[0]!.w);
});
