import { readDeskWatch } from "./desk-watch-read";
import { deskSessionFingerprint } from "./desk-observation";
import type { OperationOptions } from "../adapters/runtime-ports";
import { readRuntimeSnapshot } from "../adapters/runtime-ports";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { AgentActivityCache, ActivityOwner } from "./agent-activity-cache";
import type { HostReader, RawHostSnapshot } from "./snapshot-types";
import type { WorldHostNavigation } from "./snapshot-types";
import { MAX_TABS } from "./snapshot-projection";
import type { Scheduler } from "../service/clock";
import { LateFacts } from "./late-facts";

export const HOST_LIST_METHODS = [
  "workspace.list",
  "tab.list",
  "pane.list",
  "agent.list",
] as const;
export type HostListMethod = (typeof HOST_LIST_METHODS)[number];

const READ: OperationOptions = { timeoutMs: 5_000 };
const LAYOUT_READS = 4;
const RECEIPT_READS = 4;

export type HostActivity = {
  cache: AgentActivityCache;
  owner: ActivityOwner;
  isCurrent(): boolean;
  /** World's host read publishes the last activity rather than wait long. */
  scheduler?: Scheduler;
};

/** When an agent's last turn started and ended. */
type TurnTimes = { started_at: string | null; ended_at: string | null };

/**
 * One enriched Herdr TUI list: rooms with their worktree parent, Git status
 * and navigation facts, tabs with whether they move, agents with session
 * activity. World's host read and the list RPCs share it.
 */
export async function readHostList(
  connection: LegacyConnectionRuntime,
  method: HostListMethod,
  params: Record<string, unknown> = {},
  activity?: HostActivity,
  options?: OperationOptions,
): Promise<any> {
  const read = () => {
    switch (method) {
      case "workspace.list":
        return connection.operations.listWorkspaces(params, options);
      case "tab.list":
        return connection.operations.listTabs(params, options);
      case "pane.list":
        return connection.operations.listTerminals(params, options);
      case "agent.list":
        return connection.operations.listAgents(params, options);
    }
  };
  if (method === "agent.list" && activity) {
    const raw = await read();
    return activity.cache.enrich(
      activity.owner,
      raw,
      () =>
        connection.remotePlatform === "windows"
          ? Promise.resolve(raw)
          : connection.agentSessions.enrichActivity(raw),
      activity.isCurrent,
      activity.scheduler,
    );
  }
  if (method === "agent.list" && connection.remotePlatform !== "windows")
    return connection.agentSessions.listWithActivity(params);
  let result: any = await read();
  if (method === "workspace.list") {
    if (connection.remotePlatform !== "windows") {
      result = await connection.worktreeParents.enrichWorkspaceList(result);
      result = await connection.status.enrichWorkspacesWithGitStatus(result);
    }
    result = {
      ...result,
      navigation_mode: await connection.terminalBridge.navigationMode(),
      tab_move_supported: await connection.terminalBridge.tabMoveSupported(),
      endpoint_availability: connection.terminalBridge.endpointAvailability(),
    };
  }
  if (method === "tab.list")
    result = {
      ...result,
      tab_move_supported: await connection.terminalBridge.tabMoveSupported(),
    };
  return result;
}

type Row = Record<string, unknown>;
const rows = (value: unknown, key: string): Row[] => {
  const list = (value as Row | null)?.[key];
  return Array.isArray(list)
    ? list.filter((row): row is Row => !!row && typeof row === "object")
    : [];
};

/**
 * A pane's scroll position changes with terminal output and has its own
 * source (the terminal stream); World does not publish it, so output alone
 * never announces a revision.
 */
function withoutScroll(value: unknown): unknown {
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as Row).panes)
  )
    return value;
  return {
    ...(value as Row),
    panes: ((value as Row).panes as unknown[]).map((pane) => {
      if (!pane || typeof pane !== "object" || !("scroll" in pane)) return pane;
      const rest: Row = { ...(pane as Row) };
      delete rest.scroll;
      return rest;
    }),
  };
}

function navigationOf(workspaces: Row): WorldHostNavigation {
  return {
    mode:
      workspaces.navigation_mode === "browser-local"
        ? "browser-local"
        : "shared",
    tab_move_supported: workspaces.tab_move_supported === true,
    ...(workspaces.endpoint_availability !== undefined
      ? { endpoint_availability: workspaces.endpoint_availability }
      : {}),
  };
}

/**
 * `pane.layout` for every tab with more than one pane and every room's active
 * tab: the geometry views draw and size terminals with. Geometry changes only
 * with an event, so without one the previous read's layout is kept while the
 * tab still has the same panes.
 */
