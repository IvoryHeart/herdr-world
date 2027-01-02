import { withFolderLabels } from "./harness-folders";
import {
  withFinishedStatuses,
  type WorldFinished,
} from "../../../shared/worldFinished";
import { hostAuthority } from "../../../shared/worldFacts";
/** Bounded record selection and coverage counts for World snapshots. */
import { nativeId } from "./snapshot-identity";
import type {
  WorldAgentStatusCounts,
  WorldWorkspaceCoverage,
  WorldSnapshotCoverage,
  WorldConnectionSnapshot,
  WorldSnapshot,
  WorldHostFacts,
  WorldSnapshotPriority,
} from "./snapshot-types";
import type { WorldRuntimeStatus } from "./runtime-registry";
import { withNames } from "../../../shared/worldNames";
import { agentStatus, withStatuses } from "../../../shared/agentStatus";
import { leafAgentLabel } from "../../../shared/worldFacts";

/** Finish the publication's connection rows once, before every consumer reads them. */
export function publishedConnections(
  connections: Parameters<typeof withFolderLabels>[0],
  agents: Parameters<typeof withFolderLabels>[1],
  harnesses: Parameters<typeof withFolderLabels>[2],
  finished: WorldFinished | undefined,
) {
  return withFinishedStatuses(
    withFolderLabels(connections, agents, harnesses),
    finished,
  ).map((connection) => ({
    ...connection,
    authority: hostAuthority(connection),
  }));
}

/**
 * A read's rooms, tabs, panes and agents, every tab and pane named once from
 * the whole listing (shared/worldNames.ts) and every pane given its status
 * (shared/agentStatus.ts), before any bound selects them. Room and pane facts
 * (shared/worldFacts.ts) need no listing, so only the published rows get them.
 */
export function namedRecords(raw: readonly unknown[]) {
  const named = withStatuses(
    withNames({
      workspaces: records(raw[0], "workspaces"),
      tabs: records(raw[1], "tabs"),
      panes: records(raw[2], "panes"),
      agents: records(raw[3], "agents"),
    }),
  );
  return [named.tabs, named.panes, named.agents, named.workspaces] as const;
}

export function records(value: unknown, key: string) {
  const records = (value as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(records)) return [];
  return records.filter(
    (record): record is Record<string, unknown> =>
      !!record && typeof record === "object" && !Array.isArray(record),
  );
}

function boundedRecords(
  records: readonly Record<string, unknown>[],
  limit: number,
  priority: (record: Record<string, unknown>) => boolean,
) {
  if (records.length <= limit) return [...records];
  const admitted = new Set(
    [
      ...records.filter(priority),
      ...records.filter((record) => !priority(record)),
    ].slice(0, limit),
  );
  return records.filter((record) => admitted.has(record));
}

const MAX_AGENTS = 4_096;

/**
 * The host's agent list, bounded: agents of retained panes and of the
 * views' priorities first.
 */
export function retainedAgents(
  agents: readonly Record<string, unknown>[],
  panes: readonly Record<string, unknown>[],
  priorities: readonly WorldSnapshotPriority[],
) {
  const retainedPaneIds = new Set(
    panes.flatMap((pane) => {
      const paneId = nativeId(pane.pane_id);
      return paneId ? [paneId] : [];
    }),
  );
  return boundedRecords(
    agents,
    MAX_AGENTS,
    (agent) =>
      retainedPaneIds.has(String(agent.pane_id)) ||
      priorities.some(
        (priority) =>
          (priority.pane_id && priority.pane_id === agent.pane_id) ||
          (priority.terminal_id && priority.terminal_id === agent.terminal_id),
      ),
  );
}

export function rankedRelevantRecords(
  records: readonly Record<string, unknown>[],
  relevance: (record: Record<string, unknown>) => readonly number[],
) {
  return records
    .map((record, index) => ({ record, index, relevance: relevance(record) }))
    .sort((left, right) => {
      const dimensions = Math.max(
        left.relevance.length,
        right.relevance.length,
      );
      for (let index = 0; index < dimensions; index += 1) {
        const difference =
          (right.relevance[index] ?? 0) - (left.relevance[index] ?? 0);
        if (difference !== 0) return difference;
      }
      return left.index - right.index;
    })
    .map(({ record }) => record);
}

