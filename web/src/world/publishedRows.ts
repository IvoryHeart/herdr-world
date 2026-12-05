import {
  publishedStatus,
  type WorldAgentStatus,
} from "../../../shared/agentStatus";
import type { Pane, Tab, Workspace } from "../types";

/**
 * Room names, tab names and agent statuses as World publishes them on a
 * host's rows (openspec world-one-object 5.1, 7.1, 14.1), for components
 * that hold a pane rather than a World object: Chat, its session tools,
 * History, the session preview and the Inspector. They read the same
 * published values Town, Spaces and `herdr-world ls` show, never the
 * runtime's own label or status word. React-free, so the cross-view test
 * loads it.
 */
export type PublishedHost = {
  connectionId: string;
  /** World shows this host's cached rows: its agents read `unknown`. */
  stale: boolean;
  snapshot: {
    workspaces: readonly Workspace[];
    tabs: readonly Tab[];
    panes: readonly Pane[];
  } | null;
};

/** The published host of one connection, if World has it. */
export function publishedHost<Host extends PublishedHost>(
  connections: readonly Host[],
  connectionId: string | null | undefined,
): Host | undefined {
  return connectionId
    ? connections.find((host) => host.connectionId === connectionId)
    : undefined;
}

/** A pane's published name: its own row's, else World's row for its terminal. */
export function worldPaneName(
  panes: readonly Pane[] | undefined,
  pane: Pick<Pane, "terminal_id" | "name">,
): string | undefined {
  return (
    pane.name ??
    panes?.find((row) => row.terminal_id === pane.terminal_id)?.name
  );
}

/** A room's published name; undefined until World has named it. */
export function publishedRoomName(
  host: PublishedHost | undefined,
  workspaceId: string,
): string | undefined {
  return (
    host?.snapshot?.workspaces.find(
      (workspace) => workspace.workspace_id === workspaceId,
    )?.name || undefined
  );
}

/** A tab's published name; undefined when World gives it none. */
export function publishedTabName(
  tabs: readonly Pick<Tab, "tab_id" | "name">[] | undefined,
  tabId: string,
): string | undefined {
  return tabs?.find((tab) => tab.tab_id === tabId)?.name || undefined;
}

/**
 * A pane's published status: World's current row for its terminal, else the
 * row the view holds (a menu or window may keep a row from an earlier
 * revision); `unknown` when World published none or the host is stale.
 */
export function publishedPaneStatus(
  host: PublishedHost | undefined,
  pane: Pick<Pane, "terminal_id" | "status">,
): WorldAgentStatus {
  const current = host?.snapshot?.panes.find(
    (row) => row.terminal_id === pane.terminal_id,
  );
  return publishedStatus(current?.status ?? pane.status, host?.stale === true);
}

/**
 * A host's pane rows as views show them: World's status with its stale rule.
 * World publishes a stale host's cached rows as last read, so every agent
 * there reads `unknown`; a row whose status already reads so is kept as is.
 * Spaces' store shows these rows (store/refresh.ts), and its tab rows, tab
 * chips, notifications and command box read their `status`.
 */
export function publishedPanes<Row extends Pick<Pane, "status">>(
  panes: readonly Row[],
  stale: boolean,
): Row[] {
  return panes.map((pane) => {
    const status = publishedStatus(pane.status, stale);
    return pane.status === status ? pane : { ...pane, status };
  });
}
