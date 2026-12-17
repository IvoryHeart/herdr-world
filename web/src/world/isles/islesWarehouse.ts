import { PULL_REQUEST_BAYS } from "../../../../shared/worldSources";
import { WAREHOUSE_BAY_COLORS } from "../places/warehouse/model";
import type {
  WarehouseFit,
  WarehouseInPlace,
  WarehouseSpot,
  WarehouseStoreyFit,
} from "../places/warehouse/useWarehouseInPlace";
import type { IslesInPlaceDrawing, IslesPiece } from "./islesInPlaceMeshes";
import {
  islesWarehouseFloorFit,
  islesWarehouseFloorPlace,
} from "./islesWarehouseFloor";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
  IslesRect,
} from "./islesPlaceController";

/**
 * The Warehouse opened in place in the World view (task 6.2): the shared
 * model (places/warehouse/useWarehouseInPlace.tsx) drawn inside its
 * building. The bays' heads run along the top; under them a storey per
 * repository, its plank in the repository's colour and a crate per pull
 * request on its bay's shelves; the foot holds the floor pager, the way up
 * and (on a phone) the filter; the filter board stands over the roof on a
 * desktop. Upstairs the building grows a board per merged day and the open
 * day's list. This is the phone's layout; a desktop draws the prototype's
 * loading floor (islesWarehouseFloor.tsx).
 */

type Building = { w: number; h: number; d: number };
type Local = { x: number; y: number; w: number; h: number };

const M = 0.08;
const GAP = 0.03;
const MEASURES = {
  wide: { head: 0.12, sign: 0.1, crate: 0.15, shelf: 0.02, more: 0.08 },
  phone: { head: 0.16, sign: 0.16, crate: 0.22, shelf: 0.02, more: 0 },
} as const;
const SLAB = 0.03;
const EPS = 1e-9;
const FOOT = { wide: 0.2, phone: 0.36 } as const;
/** The crates a lane may show at most (Town's LANE_MOST). */
const LANE_MOST = 10;
const BOARD = 0.42;
/** Room right of the building for the docked card on a desktop. */
const CARD_ROOM = 1.1;
const UPPER = {
  wide: { title: 0.12, day: 0.22, row: 0.11, more: 0.08, down: 0.12, rows: 4 },
  phone: { title: 0.16, day: 0.3, row: 0.22, more: 0.16, down: 0.2, rows: 2 },
} as const;
const UNKNOWN = "#6b7a8f";
const CARDBOARD = 0xd9c8a3;
const LABEL = 0xefe3c4;
const DARK = 0x1d2440;
const WOOD = 0x3c2f25;
const PAPER = 0xf3ecd8;
/** The prototype's brick hall, as the Warehouse outside (islesCivicArt.ts). */
const BRICK = 0xb8674e;

const hex = (colour: string) => Number.parseInt(colour.slice(1), 16);

/** A lane's head board: cream, over a bar in its bay's colour (as Town's). */
function headBoard(
  head: Local,
  bay: (typeof PULL_REQUEST_BAYS)[number],
  front: number,
): IslesPiece[] {
  const y = head.y - head.h / 2;
  return [
    {
      x: head.x,
      y: y + 0.02,
      z: front - 0.06,
      w: head.w,
      h: head.h - 0.02,
      d: 0.03,
      color: PAPER,
    },
    {
      x: head.x,
      y,
      z: front - 0.06,
      w: head.w,
      h: 0.02,
      d: 0.03,
      color: hex(WAREHOUSE_BAY_COLORS[bay]),
    },
  ];
}

/** The warehouse's measures in the World view, on a phone or wider. */
function geometry(building: Building, phone: boolean) {
  const { w, h } = building;
  const m = phone ? MEASURES.phone : MEASURES.wide;
  const foot = phone ? FOOT.phone : FOOT.wide;
  const top = h - 0.06 - (phone ? 0 : m.head + 0.03);
  const area = { y0: foot + 0.02, y1: top };
  const laneW = (w - 2 * M - (PULL_REQUEST_BAYS.length - 1) * GAP) / 6;
  const bayX = (b: number) => -w / 2 + M + b * (laneW + GAP) + laneW / 2;
  const pitch = m.crate + m.shelf;
  const upper = phone ? UPPER.phone : UPPER.wide;
  const rise =
    0.04 +
    upper.title +
    0.03 +
    upper.day +
    0.04 +
    upper.rows * upper.row +
    0.02 +
    upper.more +
    0.04 +
    upper.down +
    0.04;
  const atOnce = phone ? 1 : 2;
  return {
    w,
    h,
    m,
    foot,
    area,
    laneW,
    bayX,
    pitch,
    upper,
    rise,
    phone,
    atOnce,
  };
}

type Geometry = ReturnType<typeof geometry>;

