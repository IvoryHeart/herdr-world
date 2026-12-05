import type { TownInput } from "./townLayout";

const sameList = <T>(
  a: readonly T[] | undefined,
  b: readonly T[] | undefined,
) =>
  a === b ||
  (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

/**
 * Whether two inputs place the same town. World republishes every room on an
 * agent's status change; layoutTown reads only these fields, so an equal input
 * may keep the town (and everything drawn from it) as it is.
 */
export function sameTownInput(a: TownInput, b: TownInput): boolean {
  if (a === b) return true;
  if (a.hosts.length !== b.hosts.length || a.rooms.length !== b.rooms.length)
    return false;
  for (let i = 0; i < a.hosts.length; i++) {
    const x = a.hosts[i]!;
    const y = b.hosts[i]!;
    if (x.key !== y.key || x.displayOrder !== y.displayOrder) return false;
  }
  for (let i = 0; i < a.rooms.length; i++) {
    const x = a.rooms[i]!;
    const y = b.rooms[i]!;
    if (
      x.key !== y.key ||
      x.hostKey !== y.hostKey ||
      // A room Herdr gives no number has order NaN, still the same room.
      !Object.is(x.order, y.order) ||
      x.deskFold !== y.deskFold ||
      !sameList(x.deskKeys, y.deskKeys) ||
      !sameList(x.deskSeats, y.deskSeats)
    )
      return false;
  }
  return true;
}