async function readLayouts(
  connection: LegacyConnectionRuntime,
  workspaces: readonly Row[],
  panes: readonly Row[],
  previous: RawHostSnapshot | null,
): Promise<Row[]> {
  const byTab = new Map<string, string[]>();
  for (const pane of panes) {
    if (typeof pane.tab_id !== "string" || typeof pane.pane_id !== "string")
      continue;
    byTab.set(pane.tab_id, [...(byTab.get(pane.tab_id) ?? []), pane.pane_id]);
  }
  const active = new Set(
    workspaces.flatMap((workspace) =>
      typeof workspace.active_tab_id === "string"
        ? [workspace.active_tab_id]
        : [],
    ),
  );
  // Active tabs first: they are the ones a view is showing.
  const split = [...byTab]
    .filter(([tabId, ids]) => ids.length > 1 || active.has(tabId))
    .sort(([a], [b]) => Number(active.has(b)) - Number(active.has(a)));
  const kept = new Map<string, Row>();
  for (const layout of previous?.[4]?.layouts ?? []) {
    const ids = byTab.get(String(layout.tab_id));
    const listed = Array.isArray(layout.panes)
      ? layout.panes.map((pane: Row) => pane?.pane_id)
      : [];
    if (
      ids &&
      ids.length === listed.length &&
      ids.every((id) => listed.includes(id))
    )
      kept.set(String(layout.tab_id), layout);
  }
  // Geometry for every split or active tab the host's topology admits.
  const wanted = split.slice(0, MAX_TABS);
  const results = new Array<Row | null>(wanted.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const index = next++;
      const [tabId, paneIds] = wanted[index]!;
      const reused = kept.get(tabId);
      if (reused) {
        results[index] = reused;
        continue;
      }
      try {
        const reply = (await connection.operations.terminalLayout(
          { pane_id: paneIds[0]! },
          READ,
        )) as { layout?: Row };
        // A pane may have moved since the list; keep only its own tab.
        if (reply?.layout?.tab_id === tabId) results[index] = reply.layout;
      } catch {
        // Unread geometry is drawn provisionally, as before its first read.
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(LAYOUT_READS, wanted.length) }, worker),
  );
  return results.filter((layout): layout is Row => layout !== null);
}

/**
 * World's host read: a Herdr TUI host is read with the enriched lists, its
 * navigation facts and split geometry; any other runtime with its lists.
 * Turn times and session activity, read agent by agent, never hold the lists
 * back for long (late-facts.ts).
 */
export function hostReader<Runtime extends { operations: unknown }>(deps: {
  tui(connectionId: string): boolean;
  activity: AgentActivityCache;
  /** Without one a read waits for every agent's facts. */
  scheduler?: Scheduler;
  /** Facts read after a host's read went out have changed: read it again. */
  late?(connectionId: string): void;
}): HostReader<Runtime> {
  const receipts = new LateFacts<TurnTimes | null>(deps);
  return async (lease, previous) => {
    if (!deps.tui(lease.connectionId))
      return readRuntimeSnapshot(
        lease.runtime.operations as Parameters<typeof readRuntimeSnapshot>[0],
      );
    const connection = lease.runtime as unknown as LegacyConnectionRuntime;
    deps.activity.retain(lease.connectionId, lease.generation);
    const activity: HostActivity = {
      cache: deps.activity,
      owner: {
        connection_id: lease.connectionId,
        connection_generation: lease.generation,
      },
      isCurrent: lease.isCurrent,
      scheduler: deps.scheduler,
    };
    // A failed sibling must settle too before another observation can start.
    const results = await Promise.allSettled(
      HOST_LIST_METHODS.map((method) =>
        readHostList(connection, method, {}, activity, READ),
      ),
    );
    const [workspaces, tabs, panes, agents] = results;
    if (workspaces!.status === "rejected") throw workspaces!.reason;
    if (tabs!.status === "rejected") throw tabs!.reason;
    if (panes!.status === "rejected") throw panes!.reason;
    const receiptPanes = rows(panes!.value, "panes").map((pane) => ({
      ...pane,
    }));
    // A desk moved to another tab is the same terminal and session: its turn
    // times go with it.
    const receiptKey = (pane: Row) =>
      JSON.stringify([
        pane.terminal_id,
        pane.agent,
        deskSessionFingerprint(pane.agent_session),
      ]);
    /** Undefined when this pane could not say: the last known stays. */
    const readReceipt = async (pane: Row) => {
      if (!lease.isCurrent()) return undefined;
      try {
        const result = await readDeskWatch(
          connection,
          "receipt",
          {
            connection_id: lease.connectionId,
            connection_generation: lease.generation,
            pane_id: String(pane.pane_id),
            session: deskSessionFingerprint(pane.agent_session),
          },
          lease.isCurrent,
          true,
        );
        if (!("result" in result)) return undefined;
        const turn = (
          result.result as {
            turn?: { started_at?: string; ended_at?: string };
          }
        )?.turn;
        return turn
          ? {
              started_at: turn.started_at ?? null,
              ended_at: turn.ended_at ?? null,
            }
          : null;
      } catch {
        return undefined;
      }
    };
    const agentPanes = receiptPanes.filter((pane: Row) => pane.agent);
    // Beside the turn times, so a read takes as long as its slower half.
    const layouts = readLayouts(
      connection,
      rows(workspaces!.value, "workspaces"),
      rows(panes!.value, "panes"),
      previous,
    );
    const known = await receipts.read(
      lease.connectionId,
      lease.generation,
      new Map(
        agentPanes.map((pane) => [receiptKey(pane), () => readReceipt(pane)]),
      ),
      RECEIPT_READS,
    );
    for (const pane of agentPanes as Row[])
      pane.desk_receipt = known.get(receiptKey(pane)) ?? null;
    return [
      workspaces!.value,
      tabs!.value,
      withoutScroll({ ...panes!.value, panes: receiptPanes }),
      agents!.status === "fulfilled" ? agents!.value : null,
      {
        navigation: navigationOf(workspaces!.value ?? {}),
        layouts: await layouts,
      },
    ];
  };
}
