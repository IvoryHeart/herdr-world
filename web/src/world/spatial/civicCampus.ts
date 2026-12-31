import { type Campus, type CampusZone, centred, wrapped } from "./campus";
import type { RoomRect } from "./makeRoom";

/**
 * The civic buildings on one floor (world-view design D7): the ground plan
 * of the Post office, the Apartments, the Observatory, the Library and the
 * Warehouse, by the same rules as the University's (spatial/campus.ts): in
 * metres from the campus's middle, the gate in front, a zone per real thing,
 * zones wrapping to the screen. Pure; no three.js.
 */

/** A counter's room at the Post office, and the garden between two. */
const COUNTER = { w: 5.8, d: 5 };
const COUNTER_GAP = { x: 1.2, z: 1.3 };
/** Who waits at a counter: their places from its room's middle. */
const QUEUE = { across: 3, x: 1.86, z: 1.72 };

/**
 * @internal The counters, left to right: the one with your letters in the
 * middle, before the gate, where a desktop's map covers none of them.
 */
export const POST_COUNTERS = ["mail", "agents", "chats"] as const;
/** On a phone, one behind the other: yours nearest the gate. */
const PHONE_COUNTERS = ["chats", "mail", "agents"] as const;

type PostPlan = Campus & {
  /** Where the agents waiting stand, first at the counter. */
  queue: readonly { x: number; z: number }[];
};

/**
 * The Post office: its counters side by side; on a phone one behind the
 * other, the one your letters wait at nearest the gate.
 */
export function postCampus(waiting: number, phone: boolean): PostPlan {
  const keys = phone ? PHONE_COUNTERS : POST_COUNTERS;
  const court = wrapped(keys, phone ? 1 : keys.length, COUNTER, COUNTER_GAP);
  const campus = centred(court.zones, court.w, court.d);
  const agents = campus.zones.find((zone) => zone.key === "agents")!;
  const held = Math.min(waiting, QUEUE.across * 2);
  return {
    ...campus,
    queue: Array.from({ length: held }, (_, n) => {
      const row = Math.floor(n / QUEUE.across);
      // A desktop's map stands at the left: a part row keeps to the right.
      const free = phone || !row ? 0 : QUEUE.across * 2 - held;
      const place = (n % QUEUE.across) + free;
      return {
        x: agents.x + (place - (QUEUE.across - 1) / 2) * QUEUE.x,
        z: agents.z + 0.15 + row * QUEUE.z,
      };
    }),
  };
}

/** The zone `key` of a campus that has it. */
export const zoneOf = (
  { zones }: { zones: readonly CampusZone[] },
  key: string,
) => zones.find((zone) => zone.key === key)!;

/** The Observatory's sky chart: its radius, in the chart's own units. */
export const OBSERVATORY_SKY = 11;
/** A gauge's pad at the gate: its dial, and its agents at work before it. */
const PAD = { desk: { w: 3.3, d: 2.9 }, phone: { w: 2.72, d: 2.9 } };

type ObservatoryPlan = Campus & {
  /** The chart's unit in metres: a phone's plaza is as wide as its screen. */
  unit: number;
  /** Where its horizon lies: its days run from there, away from the gate. */
  horizon: number;
  /** How far the disc's middle is over the horizon, in its units. */
  low: number;
  /** On a phone, how far its switches' terrace runs toward the gate, in its
   * units; its rows a finger apart. */
  terrace: number;
};

/** The Observatory: the sky chart as a round plaza, a gauge per key before it. */
export function observatoryCampus(
  gauges: readonly string[],
  phone: boolean,
): ObservatoryPlan {
  const unit = phone ? 0.26 : 0.5;
  const pad = phone ? PAD.phone : PAD.desk;
  const low = phone ? 0 : 5;
  const terrace = phone ? 27 : 0;
  const radius = (OBSERVATORY_SKY + 0.4) * unit;
  const sky = { w: radius * 2, d: radius + (terrace * unit || radius) };
  const row = wrapped(gauges, phone ? 2 : 3, pad, { x: 0.25, z: 1.3 });
  const front = sky.d + 1.5;
  const d = front + (row.d || pad.d);
  return {
    ...centred(
      [
        { key: "sky", x: 0, z: sky.d / 2, ...sky },
        ...row.zones.map((zone) => ({ ...zone, z: zone.z + front })),
      ],
      Math.max(sky.w, row.w),
      d,
    ),
    unit,
    horizon: radius + low * unit - d / 2,
    low,
    terrace,
  };
}

/** A crate's row on a bay's floor, and a bay: its width, and room at its back. */
const CRATE = {
  desk: { bay: 2.3, gap: 0.2, row: 0.79, back: 0.75 },
  phone: { bay: 5.7, gap: 1.15, row: 1.05, back: 0.8 },
} as const;
/** Merged days a week's trucks stand for. */
const TRUCKS = 7;