type LaneAt = Local & {
  bay: (typeof PULL_REQUEST_BAYS)[number];
  head: Local | null;
  rows: Local[];
  more: Local | null;
};

type StoreyAt = { box: Local; sign: Local; room: number; lanes: LaneAt[] };

/** Where the storeys on show stand and how much each lane shows. */
function storeys(
  g: Geometry,
  counts: readonly (readonly number[])[],
): StoreyAt[] {
  const { m, area, pitch } = g;
  // A page with fewer storeys keeps their height: the rest stands empty.
  const height = (area.y1 - area.y0) / Math.max(counts.length, g.atOnce);
  return counts.map((lanes, index) => {
    const y1 = area.y1 - index * height;
    const y0 = y1 - height;
    const box = { x: 0, y: (y0 + y1) / 2, w: g.w - 2 * M, h: height };
    const sign = { x: 0, y: y1 - m.sign / 2, w: g.w - 2 * M, h: m.sign };
    const first = y1 - m.sign - 0.02;
    const floor = y0 + SLAB;
    if (!g.phone) {
      const room = Math.min(
        LANE_MOST,
        Math.max(1, Math.floor((first - floor - m.more) / pitch)),
      );
      return {
        box,
        sign,
        room,
        lanes: PULL_REQUEST_BAYS.map((bay, b) => {
          const count = lanes[b] ?? 0;
          const x = g.bayX(b);
          const rows = Array.from(
            { length: Math.min(count, room) },
            (_, row) => ({
              x,
              y: first - row * pitch - g.m.crate / 2,
              w: g.laneW,
              h: g.m.crate,
            }),
          );
          const end = first - room * pitch;
          return {
            bay,
            x,
            y: (first + floor) / 2,
            w: g.laneW,
            h: first - floor,
            head: null,
            rows,
            more:
              count > room
                ? { x, y: end - m.more / 2, w: g.laneW, h: m.more }
                : null,
          };
        }),
      };
    }
    // A phone stacks the storey's non-empty lanes, as many crates each as fit.
    const shown = PULL_REQUEST_BAYS.flatMap((bay, b) =>
      (lanes[b] ?? 0) > 0 ? [{ bay, count: lanes[b]! }] : [],
    );
    const need = (room: number) =>
      shown.reduce(
        (sum, lane) => sum + m.head + Math.min(lane.count, room) * pitch + 0.02,
        0,
      );
    let room = LANE_MOST;
    while (room > 1 && need(room) > first - floor) room -= 1;
    // Every lane at one crate still too tall: they all shrink to fit.
    const k = Math.min(1, (first - floor) / Math.max(need(room), EPS));
    const head = m.head * k;
    const crate = m.crate * k;
    const step = pitch * k;
    let y = first;
    const width = g.w - 2 * M;
    return {
      box,
      sign,
      room,
      lanes: shown.map(({ bay, count }) => {
        const board = { x: 0, y: y - head / 2, w: width, h: head };
        y -= head;
        const rows = Array.from(
          { length: Math.min(count, room) },
          (_, row) => ({
            x: 0,
            y: y - row * step - crate / 2,
            w: width,
            h: crate,
          }),
        );
        const top = y;
        y -= Math.min(count, room) * step + 0.02 * k;
        return {
          bay,
          x: 0,
          y: (top + y) / 2,
          w: width,
          h: top - y,
          head: board,
          rows,
          // A phone pages a lane from the right end of its head.
          more:
            count > room
              ? { x: width / 2 - 0.4, y: board.y, w: 0.8, h: board.h }
              : null,
        };
      }),
    };
  });
}

/** How much the World view's drawing holds: the shared model's fit. */
export function islesWarehouseFit(
  building: Building,
  phone: boolean,
): WarehouseFit {
  // A desktop draws the prototype's loading floor (islesWarehouseFloor.tsx).
  if (!phone) return islesWarehouseFloorFit();
  const g = geometry(building, phone);
  return {
    // Two storeys a page on a desktop: a crate's two lines stay readable.
    atOnce: g.atOnce,
    dayRows: g.upper.rows,
    heads: !phone,
    storeys: (counts) =>
      storeys(g, counts).map(
        (storey): WarehouseStoreyFit => ({
          room: storey.room,
          lanes: storey.lanes.map((lane) => ({
            bay: lane.bay,
            more: lane.more !== null,
            head: lane.head !== null,
          })),
        }),
      ),
  };
}

