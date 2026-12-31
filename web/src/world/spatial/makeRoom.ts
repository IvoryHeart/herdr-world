/**
 * Making room (world-view design D7): a building opened in place unfolds on
 * its own floor, and the town slides apart to hold it. World's layout never
 * changes; this moves what is drawn and pressed, per browser, so closing
 * gives back exactly the layout that was there.
 *
 * The map is cut along the building's own row and column, as widening a
 * column of a spreadsheet: what stands left of it moves left by half of what
 * it gains in width, what stands right of it moves right, and behind and in
 * front the same way with its depth. Inside its footprint's row and column
 * the ground stretches evenly between the two. Two points never come closer
 * along either axis, and nothing changes sides. A building moves as the
 * street its door opens on (`front`), so its neighbours in the row keep to
 * their street and their paths their length. Several openings add up, so one
 * closes while the next opens.
 *
 * Pure; no three.js. The islands' shaders move their merged meshes by the
 * same rule (isles/islesRoom.ts).
 */

/** A rectangle on the ground: its centre and size, in world metres. */
export type RoomRect = { x: number; z: number; w: number; d: number };

export type RoomOpening = {
  /** The plot opening: a room's key or a civic place's id. */
  key: string;
  /** The island it stands on: its key and centre in the layout. */
  island: { key: string; x: number; z: number };
  /**
   * Its closed footprint, in world metres of the layout, and the `front` it
   * moves by for other openings: the z of its street, or its middle.
   */
  base: RoomRect & { front?: number };
  /** The ground it covers when fully open. */
  grown: { w: number; d: number };
  /** How far it is open, 0–1. */
  open: number;
};

/** At most this many openings at once: one closing while the next opens. */
export const ROOM_OPENINGS = 3;

const ramp = (u: number, half: number) =>
  half > 0 ? Math.max(-1, Math.min(1, u / half)) : Math.sign(u);

/** How far each side of `opening` moves out now, in metres. */
export function roomGrowth({ base, grown, open }: RoomOpening) {
  return {
    w: (Math.max(0, grown.w - base.w) / 2) * open,
    d: (Math.max(0, grown.d - base.d) / 2) * open,
  };
}

/** @internal How far the point (x, z) moves, in metres; every opening adds its own. */
export function roomShift(
  x: number,
  z: number,
  openings: readonly RoomOpening[],
): { x: number; z: number } {
  let dx = 0;
  let dz = 0;
  for (const opening of openings) {
    const { base } = opening;
    const by = roomGrowth(opening);
    dx += by.w * ramp(x - base.x, base.w / 2);
    dz += by.d * ramp(z - base.z, base.d / 2);
  }
  return { x: dx, z: dz };
}

/**
 * How far something on `island` moves, by its anchor (the point it is moved
 * as, in world metres): a building's or a tree's centre, a street's end, a
 * point of the coast. An opening on another island moves the whole island as
 * one, by its centre.
 */
export function roomShiftOn(
  island: { key: string; x: number; z: number },
  anchor: { x: number; z: number },
  openings: readonly RoomOpening[],
): { x: number; z: number } {
  let dx = 0;
  let dz = 0;
  for (const opening of openings) {
    const at = opening.island.key === island.key ? anchor : island;
    const by = roomShift(at.x, at.z, [opening]);
    dx += by.x;
    dz += by.z;
  }
  return { x: dx, z: dz };
}

/** One axis of the cut, read back: where a coordinate stood before it moved. */
function unmoved(
  cuts: readonly { at: number; half: number; by: number }[],
): (moved: number) => number {
  const forward = (v: number) =>
    cuts.reduce((sum, { at, half, by }) => sum + by * ramp(v - at, half), v);
  // Straight between the cuts' edges, so its inverse is too.
  const from = cuts
    .flatMap(({ at, half }) => [at - half, at + half])
    .sort((a, b) => a - b);
  const to = from.map(forward);
  return (moved) => {
    const last = from.length - 1;
    if (last < 0) return moved;
    if (moved <= to[0]!) return moved - to[0]! + from[0]!;
    if (moved >= to[last]!) return moved - to[last]! + from[last]!;
    let n = 1;
    while (moved > to[n]!) n++;
    const span = to[n]! - to[n - 1]!;
    const t = span > 0 ? (moved - to[n - 1]!) / span : 0;
    return from[n - 1]! + (from[n]! - from[n - 1]!) * t;
  };
}

/**
 * Where a point drawn on `island` stood before room was made: `roomShiftOn`
 * read backwards, for what asks from the drawn side (the sea's shallows).
 */
export function roomSourceOn(
  island: { key: string; x: number; z: number },
  openings: readonly RoomOpening[],
): { x: (moved: number) => number; z: (moved: number) => number } {
  // The other islands' openings move this one whole.
  const own = openings.filter((one) => one.island.key === island.key);
  const whole = roomShiftOn(
    island,
    island,
    openings.filter((one) => one.island.key !== island.key),
  );
  const x = unmoved(
    own.map((one) => ({
      at: one.base.x,
      half: one.base.w / 2,
      by: roomGrowth(one).w,
    })),
  );
  const z = unmoved(
    own.map((one) => ({
      at: one.base.z,
      half: one.base.d / 2,
      by: roomGrowth(one).d,
    })),
  );
  return { x: (moved) => x(moved - whole.x), z: (moved) => z(moved - whole.z) };
}

/**
 * How far the opening building itself has moved: its middle stands still in
 * its own cut, and the other openings move it with its street.
 */
export const roomShiftOf = (
  { key, island, base }: RoomOpening,
  openings: readonly RoomOpening[],
) =>
  roomShiftOn(
    island,
    { x: base.x, z: base.front ?? base.z },
    openings.filter((one) => one.key !== key || one.island.key !== island.key),
  );

/** The ground `opening` covers now, moved with everything else. */
export function roomGround(
  opening: RoomOpening,
  openings: readonly RoomOpening[],
): RoomRect {
  const { base } = opening;
  const by = roomShiftOf(opening, openings);
  const grown = roomGrowth(opening);
  return {
    x: base.x + by.x,
    z: base.z + by.z,
    w: base.w + grown.w * 2,
    d: base.d + grown.d * 2,
  };
}
