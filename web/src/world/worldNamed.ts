import { paneName, tabName } from "../../../shared/worldNames";
import type { Pane, Tab } from "../types";

/** A tab (a Town desk) with its one name, as World publishes it. */
export type WorldTab = Tab & { name: string };

type Row = Record<string, unknown>;

/**
 * A row with the name World published on it. The service names every row
 * (shared/worldNames.ts); a row that arrives unnamed (a test fixture) is
 * named by the same rule, so no view ever names an entity itself.
 */
function named<Named extends { name?: string }>(
  row: Named,
  rule: () => string,
): Named & { name: string } {
  return typeof row.name === "string" && row.name
    ? (row as Named & { name: string })
    : { ...row, name: rule() };
}

/** A tab with its published name. */
export function namedTab(
  tab: Tab,
  panes: readonly Pane[],
  agents: readonly Row[],
): WorldTab {
  return named(tab, () => tabName(tab, panes, agents));
}

/** A pane's published name. */
export function namedPane(pane: Pane, agents: readonly Row[]): string {
  return named(pane, () => paneName(pane, agents)).name;
}