/** The second level's measures, in the building's metres (y from its floor). */
function upperAt(g: Geometry) {
  const { upper, w } = g;
  const width = w - 2 * M;
  const top = g.h + g.rise - 0.04;
  const title = { x: 0, y: top - upper.title / 2, w: width, h: upper.title };
  const daysTop = top - upper.title - 0.03;
  const dayW = (width - (6 * GAP) / 2) / 7;
  const day = (index: number) => ({
    x: -width / 2 + index * (dayW + GAP / 2) + dayW / 2,
    y: daysTop - upper.day / 2,
    w: dayW,
    h: upper.day,
  });
  const rowsTop = daysTop - upper.day - 0.04;
  const listW = g.phone ? width : width * 0.7;
  const row = (index: number) => ({
    x: -width / 2 + listW / 2,
    y: rowsTop - index * upper.row - upper.row / 2,
    w: listW,
    h: upper.row,
  });
  const moreY = rowsTop - upper.rows * upper.row - 0.02 - upper.more / 2;
  const more = { x: -width / 2 + 0.4, y: moreY, w: 0.8, h: upper.more };
  const down = {
    x: -width / 2 + 0.5,
    y: g.h + 0.04 + upper.down / 2,
    w: 1,
    h: upper.down,
  };
  const list = {
    x: row(0).x,
    y: rowsTop - (upper.rows * upper.row) / 2,
    w: listW,
    h: upper.rows * upper.row,
  };
  return { title, day, row, more, down, list, width };
}

/** Each spot's rectangle on the building's front, in its own metres. */
function spots(g: Geometry, at: StoreyAt[]) {
  const up = upperAt(g);
  const footY = (row: number) => 0.04 + row * 0.15 + 0.06;
  return (spot: WarehouseSpot): Local => {
    switch (spot.at) {
      case "dock":
        return spot.level === 2
          ? { x: g.w / 2 - 0.12, y: up.list.y, w: 0.16, h: up.list.h }
          : {
              x: g.w / 2 - 0.05,
              y: (g.area.y0 + g.area.y1) / 2,
              w: 0.08,
              h: 0.4,
            };
      case "filter":
        return { x: -g.w / 4, y: footY(1), w: g.w / 2 - 0.12, h: 0.12 };
      case "floors":
        return g.phone
          ? { x: 0, y: footY(0), w: g.w - 0.4, h: 0.12 }
          : { x: 0, y: g.foot / 2, w: 0.8, h: 0.1 };
      case "up":
        return g.phone
          ? { x: g.w / 4, y: footY(1), w: g.w / 2 - 0.12, h: 0.12 }
          : { x: g.w / 2 - M - 0.45, y: g.foot / 2, w: 0.9, h: 0.1 };
      case "dayMore":
        return up.more;
      case "down":
        return up.down;
      case "board":
        return {
          x: 0,
          y: g.h + 0.04 + BOARD / 2,
          w: g.w + 0.4,
          h: BOARD,
        };
      case "floorNote":
        return {
          x: 0,
          y: (g.area.y0 + g.area.y1) / 2,
          w: g.w - 0.6,
          h: 0.14,
        };
      case "upperTitle":
        return up.title;
      case "row":
        return at[spot.storey]!.lanes[spot.lane]!.rows[spot.row]!;
      case "more":
        return at[spot.storey]!.lanes[spot.lane]!.more!;
      case "sign":
        return at[spot.storey]!.sign;
      case "laneHead":
        return at[spot.storey]!.lanes[spot.lane]!.head!;
      case "head":
        return {
          x: g.bayX(spot.bay),
          y: g.h - 0.06 - g.m.head / 2,
          w: g.laneW,
          h: g.m.head,
        };
      case "day":
        return up.day(spot.index);
      case "dayRow":
        return up.row(spot.index);
    }
  };
}

/**
 * The place as the World view's controller takes it: its building at `at`
 * (its floor's centre), `building` big, drawn open.
 */
