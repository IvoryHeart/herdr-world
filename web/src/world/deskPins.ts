/**
 * Town desk pins: each tab's one pin as World publishes it (`pins` in
 * `world.snapshot`, shared/worldPins.ts), keyed by the tab's card key, with
 * its rank among its room's pinned desks. Pure, so every view and the
 * cross-view test read the same pins (useDeskPins.ts holds the hooks).
 */
import type { WorldPins } from "../../../shared/worldPins";
import type { DeskPin } from "./board/boardDocument";
import { terminalColorKey } from "./terminalColor";
import type { WorldLeafObject, WorldSpaceObject } from "./worldObject";

export type DeskPins = Readonly<Record<string, DeskPin>>;

export const NO_DESK_PINS: DeskPins = Object.freeze({});

/**
 * The previous pins while the same desks are pinned in the same saved order,
 * so identity is stable.
 */
export function keepDeskPins(last: DeskPins, next: DeskPins): DeskPins {
  const keys = Object.keys(next);
  return keys.length === Object.keys(last).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(last, key) &&
        last[key]!.rank === next[key]!.rank,
    )
    ? last
    : next;
}

/** World's pinned tabs as desk pins. */
export function deskPinsOf(pins: WorldPins): DeskPins {
  const entries = Object.entries(pins.tabs);
  if (!entries.length) return NO_DESK_PINS;
  return Object.fromEntries(
    entries.map(([key, pin]) => [
      key,
      pin.rank === null ? { cell: null } : { cell: null, rank: pin.rank },
    ]),
  );
}

/**
 * Whether a leaf is pinned, for lists World shows in no order of its own,
 * which put pinned ones first as Herdr's apps do: by its tab's one pin.
 */
export function leafPinnedBy(
  deskPins: DeskPins,
  spaces: readonly WorldSpaceObject[],
) {
  return (node: WorldLeafObject) =>
    Boolean(
      deskPins[
        terminalColorKey({
          connectionId: node.connectionId,
          workspaceId: node.workspaceId,
          tabId: node.tabId,
          workspaceIds: new Set(
            spaces
              .filter((space) => space.connectionId === node.connectionId)
              .map((space) => space.nativeId),
          ),
        })
      ],
    );
}