type WarehousePlan = Campus & {
  /** The bays' ground, and the lane before them with its buttons (a phone's sign too). */
  floor: RoomRect;
  lane: RoomRect;
  /** Where a bay's `n`th crate stands, the newest at its back. */
  crate(bay: number, n: number): { x: number; z: number };
  /** A merged day's truck, and the yard before it with that day's list. */
  truck(day: number): { x: number; z: number };
  yard: RoomRect;
  /** The yard's `n`th line, from its back. */
  line(n: number): number;
};

/**
 * The Warehouse: a bay per state with `rows` lines of crates each, side by
 * side (one behind the other on a phone, as deep as each needs, the first
 * nearest the gate, where the camera arrives), then the
 * lane with its buttons, a truck per merged day and the yard at the gate.
 */
export function warehouseCampus(
  rows: readonly number[],
  phone: boolean,
): WarehousePlan {
  const size = phone ? CRATE.phone : CRATE.desk;
  // Side by side they are one depth, in steps, so a page turned rarely
  // changes the ground.
  const most = Math.max(6, Math.ceil(Math.max(0, ...rows) / 3) * 3);
  const deep = (n: number) => size.back + n * size.row;
  const zones: CampusZone[] = [];
  let back = 0;
  const order = rows.map((_n, i) => i);
  for (const i of phone ? order.reverse() : order) {
    const d = deep(phone ? rows[i]! : most);
    zones[i] = {
      key: `bay:${i}`,
      x: phone ? 0 : (i - (rows.length - 1) / 2) * (size.bay + size.gap),
      z: back + d / 2,
      w: size.bay,
      d,
    };
    if (phone) back += d + size.gap;
  }
  const w = phone ? size.bay : rows.length * (size.bay + size.gap) - size.gap;
  const wide = Math.max(size.bay, w);
  const floor = Math.max(deep(1), ...zones.map((zone) => zone.z + zone.d / 2));
  const lane = phone ? 3.5 : 1.5;
  const trucks = phone ? 2.2 : 2.5;
  const yard = phone ? 7.7 : 3.4;
  const d = floor + lane + trucks + yard;
  const from = (z: number) => z - d / 2;
  const at = (z: number, depth: number): RoomRect => ({
    x: 0,
    z: from(z + depth / 2),
    w: wide,
    d: depth,
  });
  const campus = centred(
    [
      ...zones,
      { key: "yard", ...at(0, yard), z: floor + lane + trucks + yard / 2 },
    ],
    wide,
    d,
  );
  return {
    ...campus,
    floor: at(0, floor),
    lane: at(floor, lane),
    crate: (bay, n) => {
      const zone = campus.zones[bay]!;
      return {
        x: zone.x,
        z: zone.z - zone.d / 2 + size.back + (n + 0.35) * size.row,
      };
    },
    truck: (day) => ({
      x: ((day - (TRUCKS - 1) / 2) * wide) / TRUCKS,
      z: from(floor + lane + trucks / 2 + 0.1),
    }),
    yard: at(floor + lane + trucks, yard),
    line: (n) => from(floor + lane + trucks + 0.55 + n * size.row),
  };
}

/** The Library's wings, a shelf in one, and a reader's place in its garden. */
const WING = {
  desk: {
    w: 4.57,
    across: 3,
    shelves: 2,
    shelf: 0.86,
    gap: { x: 1.1, z: 1.5 },
  },
  phone: {
    w: 2.72,
    across: 2,
    shelves: 1,
    shelf: 0.74,
    gap: { x: 0.26, z: 1.4 },
  },
} as const;
/** Shelves a wing holds: a source each. */
export const LIBRARY_SHELVES = 6;
const READER = {
  desk: { across: 6, x: 1.68, z: 2.1 },
  phone: { across: 3, x: 1.85, z: 1.85 },
} as const;
/** The pond at the garden's back, and what agents made beside the garden. */
const POND = 1.7;
const MADE = 4.4;

type LibraryPlan = Campus & {
  /** All the wings, as one ground. */
  court: RoomRect;
  /** Each reader's place in the garden, a row at a time. */
  seats: readonly { x: number; z: number; row: number }[];
  /** A wing's shelf `n`, from its middle, and how wide it is. */
  shelf(n: number): { x: number; z: number; w: number };
};

/**
 * The Library: a wing per key behind, and at the gate the garden with its
 * `readers`, what agents made beside it (behind it on a phone).
 */
