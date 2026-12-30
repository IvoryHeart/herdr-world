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

/** Garden round a campus, clear of its neighbours, in metres. */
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
function wrapped(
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
const centred = (zones: CampusZone[], w: number, d: number): Campus => ({
  w: w + CAMPUS_MARGIN * 2,
  d: d + CAMPUS_MARGIN * 2,
  zones: zones.map((zone) => ({ ...zone, z: zone.z - d / 2 })),
});

/** A school: its library, laboratory and lecture hall side by side. */
const SCHOOL = { w: 7.6, d: 3.2 };
/** The hiring hall at the University's gate; a phone's is a school wide. */
const HALL = { w: 9.6, d: 2.6 };
/** Gardens between the schools, and before the hall. */
const GARDEN = { x: 2, z: 1.8 };

/** The University: the hiring hall at the gate, a school per key behind it. */
export function universityCampus(
  schools: readonly string[],
  phone: boolean,
): Campus {
  const columns = phone
    ? 1
    : schools.length > 4
      ? 3
      : schools.length > 1
        ? 2
        : 1;
  const court = wrapped(schools, columns, SCHOOL, GARDEN);
  const hall = phone ? { ...HALL, w: SCHOOL.w } : HALL;
  const front = court.d ? court.d + GARDEN.z : 0;
  return centred(
    [...court.zones, { key: "hall", x: 0, z: front + hall.d / 2, ...hall }],
    Math.max(court.w, hall.w),
    front + hall.d,
  );
}

/** A desk's place on an office's floor, in metres: enough to walk past. */
const DESK = { w: 1.75, d: 1.9 };
/** Floor beside the outermost desks, to the knee-high walls. */
const AISLE = { x: 0.6, z: 0.5 };

/**
 * An office: a zone per desk in Town's own rows, the first at the back, each
 * row centred. `rows` is how many desks each row holds.
 */
export function officeCampus(rows: readonly number[]) {
  const widest = Math.max(1, ...rows);
  const deep = Math.max(1, rows.length);
  const floor = {
    w: widest * DESK.w + AISLE.x,
    d: deep * DESK.d + AISLE.z,
  };
  return {
    w: floor.w + CAMPUS_MARGIN * 2,
    d: floor.d + CAMPUS_MARGIN * 2,
    /** Inside its walls. */
    floor,
    /** Where a row's desk stands, from the office's middle. */
    desk: (row: number, slot: number) => ({
      x: (slot - ((rows[row] ?? 1) - 1) / 2) * DESK.w,
      z: (row - (deep - 1) / 2) * DESK.d,
    }),
  };
}
