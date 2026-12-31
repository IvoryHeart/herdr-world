/**
 * Where a spot of World's layout is drawn now. World's layout never changes
 * when a building opens: what is drawn makes room instead, and everything
 * drawn or pressed asks here where its spot has moved to (figures, screens,
 * the bus, trucks, bridges, labels, press targets, the minimap, a camera's
 * aim). Layout spots go in and drawn spots come out, once each, where a
 * mesh is placed, a label projected or a press judged; what a module hands
 * to another stays in the layout, so nothing moves twice.
 *
 * With no rule each spot is drawn where the layout has it.
 */

type GroundSpot = {
  x: number;
  z: number;
  /** A plate over a building's ground: it moves as that does, with no desk near it. */
  plate?: boolean;
};
type GroundBox = {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** The spot it belongs to, when that is not its middle: a chair's. */
  at?: GroundSpot;
};

/**
 * Where the spot moves to. The rule finds what a spot stands on itself: one
 * inside a building's plot moves as the building does, so its desks, its
 * figures and its walls stay together.
 */
type MakeRoom = ((spot: GroundSpot) => GroundSpot) & {
  /** The floor of the building open there, where it is drawn; null: none. */
  floor?(spot: GroundSpot): GroundBox | null;
};

let makeRoom: MakeRoom | null = null;

/** Sets the rule, or null for the layout as it is. */
export function setMakeRoom(rule: MakeRoom | null) {
  makeRoom = rule;
}

/** `spot` where it is drawn: itself, unless something made room. */
export function shownAt<T extends GroundSpot>(spot: T): T {
  if (!makeRoom) return spot;
  const { x, z } = makeRoom(spot);
  return { ...spot, x, z };
}

/**
 * The drawn floor of the building open where `spot` lies, or null: its walls
 * are down, so it covers nothing and is pressed on its floor.
 */
export const shownFloor = (spot: GroundSpot): GroundBox | null =>
  makeRoom?.floor?.(spot) ?? null;

/** `box` where it is drawn: it moves whole, by its spot, else its middle. */
export function shownBox<T extends GroundBox>(box: T): T {
  if (!makeRoom) return box;
  const from = box.at ?? {
    x: (box.x0 + box.x1) / 2,
    z: (box.z0 + box.z1) / 2,
  };
  const at = makeRoom(from);
  const dx = at.x - from.x;
  const dz = at.z - from.z;
  return {
    ...box,
    ...(box.at ? { at } : {}),
    x0: box.x0 + dx,
    x1: box.x1 + dx,
    z0: box.z0 + dz,
    z1: box.z1 + dz,
  };
}
