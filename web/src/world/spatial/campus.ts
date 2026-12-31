import type { RoomRect } from "./makeRoom";

/**
 * Buildings open on one floor (world-view design D7): the ground plan of
 * each, in metres from its campus's middle, +z toward its gate. The same
 * facts and screen give the same plan, so opening makes room for exactly
 * what is drawn (spatial/makeRoom.ts). Pure; no three.js.
 *
 * - The gate is in front: what is used most stands there.
 * - One zone per real thing World publishes; the plan invents none.
 * - Zones wrap to the screen: three across, two for up to four, one on a
 *   phone.
 */

/** @internal Garden round a campus, clear of its neighbours, in metres. */
export const CAMPUS_MARGIN = 1.6;

/** A zone of a campus: its key, centre and size, from the campus's middle. */
export type CampusZone = RoomRect & { key: string };

export type Campus = {
  /** The ground it covers, its garden margin included. */
  w: number;
  d: number;
  zones: CampusZone[];
};

/** Rows of `keys` in reading order, the first row at the back. */
export function wrapped(
  keys: readonly string[],
  columns: number,
  size: { w: number; d: number },
  gap: { x: number; z: number },
) {
  const zones: CampusZone[] = [];
  const rows = Math.ceil(keys.length / columns);
  keys.forEach((key, n) => {
    const row = Math.floor(n / columns);
    const across = Math.min(columns, keys.length - row * columns);
    zones.push({
      key,
      x: ((n % columns) - (across - 1) / 2) * (size.w + gap.x),
      z: row * (size.d + gap.z) + size.d / 2,
      ...size,
    });
  });
  const widest = Math.min(columns, keys.length);
  return {
    zones,
    w: widest ? widest * size.w + (widest - 1) * gap.x : 0,
    d: rows ? rows * size.d + (rows - 1) * gap.z : 0,
  };
}

/** Zones measured from their back edge, as a campus round its own middle. */
export const centred = (zones: CampusZone[], w: number, d: number): Campus => ({
  w: w + CAMPUS_MARGIN * 2,
  d: d + CAMPUS_MARGIN * 2,
  zones: zones.map((zone) => ({ ...zone, z: zone.z - d / 2 })),
});

/** A school: its library, laboratory and lecture hall side by side. */
const SCHOOL = { w: 7.6, d: 3 };
/** One agent's place in the hiring hall, its tag over it. */
const PLACE = { w: 1.9, d: 2.35 };
/**
 * Gardens between the schools, and before the hall. A desktop's schools are
 * named at their gates, so the hall's garden also clears its agents' cards.
 */
const GARDEN = {
  desk: { x: 2, z: 1.1, hall: 1.5 },
  phone: { x: 2, z: 1.45, hall: 1.45 },
};

export type UniversityPlan = Campus & {
  /** Each place in the hall, a row at a time, from the campus's middle. */
  places: readonly { x: number; z: number }[];
};

/**
 * The University: the hiring hall at the gate with `places` for its agents
 * (the last one's a new agent's), and a school per key behind it, the first
 * nearest: World may list a host's every harness, and only a few installed.
 */
export function universityCampus(
  schools: readonly string[],
  places: number,
  phone: boolean,
): UniversityPlan {
  const columns = phone
    ? 1
    : schools.length > 4
      ? 3
      : Math.max(1, Math.min(2, schools.length));
  const garden = phone ? GARDEN.phone : GARDEN.desk;
  const court = wrapped(schools, columns, SCHOOL, garden);
  // The first schools stand nearest the hall, where the building opens.
  const near = court.zones.map((zone) => ({
    ...zone,
    z: court.d - zone.z,
  }));
  const widest = Math.max(court.w, SCHOOL.w);
  const row = Math.max(1, Math.floor((widest - 0.4) / PLACE.w));
  const rows = Math.max(1, Math.ceil(places / row));
  const across = Math.min(row, Math.max(1, places));
  const hall = {
    w: Math.max(SCHOOL.w, across * PLACE.w + 0.4),
    d: rows * PLACE.d + 0.5,
  };
  const front = court.d ? court.d + garden.hall : 0;
  const d = front + hall.d;
  return {
    ...centred(
      [...near, { key: "hall", x: 0, z: front + hall.d / 2, ...hall }],
      Math.max(court.w, hall.w),
      d,
    ),
    places: Array.from({ length: places }, (_, n) => {
      const r = Math.floor(n / row);
      const held = Math.min(row, places - r * row);
      return {
        x: ((n % row) - (held - 1) / 2) * PLACE.w,
        z: front + 0.25 + (r + 0.62) * PLACE.d - d / 2,
      };
    }),
  };
}

