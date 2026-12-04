import type { TownInPlaceEntry } from "./townInPlace";
import type { TownPlaceKey } from "./townPlaces";

/**
 * Asks World to show Town (WorldFoundationApp): a place another view
 * requests opens there, so Board's Apartments switches to Town first.
 */
export const WORLD_SHOW_TOWN_EVENT = "herdr-world:show-town";

/** Where a place is opened from outside Town, once Town shows it. */
let request: { key: TownPlaceKey; entry: TownInPlaceEntry } | null = null;
const requested = new Set<() => void>();

/**
 * Another view asks Town to open a place in place: World switches to Town,
 * and Town opens the place as soon as the place is there.
 */
export function requestTownPlace(key: TownPlaceKey, entry: TownInPlaceEntry) {
  request = { key, entry };
  for (const take of requested) take();
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(WORLD_SHOW_TOWN_EVENT));
}

/** A shown Town takes requests through `take`; returns the undo. */
export function townPlaceRequests(take: () => void) {
  requested.add(take);
  return () => {
    requested.delete(take);
  };
}

/** The waiting request, taken, when it is for a place `has` holds. */
export function takeTownPlaceRequest(has: (key: TownPlaceKey) => boolean) {
  if (!request || !has(request.key)) return null;
  const taken = request;
  request = null;
  return taken;
}
