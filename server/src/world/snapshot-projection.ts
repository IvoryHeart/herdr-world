/**
 * One host's published topology, projected from its admitted read: bounded,
 * keeping what is watched, prioritised, focused or waiting. Read by
 * WorldSnapshotService (snapshot.ts), which owns the cache.
 */
import { withFacts } from "../../../shared/worldFacts";
import type { WorldRuntimeStatus } from "./runtime-registry";
import { nativeId, priorityKey } from "./snapshot-identity";
import {
  boundedReservedRelevantRecords,
  publishedHostFacts,
  matchWatchedPanes,
  isAgentPane,
  namedRecords,
  paneParentRelevance,
  paneStatusPriority,
  rankedRelevantRecords,
  retainedAgents,
  topologyCoverage,
} from "./snapshot-records";
import type {
  RawHostSnapshot,
  WorldSnapshot,
  WorldSnapshotPriority,
} from "./snapshot-types";
import type { WorldWatchlist } from "./watchlist";

const MAX_WORKSPACES = 512;
/** Tabs one host publishes; its read publishes geometry for as many. */
export const MAX_TABS = 2_048;
const MAX_PANES = 4_096;
const MAX_PRESENTED_SPACES = 128;
const MAX_PRESENTED_TABS_PER_SPACE = 8;
const MAX_PRESENTED_LEAVES_PER_SPACE = 16;

/** Each admitted read's projections, by host, priorities and watches. */
export type SnapshotProjections = WeakMap<
  RawHostSnapshot,
  Map<string, WorldSnapshot>
>;

