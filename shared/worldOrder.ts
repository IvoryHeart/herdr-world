/**
 * Room and tab order as World publishes and changes it (openspec
 * world-one-object 9.2). A Herdr TUI owns the order of a host's rooms
 * (workspaces) and of a room's tabs (desks); World publishes it from the
 * runtime's `number`, and a view changes it only with an `order` World
 * command whose expected value and new value are whole orders. The service
 * reads the runtime's order again before it moves anything and refuses when
 * it is not the order the view showed.
 */

/**
 * How long an order may be: the IDs it lists and each ID's length.
 *
 * @internal
 */
export const ORDER_LIMITS = { ids: 256, id: 256 };

/** An order as a World command carries it: its IDs, first to last. */
export function encodeOrder(ids: readonly string[]): string {
  return JSON.stringify(ids);
}

/** The IDs of an encoded order, or undefined when it is not one. */
export function decodeOrder(text: string): string[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!Array.isArray(value) || value.length > ORDER_LIMITS.ids) return;
  const ids = value.filter(
    (id): id is string =>
      typeof id === "string" && id.length > 0 && id.length <= ORDER_LIMITS.id,
  );
  return ids.length === value.length && new Set(ids).size === ids.length
    ? ids
    : undefined;
}

type Numbered = { readonly number?: unknown };
const byNumber = <Row extends Numbered>(rows: readonly Row[]) =>
  rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        (typeof a.row.number === "number" ? a.row.number : 0) -
          (typeof b.row.number === "number" ? b.row.number : 0) ||
        a.index - b.index,
    )
    .map(({ row }) => row);

/** A host's rooms in the runtime's order. */
export function roomOrder(
  rooms: readonly (Numbered & { readonly workspace_id?: unknown })[],
): string[] {
  return byNumber(rooms).flatMap((room) =>
    typeof room.workspace_id === "string" ? [room.workspace_id] : [],
  );
}

/** A room's tabs in the runtime's order. */
export function tabOrder(
  tabs: readonly (Numbered & {
    readonly tab_id?: unknown;
    readonly workspace_id?: unknown;
  })[],
  roomId: string,
): string[] {
  return byNumber(tabs.filter((tab) => tab.workspace_id === roomId)).flatMap(
    (tab) => (typeof tab.tab_id === "string" ? [tab.tab_id] : []),
  );
}

/** True when `a` and `b` list the same IDs. */
export const sameMembers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * `order` with `ids` (in that order) in the slots they hold now, every other
 * ID where it is. Undefined when one of `ids` is not in `order`.
 */
export function orderWith(
  order: readonly string[],
  ids: readonly string[],
): string[] | undefined {
  if (ids.some((id) => !order.includes(id))) return undefined;
  const target = [...order];
  order
    .map((id, index) => (ids.includes(id) ? index : -1))
    .filter((index) => index >= 0)
    .forEach((slot, n) => (target[slot] = ids[n]!));
  return target;
}

/**
 * The runtime's moves (`workspace.move`, `tab.move`: insert before the entry
 * at `insert_index`, counted before removal) that turn `current` into
 * `target`. Undefined when they do not list the same IDs.
 */
export function orderMoves(
  current: readonly string[],
  target: readonly string[],
): { id: string; insert_index: number }[] | undefined {
  if (!sameMembers(current, target)) return undefined;
  const now = [...current];
  const moves: { id: string; insert_index: number }[] = [];
  target.forEach((id, index) => {
    if (now[index] === id) return;
    // Every ID before `index` is already in place, so this one is after it:
    // inserting before the one at `index` puts it there.
    now.splice(now.indexOf(id), 1);
    now.splice(index, 0, id);
    moves.push({ id, insert_index: index });
  });
  return moves;
}

/**
 * The neighbour `id` changes places with when it moves one place earlier
 * (-1) or later (1): null at either end, undefined when it is not listed.
 */
export function orderNeighbor(
  order: readonly string[],
  id: string,
  step: -1 | 1,
): string | null | undefined {
  const at = order.indexOf(id);
  if (at < 0) return undefined;
  return order[at + step] ?? null;
}

/** `order` with `id` one place earlier or later; null at either end. */
export function orderStep(
  order: readonly string[],
  id: string,
  step: -1 | 1,
): string[] | null | undefined {
  const neighbor = orderNeighbor(order, id, step);
  if (neighbor === null || neighbor === undefined) return neighbor;
  return order.map((each) =>
    each === id ? neighbor : each === neighbor ? id : each,
  );
}

/** `order` with `id` in `ontoId`'s slot, or last when `ontoId` is null. */
export function orderOnto(
  order: readonly string[],
  id: string,
  ontoId: string | null,
): string[] | undefined {
  const slot = ontoId === null ? order.length - 1 : order.indexOf(ontoId);
  if (slot < 0 || !order.includes(id)) return undefined;
  const next = order.filter((each) => each !== id);
  next.splice(slot, 0, id);
  return next;
}

/**
 * `order` with `id` inserted before the entry at `insertIndex` (counted
 * before removal; the order's length appends), as Herdr's own move does.
 */
export function orderInsert(
  order: readonly string[],
  id: string,
  insertIndex: number,
): string[] | undefined {
  if (!order.includes(id) || insertIndex < 0 || insertIndex > order.length)
    return undefined;
  const before = order[insertIndex];
  if (before === id) return [...order];
  const next = order.filter((each) => each !== id);
  next.splice(before === undefined ? next.length : next.indexOf(before), 0, id);
  return next;
}

/**
 * Town spots follow a room order: the rooms with a spot, read in the new
 * order, take the spots those rooms held in the old order. Null when no
 * spot changes.
 */
export function followedSpots<Spot>(
  spots: Readonly<Record<string, Spot>>,
  key: (id: string) => string,
  current: readonly string[],
  target: readonly string[],
): Record<string, Spot> | null {
  const placed = (order: readonly string[]) =>
    order.filter((id) => spots[key(id)] !== undefined);
  const before = placed(current);
  const after = placed(target);
  if (before.every((id, index) => after[index] === id)) return null;
  return Object.fromEntries(
    after.map((id, index) => [key(id), spots[key(before[index]!)]!]),
  );
}