export function islesWarehousePlace(
  shared: WarehouseInPlace,
  at: { x: number; y: number; z: number },
  building: Building,
  phone: boolean,
  dz = 0,
): IslesInPlacePlace {
  if (!phone) return islesWarehouseFloorPlace(shared, at, building, dz);
  const g = geometry(building, phone);
  const { w, h, d } = { ...building };
  const storeyAt = storeys(g, shared.counts);
  const spot = spots(g, storeyAt);
  const front = d / 2 - 0.02;
  const rect = (local: Local): IslesRect => ({
    x: at.x + local.x,
    y: at.y + local.y,
    z: at.z + front,
    w: local.w,
    h: local.h,
  });

  const inside: IslesPiece[] = [
    { x: 0, y: 0, z: 0, w: w - 0.14, h: 0.02, d: d - 0.14, color: 0x6f6a60 },
  ];
  // The bays' heads, in their colours.
  if (!phone)
    PULL_REQUEST_BAYS.forEach((bay, b) => {
      const head = spot({ at: "head", bay: b });
      inside.push(...headBoard(head, bay, front));
    });
  shared.art.storeys.forEach((storey, index) => {
    const s = storeyAt[index]!;
    const bottom = s.box.y - s.box.h / 2;
    // Its slab, its plank in the repository's colour, a shelf per place.
    inside.push(
      {
        x: 0,
        y: bottom,
        z: 0,
        w: w - 0.14,
        h: SLAB,
        d: d - 0.14,
        color: 0x8b6b4a,
      },
      {
        x: 0,
        y: s.sign.y - s.sign.h / 2,
        z: front - 0.06,
        w: s.sign.w,
        h: s.sign.h,
        d: 0.03,
        color: WOOD,
      },
      {
        x: 0,
        y: bottom + SLAB,
        z: front - 0.04,
        w: w - 0.14,
        h: 0.02,
        d: 0.02,
        color: hex(storey.stripe),
      },
    );
    for (const lane of s.lanes) {
      if (lane.head) inside.push(...headBoard(lane.head, lane.bay, front));
      for (const row of lane.rows)
        inside.push({
          x: row.x,
          y: row.y - row.h / 2 - g.m.shelf,
          z: -0.1,
          w: row.w,
          h: g.m.shelf,
          d: d * 0.6,
          color: 0x8b6b4a,
        });
    }
    for (const crate of storey.crates) {
      const row = s.lanes[crate.lane]!.rows[crate.row]!;
      const state =
        crate.look === "unknown"
          ? UNKNOWN
          : (WAREHOUSE_BAY_COLORS[
              crate.look as keyof typeof WAREHOUSE_BAY_COLORS
            ] ?? UNKNOWN);
      // A crate in its state's colour, as the prototype's are, its paper
      // label on its face under the crate's own words.
      inside.push(
        {
          x: row.x,
          y: row.y - row.h / 2,
          z: front - 0.16,
          w: row.w * 0.94,
          h: row.h * 0.9,
          d: 0.28,
          color: hex(state),
        },
        {
          x: row.x,
          y: row.y - row.h / 2 + row.h * 0.12,
          z: front - 0.012,
          w: row.w * 0.8,
          h: row.h * 0.66,
          d: 0.02,
          color: LABEL,
        },
      );
    }
  });

  // The second level, in its own metres above the building.
  const up = upperAt(g);
  const upper: IslesPiece[] = [
    {
      x: 0,
      y: 0,
      z: 0,
      w: w - 0.14,
      h: 0.03,
      d: d - 0.14,
      color: 0x8b6b4a,
    },
    {
      x: up.list.x,
      y: up.list.y - up.list.h / 2 - h,
      z: front - 0.08,
      w: up.list.w,
      h: up.list.h,
      d: 0.02,
      color: PAPER,
    },
  ];
  shared.art.dayCounts.forEach((count, index) => {
    const day = up.day(index);
    upper.push({
      x: day.x,
      y: day.y - day.h / 2 - h,
      z: front - 0.08,
      w: day.w,
      h: day.h,
      d: 0.03,
      color: DARK,
    });
    // A stack of crates on the shelf behind its board, one per merge.
    for (let n = 0; n < Math.min(count, 6); n++)
      upper.push({
        x: day.x,
        y: day.y + day.h / 2 - h + n * 0.07,
        z: front - 0.25,
        w: Math.min(0.18, day.w * 0.6),
        h: 0.06,
        d: 0.2,
        color: CARDBOARD,
      });
  });

  const pin = <T extends { spot: WarehouseSpot }>(entries: readonly T[]) =>
    entries.map(({ spot: where, ...entry }) => ({
      ...entry,
      rect: rect(spot(where)),
    }));
  const first = pin(shared.controls(1)) as IslesInPlaceControl[];
  const second = pin(shared.controls(2)) as IslesInPlaceControl[];
  const firstLabels = pin(shared.labels(1)) as IslesInPlaceLabel[];
  const secondLabels = pin(shared.labels(2)) as IslesInPlaceLabel[];
  const drawing: IslesInPlaceDrawing = {
    key: "warehouse",
    at,
    size: building,
    rise: g.rise,
    walls: BRICK,
    civic: true,
    facts: JSON.stringify([inside, upper]),
    inside,
    upper,
  };
  // A desktop keeps room over the roof for the board and right of the
  // building for the docked card.
  const room = phone ? 0 : CARD_ROOM;
  return {
    key: "warehouse",
    name: shared.name,
    hasUpper: true,
    steps: shared.steps,
    controls: (level) => (level === 2 ? second : first),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    drawing,
    frame: (level) =>
      level === 2
        ? rect({
            x: room / 2,
            y: h + g.rise / 2,
            w: w + room,
            h: g.rise,
          })
        : rect({
            x: room / 2,
            y: (h + (phone ? 0 : BOARD + 0.06)) / 2,
            w: w + room,
            h: h + (phone ? 0 : BOARD + 0.06),
          }),
  };
}
