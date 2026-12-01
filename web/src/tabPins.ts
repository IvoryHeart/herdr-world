/**
 * Spaces' tab pins: the one pin World publishes for each tab (openspec
 * world-one-object 6.1, world/worldPins.ts). The tab bar, phone sheet and
 * close guards read it here and change it only through World.
 */
import { pinThroughWorld } from "./world/worldCommands";
import { pinnedTabIds, useWorldTabPins } from "./world/worldPins";
import { worldRuntimeStore } from "./world/runtimeStore";
import type { Pane, Tab } from "./types";

export const PINNED_TAB_CLOSE_REASON = "Unpin this tab before closing it.";
export const PINNED_TAB_LAST_PANE_CLOSE_REASON =
  "This is the last pane of a pinned tab. Unpin the tab before closing it.";

/**
 * Pinned tabs first, each group in Herdr's tab-list order. Tab numbers are
 * stable ids that do not follow `tab.move`, so they never decide position.
 */
export function orderTabsForDisplay<T extends Pick<Tab, "tab_id" | "number">>(
  tabs: readonly T[],
  pinnedTabIds: ReadonlySet<string>,
): T[] {
  return [...tabs].sort(
    (a, b) =>
      Number(pinnedTabIds.has(b.tab_id)) - Number(pinnedTabIds.has(a.tab_id)),
  );
}

export function tabCloseBlockReason(
  tabId: string,
  pinnedTabIds: ReadonlySet<string>,
): string | null {
  return pinnedTabIds.has(tabId) ? PINNED_TAB_CLOSE_REASON : null;
}

/** Closing the only pane of a tab closes the tab, so a pin protects it too. */
export function paneCloseBlockReason(
  paneId: string,
  panes: readonly Pick<Pane, "pane_id" | "tab_id">[],
  pinnedTabIds: ReadonlySet<string>,
): string | null {
  const target = panes.find((pane) => pane.pane_id === paneId);
  if (!target || !pinnedTabIds.has(target.tab_id)) return null;
  const hasSibling = panes.some(
    (pane) => pane.pane_id !== paneId && pane.tab_id === target.tab_id,
  );
  return hasSibling ? null : PINNED_TAB_LAST_PANE_CLOSE_REASON;
}

/** A connection's pinned tabs as World shows them now. */
export function tabPinsFor(connectionId: string): ReadonlySet<string> {
  return pinnedTabIds(worldRuntimeStore.get(), connectionId);
}

/** Pin or unpin a tab through World. */
export function setTabPinned(
  connectionId: string,
  tabId: string,
  pinned: boolean,
) {
  if (!connectionId || !tabId) return;
  void pinThroughWorld({ kind: "tab", connectionId, tabId }, pinned);
}

/** A connection's pinned tabs, as World publishes them. */
export const useTabPins = useWorldTabPins;