export function libraryCampus(
  wings: readonly string[],
  readers: number,
  phone: boolean,
): LibraryPlan {
  const wing = phone ? WING.phone : WING.desk;
  const place = phone ? READER.phone : READER.desk;
  const lines = Math.ceil(LIBRARY_SHELVES / wing.shelves);
  const size = { w: wing.w, d: 0.75 + lines * wing.shelf };
  // The wings read left to right; a phone's first row is its nearest.
  const rows = Math.ceil(wings.length / wing.across);
  const court = wrapped(wings, wing.across, size, wing.gap);
  if (phone) for (const zone of court.zones) zone.z = court.d - zone.z;
  const across = place.across * place.x + 0.3;
  const seatRows = Math.max(1, Math.ceil(readers / place.across));
  const garden = { w: across, d: POND + seatRows * place.z + 0.3 };
  const wide = phone ? across : across + wing.gap.x + MADE;
  const w = Math.max(court.w, wide);
  const front = rows ? court.d + wing.gap.z : 0;
  const made = phone ? { w: across, d: 2.2 } : { w: MADE, d: garden.d };
  const gardenZ = front + (phone ? made.d + wing.gap.z : 0) + garden.d / 2;
  const d = gardenZ + garden.d / 2;
  const x = phone ? 0 : (across - wide) / 2;
  const campus = centred(
    [
      ...court.zones,
      { key: "garden", x, z: gardenZ, ...garden },
      {
        key: "made",
        x: phone ? 0 : (wide - MADE) / 2,
        z: front + made.d / 2,
        ...made,
      },
    ],
    w,
    d,
  );
  return {
    ...campus,
    court: { x: 0, z: (court.d - d) / 2, w: court.w, d: court.d },
    seats: Array.from({ length: readers }, (_, n) => {
      const row = Math.floor(n / place.across);
      const held = Math.min(place.across, readers - row * place.across);
      return {
        x: x + ((n % place.across) - (held - 1) / 2) * place.x,
        z: gardenZ - garden.d / 2 + POND + (row + 0.35) * place.z - d / 2,
        row,
      };
    }),
    shelf: (n) => ({
      x:
        ((n % wing.shelves) - (wing.shelves - 1) / 2) * (wing.w / wing.shelves),
      z: 0.72 + Math.floor(n / wing.shelves) * wing.shelf - size.d / 2,
      w: wing.w / wing.shelves - 0.3,
    }),
  };
}

/** Flats side by side in a row: as many as the service picks for a day. */
export const APARTMENT_FLATS = 3;
/** A harness's own rows: its two newest days. */
export const APARTMENT_ROWS = 2;
/** @internal Older days a page of the directory shows. */
export const APARTMENT_OLDER = 6;
const FLATS = {
  desk: { w: 1.36, row: 2.22, lobby: 7.4, older: 3 },
  phone: { w: 1.8, row: 2, lobby: 5.7, older: 1 },
} as const;
/** Before a room's first row: its back wall and the name over it. */
const HEAD = 0.75;

type ApartmentsPlan = Campus & {
  /** The older days' rooms, as one ground. */
  hall: RoomRect;
  /** The harnesses' lanes and the lobby at the gate, as one ground. */
  front: RoomRect;
  /** Flat `n` of `row` (0 its newest, nearest the gate) in lane `i`. */
  flat(i: number, row: number, n: number): { x: number; z: number };
  /** Flat `n` of older day `day` (0 the newest). */
  older(day: number, n: number): { x: number; z: number };
  /** One flat's floor. */
  size: { w: number; d: number };
};

/**
 * Apartments: the lobby at the gate, a lane per harness behind it with its
 * two newest days, and at the back a room for each older day of the harness
 * whose directory is open, the newest nearest the gate.
 */
export function apartmentsCampus(
  lanes: number,
  phone: boolean,
): ApartmentsPlan {
  const size = phone ? FLATS.phone : FLATS.desk;
  const w = size.w * APARTMENT_FLATS + 0.28;
  const gap = { x: 0.7, z: 1.3 };
  const keys = (name: string, count: number) =>
    Array.from({ length: count }, (_, n) => `${name}:${n}`);
  const older = wrapped(
    keys("older", APARTMENT_OLDER),
    size.older,
    { w, d: HEAD + size.row },
    gap,
  );
  // The first day's row is the one nearest the gate.
  for (const zone of older.zones) zone.z = older.d - zone.z;
  const court = wrapped(
    keys("lane", Math.max(1, lanes)),
    Math.max(1, lanes),
    { w, d: HEAD + size.row * APARTMENT_ROWS },
    gap,
  );
  // Between them a walk with the older days' buttons.
  const laneZ = older.d + 2.7;
  const lobby = { w: size.lobby, d: 2.1 };
  const lobbyZ = laneZ + court.d + gap.z;
  const d = lobbyZ + lobby.d;
  const wide = Math.max(older.w, court.w, lobby.w);
  const campus = centred(
    [
      ...older.zones,
      ...court.zones.map((zone) => ({ ...zone, z: laneZ + zone.z })),
      { key: "lobby", x: 0, z: lobbyZ + lobby.d / 2, ...lobby },
    ],
    wide,
    d,
  );
  const inRow = (n: number) => (n - (APARTMENT_FLATS - 1) / 2) * size.w;
  return {
    ...campus,
    hall: { x: 0, z: (older.d - d) / 2, w: older.w, d: older.d },
    front: {
      x: 0,
      z: laneZ / 2,
      w: Math.max(court.w, lobby.w),
      d: d - laneZ,
    },
    flat: (i, row, n) => {
      const lane = zoneOf(campus, `lane:${i}`);
      return {
        x: lane.x + inRow(n),
        z: lane.z + lane.d / 2 - (row + 0.5) * size.row,
      };
    },
    older: (day, n) => {
      const room = zoneOf(campus, `older:${day}`);
      return { x: room.x + inRow(n), z: room.z + room.d / 2 - size.row / 2 };
    },
    size: { w: size.w, d: size.row },
  };
}