export function projectSnapshot(
  cache: SnapshotProjections,
  status: WorldRuntimeStatus,
  raw: RawHostSnapshot,
  priorities: readonly WorldSnapshotPriority[],
  watchlist: WorldWatchlist,
): WorldSnapshot {
  const key = JSON.stringify([
    status.id,
    status.generation,
    priorityKey(status.id, priorities),
    watchlist.revision,
  ]);
  let projections = cache.get(raw);
  const cached = projections?.get(key);
  if (cached) return cached;
  if (!projections) cache.set(raw, (projections = new Map()));
  const connectionPriorities = priorities.filter(
    ({ connection_id }) => connection_id === status.id,
  );
  const [allTabs, allPanes, allAgents, allWorkspaces] = namedRecords(raw);
  const watched = watchlist.records.filter(
    (watch) =>
      watch.connection_id === status.id &&
      watch.connection_generation === status.generation,
  );
  const {
    matchedWatchedPanes,
    watchedWorkspaceIds,
    watchedTabIds,
    missing,
    unresolved,
  } = matchWatchedPanes(watched, allWorkspaces, allTabs, allPanes);
  const matched = matchedWatchedPanes.size;
  const explicitPanes = allPanes.filter((pane) =>
    connectionPriorities.some(
      (priority) =>
        (priority.pane_id && priority.pane_id === pane.pane_id) ||
        (priority.terminal_id && priority.terminal_id === pane.terminal_id),
    ),
  );
  const priorityWorkspaceIds = new Set([
    ...connectionPriorities.map(({ workspace_id }) => workspace_id),
    ...explicitPanes.flatMap((pane) => {
      const workspaceId = nativeId(pane.workspace_id);
      return workspaceId ? [workspaceId] : [];
    }),
  ]);
  const workspaceRelevance = paneParentRelevance(allPanes, "workspace_id");
  const workspaceRelevanceTuple = (workspace: Record<string, unknown>) => {
    const workspaceId = nativeId(workspace.workspace_id);
    const relevance = workspaceId
      ? workspaceRelevance.get(workspaceId)
      : undefined;
    return [
      Number(Boolean(workspaceId && priorityWorkspaceIds.has(workspaceId))),
      Number(workspace.focused === true || relevance?.focused === true),
      Number(relevance?.attention === true),
      relevance?.agentCount ?? 0,
    ];
  };
  const workspaces = boundedReservedRelevantRecords(
    allWorkspaces,
    MAX_WORKSPACES,
    new Set(
      allWorkspaces.filter((workspace) =>
        watchedWorkspaceIds.has(String(workspace.workspace_id)),
      ),
    ),
    workspaceRelevanceTuple,
  );
  const retainedWorkspaceIds = new Set(
    workspaces.flatMap((workspace) => {
      const workspaceId = nativeId(workspace.workspace_id);
      return workspaceId ? [workspaceId] : [];
    }),
  );
  const presentedWorkspaceIds = new Set(
    rankedRelevantRecords(workspaces, workspaceRelevanceTuple)
      .slice(0, MAX_PRESENTED_SPACES)
      .flatMap((workspace) => {
        const workspaceId = nativeId(workspace.workspace_id);
        return workspaceId ? [workspaceId] : [];
      }),
  );
  const panesInRetainedWorkspaces = allPanes.filter((pane) =>
    retainedWorkspaceIds.has(String(pane.workspace_id)),
  );
  const paneIsExplicit = (pane: Record<string, unknown>) =>
    connectionPriorities.some(
      (priority) =>
        (priority.pane_id && priority.pane_id === pane.pane_id) ||
        (priority.terminal_id && priority.terminal_id === pane.terminal_id),
    );
  const paneRelevanceTuple = (pane: Record<string, unknown>) => [
    Number(matchedWatchedPanes.has(pane)),
    Number(paneIsExplicit(pane)),
    Number(pane.focused === true),
    paneStatusPriority(pane),
    Number(isAgentPane(pane)),
  ];
  const panes = boundedReservedRelevantRecords(
    panesInRetainedWorkspaces,
    MAX_PANES,
    new Set(
      panesInRetainedWorkspaces.filter((pane) => matchedWatchedPanes.has(pane)),
    ),
    paneRelevanceTuple,
    (pane) => nativeId(pane.workspace_id),
    presentedWorkspaceIds,
    MAX_PRESENTED_LEAVES_PER_SPACE,
  );
  const priorityTabIds = new Set(
    explicitPanes.flatMap((pane) => {
      const tabId = nativeId(pane.tab_id);
      return tabId ? [tabId] : [];
    }),
  );
  for (const workspace of workspaces) {
    const activeTabId = nativeId(workspace.active_tab_id);
    if (activeTabId) priorityTabIds.add(activeTabId);
  }
  const tabRelevance = paneParentRelevance(allPanes, "tab_id");
  const tabs = boundedReservedRelevantRecords(
    allTabs.filter((tab) => retainedWorkspaceIds.has(String(tab.workspace_id))),
    MAX_TABS,
    new Set(allTabs.filter((tab) => watchedTabIds.has(String(tab.tab_id)))),
    (tab) => {
      const tabId = nativeId(tab.tab_id);
      const relevance = tabId ? tabRelevance.get(tabId) : undefined;
      return [
        Number(Boolean(tabId && priorityTabIds.has(tabId))),
        Number(tab.focused === true || relevance?.focused === true),
        Number(relevance?.attention === true),
        relevance?.agentCount ?? 0,
      ];
    },
    (tab) => nativeId(tab.workspace_id),
    presentedWorkspaceIds,
    MAX_PRESENTED_TABS_PER_SPACE,
  );
  const admitted = [...matchedWatchedPanes].filter((pane) =>
    panes.includes(pane),
  ).length;
  const snapshot: WorldSnapshot = {
    ...withFacts({ workspaces, panes, agents: allAgents }),
    tabs,
    agents: retainedAgents(allAgents, panes, connectionPriorities),
    coverage: topologyCoverage(
      allWorkspaces,
      allTabs,
      allPanes,
      workspaces,
      allAgents,
    ),
    watch_admission: {
      revision: watchlist.revision,
      registered: watched.length,
      missing,
      unresolved,
      matched,
      admitted,
      admission_failed: matched - admitted,
    },
    ...publishedHostFacts(raw[4], tabs),
  };
  // Concurrent browsers may request distinct projections of the same acquired host.
  // Bound retained projection variants even if many sockets share one read.
  if (projections.size >= 64)
    projections.delete(projections.keys().next().value!);
  projections.set(key, snapshot);
  return snapshot;
}
