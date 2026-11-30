import type { Pane, Tab } from "../types";

/** A tab (a Town desk) with its one name, as World publishes it. */
export type WorldTab = Tab & { name: string };

/**
 * A tab with the name World published on it. The service names every tab
 * and pane row of `world.snapshot` (shared/worldNames.ts); the browser only
 * reads that name and never derives one. A row without a name is not yet
 * World's, so it reads as unnamed ("").
 */
export function namedTab(tab: Tab): WorldTab {
  return typeof tab.name === "string"
    ? (tab as WorldTab)
    : { ...tab, name: "" };
}

/** A pane's published name ("" until World has named it). */
export function namedPane(pane: Pane): string {
  return pane.name ?? "";
}
