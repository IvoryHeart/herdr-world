import { useRef, useSyncExternalStore } from "react";
import { projectBrowserNavigation } from "./browserNavigation";
import type { State } from "./store";
import { jsonDeepEqual } from "./store/sessions";
import { worldRuntimeStore } from "./world/runtimeStore";
import { publishedPanes } from "./world/publishedRows";
import { publishedStatus } from "../../shared/agentStatus";
import { withAgentActivity } from "../../shared/agentActivity";

type Navigation = Pick<
  State,
  | "activeConnectionId"
  | "serverRuntimeGeneration"
  | "navigationMode"
  | "browserNavigation"
>;
type Topology = Pick<State, "workspaces" | "tabs" | "panes" | "lastRefresh">;
const EMPTY: Topology = { workspaces: [], tabs: [], panes: [], lastRefresh: 0 };

/**
 * Shell rows are navigation handles into World's publication, not a second
 * observation. Ignore fields the shell doesn't display. Status-bearing
 * children subscribe themselves; the pane switcher requests full rows only
 * while open. Keep names, membership, focus and occupant changes observable.
 */
function shellRowsEqual(a: Topology, b: Topology, details: boolean) {
  const sameRows = <T>(left: T[], right: T[], keys: readonly (keyof T)[]) =>
    left.length === right.length &&
    left.every((row, index) =>
      keys.every((key) => jsonDeepEqual(row[key], right[index]![key])),
    );
  return (
    a.lastRefresh === b.lastRefresh &&
    sameRows(a.workspaces, b.workspaces, [
      "workspace_id",
      "number",
      "name",
      "cwd",
      "focused",
      "active_tab_id",
      "worktree",
      "rename_refusal",
      "close_refusal",
    ]) &&
    sameRows(a.tabs, b.tabs, [
      "tab_id",
      "workspace_id",
      "number",
      "name",
      "focused",
      "pane_count",
    ]) &&
    (details
      ? jsonDeepEqual(a.panes, b.panes)
      : sameRows(a.panes, b.panes, [
          "pane_id",
          "terminal_id",
          "workspace_id",
          "tab_id",
          "focused",
          "name",
          "agent",
          "agent_name",
          "display_agent",
          "cwd",
          "foreground_cwd",
          "agent_id",
          "agent_session",
          "runtime",
          "core_recipient",
          "task_summary",
          "state_labels",
          "model",
          "model_name",
        ]) &&
        a.panes.every((pane, index) => {
          const next = b.panes[index]!;
          return (
            pane.facts?.session_fingerprint === next.facts?.session_fingerprint
          );
        }))
  );
}

/** Published topology of the exact runtime, with this browser's selection. */
export function useAppShellTopology(navigation: Navigation, details = false) {
  const cache = useRef<{ owner: string; topology: Topology } | null>(null);
  const select = () => {
    const host = worldRuntimeStore
      .get()
      .connections.find(
        (host) =>
          host.connectionId === navigation.activeConnectionId &&
          host.generation === navigation.serverRuntimeGeneration &&
          host.snapshotGeneration === navigation.serverRuntimeGeneration,
      );
    const snapshot = host?.snapshot;
    // Project the same published rows as Spaces: agent-list names and the
    // stale-host status rule also apply while the pane switcher is closed.
    const panes = snapshot
      ? publishedPanes(
          withAgentActivity(snapshot.panes, { agents: snapshot.agents }),
          host.stale,
        )
      : EMPTY.panes;
    const rows = snapshot
      ? navigation.navigationMode === "browser-local"
        ? projectBrowserNavigation(
            navigation.browserNavigation,
            snapshot.workspaces,
            snapshot.tabs,
            panes,
          )
        : { ...snapshot, panes }
      : null;
    // Only display rows belong here. The projection's adopted selection must
    // not replace the browser's explicit navigation and create a parked terminal.
    const topology: Topology = rows
      ? {
          workspaces: rows.workspaces,
          tabs: rows.tabs,
          panes: rows.panes,
          // Consumers need first observation, never a per-revision timestamp.
          lastRefresh: 1,
        }
      : EMPTY;
    const owner = JSON.stringify([
      navigation.activeConnectionId,
      navigation.serverRuntimeGeneration,
    ]);
    if (
      cache.current?.owner === owner &&
      shellRowsEqual(cache.current.topology, topology, details)
    )
      return cache.current.topology;
    cache.current = { owner, topology };
    return topology;
  };
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}

/** The mobile workspace button's attention dot, from published statuses. */
export function useAppShellAttention(
  navigation: Navigation,
  workspaceId: string | undefined,
) {
  const select = () => {
    const host = worldRuntimeStore
      .get()
      .connections.find(
        (host) =>
          host.connectionId === navigation.activeConnectionId &&
          host.generation === navigation.serverRuntimeGeneration &&
          host.snapshotGeneration === navigation.serverRuntimeGeneration,
      );
    const selectedTab = workspaceId
      ? navigation.browserNavigation.tabIds[workspaceId]
      : undefined;
    const selectedPane = selectedTab
      ? navigation.browserNavigation.paneIds[selectedTab]
      : undefined;
    return (
      host?.snapshot?.panes.some(
        (pane) =>
          pane.workspace_id === workspaceId &&
          !(navigation.navigationMode === "browser-local"
            ? pane.pane_id === selectedPane
            : pane.focused) &&
          publishedStatus(pane.status, host.stale) === "blocked",
      ) ?? false
    );
  };
  return useSyncExternalStore(worldRuntimeStore.subscribe, select, select);
}