export function boundedReservedRelevantRecords(
  records: readonly Record<string, unknown>[],
  limit: number,
  reserved: ReadonlySet<Record<string, unknown>>,
  relevance: (record: Record<string, unknown>) => readonly number[],
  group?: (record: Record<string, unknown>) => string | null,
  reservedGroups?: ReadonlySet<string>,
  reservationLimit = 0,
) {
  const admitted = new Set<Record<string, unknown>>([...reserved]);
  const ranked = rankedRelevantRecords(records, relevance);
  if (group && reservedGroups && reservationLimit > 0) {
    const groupCounts = new Map<string, number>();
    for (const record of ranked) {
      if (admitted.has(record)) continue;
      const groupId = group(record);
      if (!groupId || !reservedGroups.has(groupId)) continue;
      const count = groupCounts.get(groupId) ?? 0;
      if (count >= reservationLimit || admitted.size >= limit) continue;
      admitted.add(record);
      groupCounts.set(groupId, count + 1);
    }
  }
  for (const record of ranked) {
    if (admitted.size >= limit) break;
    admitted.add(record);
  }
  return records.filter((record) => admitted.has(record));
}

export function runtimeOf(status: WorldRuntimeStatus) {
  return status.runtime === "herdr-core" ? { runtime: status.runtime } : {};
}

/**
 * A connection World could not read now: the cached snapshot unchanged,
 * marked stale and non-actionable (its agents read as `unknown`,
 * shared/agentStatus.ts), or none.
 */
export function fallbackConnection(
  status: WorldRuntimeStatus,
  cached: { generation: number; snapshot: WorldSnapshot } | undefined,
  snapshotError?: string,
): WorldConnectionSnapshot {
  return {
    connection_id: status.id,
    label: status.label,
    source: status.source,
    ...runtimeOf(status),
    is_default: status.is_default,
    state: status.state,
    generation: status.generation,
    snapshot_generation: cached?.generation ?? null,
    stale: Boolean(cached),
    actionable: false,
    ...(status.error ? { error: status.error } : {}),
    ...(status.retry_at !== undefined ? { retry_at: status.retry_at } : {}),
    ...(snapshotError ? { snapshot_error: snapshotError } : {}),
    snapshot: cached?.snapshot ?? null,
  };
}

function emptyStatusCounts(): WorldAgentStatusCounts {
  return { working: 0, idle: 0, blocked: 0, done: 0, unknown: 0 };
}

export function isAgentPane(pane: Record<string, unknown>) {
  return typeof pane.agent === "string" && pane.agent.trim().length > 0;
}

export function paneStatusPriority(pane: Record<string, unknown>) {
  const status = agentStatus(pane.agent_status);
  return status === "blocked"
    ? 3
    : status === "working"
      ? 2
      : status === "done"
        ? 1
        : 0;
}

type PaneParentRelevance = {
  focused: boolean;
  attention: boolean;
  agentCount: number;
};

export function paneParentRelevance(
  panes: readonly Record<string, unknown>[],
  parentKey: "workspace_id" | "tab_id",
) {
  const result = new Map<string, PaneParentRelevance>();
  for (const pane of panes) {
    const parentId = nativeId(pane[parentKey]);
    if (!parentId) continue;
    const current = result.get(parentId) ?? {
      focused: false,
      attention: false,
      agentCount: 0,
    };
    current.focused ||= pane.focused === true;
    current.attention ||= paneStatusPriority(pane) > 0;
    if (isAgentPane(pane)) current.agentCount += 1;
    result.set(parentId, current);
  }
  return result;
}

