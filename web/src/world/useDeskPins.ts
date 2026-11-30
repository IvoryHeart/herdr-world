import { useMemo, useRef } from "react";
import type { TabPinControl } from "../components/MobileControls";
import { useBoardCardPins, type BoardCardPins } from "./board/boardCardPins";
import {
  sharedBoardStore,
  type BoardDocumentStore,
} from "./board/boardDocument";
import { terminalColorKey, type TerminalColorTarget } from "./terminalColor";
import { currentCorePins, type CorePins } from "./corePins";
import { pinThroughWorld } from "./worldCommands";
import { useWorldPins } from "./worldPins";
import type { WorldSpaceObject } from "./worldObject";
import {
  deskPinsOf,
  keepDeskPins,
  leafPinnedBy,
  NO_DESK_PINS,
  type DeskPins,
} from "./deskPins";

/**
 * The hooks over World's one pin of each tab (deskPins.ts). The same pin
 * protects the tab in Spaces and pins its card on Board. Every change goes
 * through World (`setDeskPinned`); only the rank on the rug is Town's own
 * layout (`saveDeskPinOrder`).
 */

/** The desk pins Town shows: World's pins, with pending ones over them. */
export function useDeskPins(): DeskPins {
  const pins = useWorldPins();
  const last = useRef<DeskPins>(NO_DESK_PINS);
  return useMemo(() => {
    last.current = keepDeskPins(last.current, deskPinsOf(pins));
    return last.current;
  }, [pins]);
}

/** Whether a leaf of these spaces is pinned, by its tab's one pin. */
export function useLeafPinned(spaces: readonly WorldSpaceObject[]) {
  const deskPins = useDeskPins();
  return useMemo(() => leafPinnedBy(deskPins, spaces), [deskPins, spaces]);
}

/**
 * Pin a tab's desk (it goes first in its room), or unpin it, through World.
 * Resolves with World's refusal or failure, or null.
 */
export function setDeskPinned(target: TerminalColorTarget, pinned: boolean) {
  return pinThroughWorld(
    { kind: "tab", connectionId: target.connectionId, tabId: target.tabId },
    pinned,
  );
}

/**
 * Save the order of a room's pinned desks (their tab card keys, front first)
 * as World's own Town layout; Herdr's apps have no order for pins. A
 * herdr-core tab gets a record for its place; a Herdr desk unpinned meanwhile
 * is not pinned again. Resolves with a conflict message, or null.
 */
export function saveDeskPinOrder(
  keys: readonly string[],
  store: BoardDocumentStore = sharedBoardStore(),
  corePins: CorePins = currentCorePins(),
) {
  return store.patch(
    keys.map((key, rank) =>
      corePins.has(key)
        ? { op: "desk.rank", key, rank, create: true }
        : { op: "desk.rank", key, rank },
    ),
  );
}

/**
 * The phone terminal's pin (MobileControls.tsx): the tab's card while Board
 * shows, whose card bar the terminal covers there; otherwise its Town desk.
 */
export function useWorldTabPin(): TabPinControl {
  const deskPins = useDeskPins();
  const board = useBoardCardPins();
  return useMemo(() => worldTabPin(deskPins, board), [deskPins, board]);
}

export function worldTabPin(
  deskPins: DeskPins,
  board: BoardCardPins,
  pinDesk: typeof setDeskPinned = setDeskPinned,
): TabPinControl {
  const targetOf = (
    ...[owner, tab]: Parameters<TabPinControl["pinnedOf"]>
  ): TerminalColorTarget => ({
    connectionId: owner.connectionId,
    workspaceId: tab.workspace_id,
    tabId: tab.tab_id,
    workspaceIds: new Set(owner.workspaceIds),
  });
  const keyOf = (...args: Parameters<TabPinControl["pinnedOf"]>) =>
    terminalColorKey(targetOf(...args));
  const toggleCard = board.toggle;
  if (toggleCard)
    return {
      label: {
        pin: "Pin card on Board",
        unpin: "Unpin card on Board",
        title: "A pinned card goes first: it sits above its workspace on Board",
      },
      pinnedOf: (owner, tab) => board.pinned.has(keyOf(owner, tab)),
      onPin: (owner, tab) => toggleCard(keyOf(owner, tab)),
    };
  return {
    label: {
      pin: "Pin desk in Town",
      unpin: "Unpin desk in Town",
      title: "A pinned desk goes first in its room, and its agents stay at it",
    },
    pinnedOf: (owner, tab) => Boolean(deskPins[keyOf(owner, tab)]),
    onPin: (owner, tab, pinned) => void pinDesk(targetOf(owner, tab), pinned),
  };
}
