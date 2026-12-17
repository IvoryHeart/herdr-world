/**
 * The order of a room's pinned desks, in every view that seats them (Town's
 * rug, the World view's houses): pinned desks take a room's first seats and
 * move as
 * pinned browser tabs do: among the pinned seats only. Their order is World's
 * own view layout (useDeskPins.ts `saveDeskPinOrder`), since Herdr's apps
 * have no order for pins; without one they follow tab order.
 */

import type {
  HerdrOfficeProjection,
  OfficeRoom,
} from "../herdrOfficeProjection";
import type { DeskPins } from "../deskPins";
import { deskPinKey, placeWorkspaceIdsOf, townDeskPinKey } from "./placeKeys";

/**
 * What a carried or moved pinned desk says anywhere but another pinned seat
 * of its room: it goes back to its seat. It is never unpinned by a move, as
 * its pin is shared with Herdr's apps.
 */
export const TOWN_PINNED_HINT = "Unpin to move it out of the front row";

/** A pinned desk: its desk key and the key its pin is saved under. */
export type TownPinnedSeat = { deskKey: string; pinKey: string };

/** A room's pinned desks, front first, as Town and the World view seat them. */
export function townRoomPinnedSeats(
  office: HerdrOfficeProjection,
  room: OfficeRoom,
  deskPins: DeskPins,
): TownPinnedSeat[] {
  const pinKeys = new Map<string, string>();
  const ranks = new Map<string, number | null>();
  for (const desk of room.desks) {
    const pinKey = townDeskPinKey(office, desk);
    const pin = pinKey ? deskPins[pinKey] : undefined;
    if (!pinKey || !pin) continue;
    pinKeys.set(desk.key, pinKey);
    ranks.set(desk.key, pin.rank ?? null);
  }
  return townPinnedOrder(
    room.desks.map((desk) => desk.key),
    ranks,
  ).map((deskKey) => ({ deskKey, pinKey: pinKeys.get(deskKey)! }));
}

/**
 * The pinned seats with `deskKey` in `ontoKey`'s place, as a drop onto that
 * desk puts it; null when either is not among them or nothing changes.
 */
export function townPinnedReorder<T extends { deskKey: string }>(
  seats: readonly T[],
  deskKey: string,
  ontoKey: string,
): T[] | null {
  const from = seats.findIndex((seat) => seat.deskKey === deskKey);
  const to = seats.findIndex((seat) => seat.deskKey === ontoKey);
  if (from < 0 || to < 0 || from === to) return null;
  const next = seats.filter((seat) => seat.deskKey !== deskKey);
  next.splice(to, 0, seats[from]!);
  return next;
}

/**
 * Pinned desks by desk key, with each one's saved place among its room's
 * pinned seats (null: none saved).
 */
export type TownPinned = ReadonlyMap<string, number | null>;

/**
 * A room's pinned desks in seat order: by saved place, then the ones without
 * one in tab order, so a desk pinned later joins the end of the saved order.
 */
export function townPinnedOrder(
  deskKeys: readonly string[],
  pinned: TownPinned,
): string[] {
  const rank = (key: string) => pinned.get(key) ?? Number.MAX_SAFE_INTEGER;
  return deskKeys
    .filter((key) => pinned.has(key))
    .sort((a, b) => rank(a) - rank(b));
}

/** A pinned desk: its pin key and its rank among its room's pins. */
export type TownDeskPin = { key: string; rank: number | null };

/**
 * Each pinned desk, by desk key, as every spatial view reads them: Town
 * seats them first (kept apart from its layout input; layoutTown takes the
 * keys), and both views keep a pinned desk's idle agent seated.
 */
export function townDeskPins(
  projection: HerdrOfficeProjection,
  pins: DeskPins,
): ReadonlyMap<string, TownDeskPin> {
  const deskPins = new Map<string, TownDeskPin>();
  if (!Object.keys(pins).length) return deskPins;
  const ids = placeWorkspaceIdsOf(projection);
  for (const room of projection.rooms)
    for (const desk of room.desks) {
      const key = deskPinKey(room, desk, ids);
      const pin = pins[key];
      if (pin) deskPins.set(desk.key, { key, rank: pin.rank ?? null });
    }
  return deskPins;
}