export function topologyCoverage(
  workspaces: readonly Record<string, unknown>[],
  tabs: readonly Record<string, unknown>[],
  panes: readonly Record<string, unknown>[],
  retainedWorkspaces: readonly Record<string, unknown>[],
  agents: readonly Record<string, unknown>[] = [],
): WorldSnapshotCoverage {
  const status = emptyStatusCounts();
  const atWork: Record<string, number> = {};
  let agentPanes = 0;
  const workspaceCounts = new Map<
    string,
    Omit<WorldWorkspaceCoverage, "workspace_id">
  >();
  for (const workspace of retainedWorkspaces) {
    const workspaceId = nativeId(workspace.workspace_id);
    if (workspaceId && !workspaceCounts.has(workspaceId)) {
      workspaceCounts.set(workspaceId, {
        tabs: 0,
        panes: 0,
        agent_panes: 0,
        status: emptyStatusCounts(),
      });
    }
  }
  for (const tab of tabs) {
    const workspaceId = nativeId(tab.workspace_id);
    const counts = workspaceId ? workspaceCounts.get(workspaceId) : undefined;
    if (counts) counts.tabs += 1;
  }
  for (const pane of panes) {
    const workspaceId = nativeId(pane.workspace_id);
    const counts = workspaceId ? workspaceCounts.get(workspaceId) : undefined;
    if (counts) counts.panes += 1;
    if (!isAgentPane(pane)) continue;
    agentPanes += 1;
    const semanticStatus = agentStatus(pane.agent_status);
    status[semanticStatus] += 1;
    // At work: published `working`, by the harness World publishes for it.
    const harness =
      semanticStatus === "working" ? leafAgentLabel(pane, agents) : undefined;
    if (harness) atWork[harness] = (atWork[harness] ?? 0) + 1;
    if (counts) {
      counts.agent_panes += 1;
      counts.status[semanticStatus] += 1;
    }
  }
  return {
    workspaces: workspaces.length,
    tabs: tabs.length,
    panes: panes.length,
    agent_panes: agentPanes,
    status,
    at_work: atWork,
    by_workspace: [...workspaceCounts].map(([workspace_id, counts]) => ({
      workspace_id,
      ...counts,
    })),
  };
}

/** A host's navigation, and the geometry of the tabs this snapshot publishes. */
export function publishedHostFacts(
  facts: WorldHostFacts | undefined,
  tabs: readonly Record<string, unknown>[],
): Pick<WorldSnapshot, "navigation" | "layouts"> {
  const published = new Set(tabs.map((tab) => nativeId(tab.tab_id)));
  const layouts = facts?.layouts?.filter((layout) => {
    const tabId = nativeId(layout.tab_id);
    return tabId !== null && published.has(tabId);
  });
  return {
    ...(facts?.navigation ? { navigation: facts.navigation } : {}),
    ...(layouts?.length ? { layouts } : {}),
  };
}

/**
 * Resolve the watchlist against a read: each watched terminal matches one
 * pane in one room and tab, is missing, or is unresolved (ambiguous).
 */
export function matchWatchedPanes(
  watched: readonly { terminal_id: unknown }[],
  allWorkspaces: readonly Record<string, unknown>[],
  allTabs: readonly Record<string, unknown>[],
  allPanes: readonly Record<string, unknown>[],
) {
  const workspacesById = new Map<string, Record<string, unknown>[]>();
  const tabsById = new Map<string, Record<string, unknown>[]>();
  for (const workspace of allWorkspaces) {
    const id = nativeId(workspace.workspace_id);
    if (id)
      workspacesById.set(id, [...(workspacesById.get(id) ?? []), workspace]);
  }
  for (const tab of allTabs) {
    const id = nativeId(tab.tab_id);
    if (id) tabsById.set(id, [...(tabsById.get(id) ?? []), tab]);
  }
  const matchedWatchedPanes = new Set<Record<string, unknown>>();
  const watchedWorkspaceIds = new Set<string>();
  const watchedTabIds = new Set<string>();
  let missing = 0;
  let unresolved = 0;
  for (const watch of watched) {
    const candidates = allPanes.filter(
      (pane) => pane.terminal_id === watch.terminal_id,
    );
    if (candidates.length === 0) {
      missing += 1;
      continue;
    }
    const pane = candidates.length === 1 ? candidates[0] : null;
    const workspaceId = pane && nativeId(pane.workspace_id);
    const tabId = pane && nativeId(pane.tab_id);
    const workspace = workspaceId ? workspacesById.get(workspaceId) : undefined;
    const tab = tabId ? tabsById.get(tabId) : undefined;
    if (
      !pane ||
      !nativeId(pane.pane_id) ||
      !workspaceId ||
      !tabId ||
      workspace?.length !== 1 ||
      tab?.length !== 1 ||
      tab[0].workspace_id !== workspaceId
    ) {
      unresolved += 1;
      continue;
    }
    matchedWatchedPanes.add(pane);
    watchedWorkspaceIds.add(workspaceId);
    watchedTabIds.add(tabId);
  }
  return {
    matchedWatchedPanes,
    watchedWorkspaceIds,
    watchedTabIds,
    missing,
    unresolved,
  };
}