/** Floor round each desk on an office's floor, in metres: enough to walk past. */
const DESK = { w: 1.75, d: 1.9 };
/** A pane's stretch of its tab's desk, and the gap beside a desk of many. */
const PANE = { w: 0.64, gap: 0.45 };
/** A desk alone is this wide. */
const DESK_ALONE = 0.67;
/**
 * Panes at their monitors' whole width on one desk; a tab of more, in a room
 * too big for a house, shares this width.
 */
const PANES_WHOLE = 3;
/** Floor beside the outermost desks, to the knee-high walls. */
const AISLE = { x: 0.7, z: 0.5 };
/** An agent sits this far before the middle of its desk's floor. */
const SEAT = 0.2;

/** Where a pane stands in Town's rows (spatial/islands.ts islesTowerCells). */
export type OfficeCell = {
  /** Its row, the first at the back. */
  floor: number;
  slot: number;
  /** How many desks its row holds. */
  across: number;
  /** Which of its tab's panes it is. */
  share: number;
  of: number;
};

/** One pane's place in an office, in metres from the office's middle. */
type OfficeSeat = {
  /** Where its agent sits. */
  x: number;
  z: number;
  /** The desk its tab's panes share: its middle and width. */
  desk: { x: number; width: number };
  first: boolean;
  of: number;
};

export type OfficePlan = {
  /** The ground it covers, its garden margin included. */
  w: number;
  d: number;
  /** Inside its walls. */
  floor: { w: number; d: number };
  rows: number;
  /** Floor round each desk, from one to the next. */
  pitch: { x: number; z: number };
  /** A place per pane, in the cells' order. */
  seats: readonly OfficeSeat[];
};

/**
 * An office: Town's own rows of its room on one floor, the first at the
 * back, each centred, every agent facing away from the gate so its screen
 * faces it. A tab is one desk, its panes side by side on it. `most` is how
 * many panes keep a whole monitor each.
 */
export function officePlan(
  cells: readonly OfficeCell[],
  most = PANES_WHOLE,
): OfficePlan {
  let across = 1;
  let rows = 1;
  let panes = 1;
  for (const cell of cells) {
    across = Math.max(across, cell.across);
    rows = Math.max(rows, cell.floor + 1);
    panes = Math.max(panes, Math.min(most, cell.of));
  }
  const pitch = Math.max(DESK.w, panes * PANE.w + PANE.gap);
  const floor = {
    w: across * pitch + AISLE.x * 2,
    d: rows * DESK.d + AISLE.z * 2,
  };
  return {
    w: floor.w + CAMPUS_MARGIN * 2,
    d: floor.d + CAMPUS_MARGIN * 2,
    floor,
    rows,
    pitch: { x: pitch, z: DESK.d },
    seats: cells.map((cell) => {
      const x = (cell.slot - (cell.across - 1) / 2) * pitch;
      const width = cell.of > 1 ? Math.min(most, cell.of) * PANE.w : DESK_ALONE;
      return {
        x: x + (cell.share - (cell.of - 1) / 2) * (width / cell.of),
        z: (cell.floor - (rows - 1) / 2) * DESK.d + SEAT,
        desk: { x, width },
        first: cell.share === 0,
        of: cell.of,
      };
    }),
  };
}
