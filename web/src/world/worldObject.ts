export { worldObjectWithWatches } from "./worldWatches";
import { compareWorldOrder } from "../../../shared/hostGrouping";
import { runtimeHas } from "../../../shared/runtimeAbilities";
import { roomInputCache } from "./worldRoomCache";
import { boundedLabel } from "./worldText";
import type { Pane, Workspace } from "../types";
import type { WorldRuntimeConnection } from "./runtimeStore";
import { namedPane, namedTab, type WorldTab } from "./worldNamed";
import { DEVTOOLS } from "./devtools/flag";
import { countWorldWork } from "./devtools/renderer";
import {
  publishedCapabilities,
  unreachedAuthority,
  type WorldActionCapabilities,
  type WorldHostAuthority,
  type WorldLeafFacts,
  type WorldObjectKind,
} from "../../../shared/worldFacts";
export { taskSummarySessionFingerprint } from "../../../shared/worldFacts";
export type { WorldActionCapabilities, WorldObjectKind };

/**
 * World's object as every view reads it (openspec world-one-object 14.1).
 * The service publishes each fact in `world.snapshot` (shared/worldFacts.ts,
 * shared/worldNames.ts, shared/agentStatus.ts): room names, each terminal's
 * kind, title, task summary and labels, and what World may do on each host.
 * This module only indexes the published rows into hosts, rooms and
 * terminals; it derives no fact. Which host this browser focuses ("active")
 * and whether its own link to a host is down are this browser's own.
 */
import {
  publishedAtWork,
  publishedCounts,
  publishedStatus,
  type WorldAgentStatus,
} from "../../../shared/agentStatus";
export type { WorldAgentStatus };
export type WorldAgentStatusCounts = Record<WorldAgentStatus, number>;
export type WorldObservedCoverage = {
  spaces: number;
  tabs: number;
  leaves: number;
  agents: number;
  shells: number;
  status: WorldAgentStatusCounts;
  /**
   * A host's or World's agents at work by harness, as the service counted
   * them (shared/agentStatus.ts `publishedAtWork`); rooms carry none.
   */
  atWork?: Readonly<Record<string, number>>;
};
export type WorldHostState =
  "active" | "ready-inactive" | "reconnecting" | "offline-stale";

type WorldObjectBase = {
  id: string;
  kind: WorldObjectKind;
  nativeId: string;
  parentId: string | null;
  connectionId: string;
  generation: number;
  label: string;
  hostLabel: string;
  hostState: WorldHostState;
  selectedHost: boolean;
  stale: boolean;
  actionable: boolean;
  /**
   * Why a live node can be seen but not controlled (a herdr-core agent).
   * Such a node is never stale and never actionable: its controls stay
   * visible, disabled with this reason.
   */
  viewOnly?: string;
  /**
   * A live herdr-core node: World starts agents and shells there, manages
   * its own rooms and ends terminals through world.core.* (coreControl.ts),
   * never through the TUI paths `actionable` admits.
   */
  coreControl?: true;
  screen?: { pane: string; occupant: string };
  linkedDesk?: { connection_id: string; terminal_id: string };
  /**
   * On a host that is not connected: its published connection state (when
   * World tries again, why it is down, whether Reconnect can try it now),
   * the one treatment every view shows (hostConnection.ts, #1869).
   */
  hostAuthority?: WorldHostAuthority;
  capabilities: WorldActionCapabilities;
  support?: import("../../../shared/runtimeAbilities").RuntimeDescriptor;
};

/**
 * A live herdr-core node World's Inspector opens: one whose terminal World
 * watches (its Terminal tab) or whose Files and Changes it can show. A core
 * agent adds its Chat.
 */
export function isCoreResourceNode(node: {
  stale: boolean;
  viewOnly?: string;
  coreControl?: true;
  watch?: unknown;
  capabilities: Pick<WorldActionCapabilities, "files" | "changes">;
}): boolean {
  return (
    !node.stale &&
    node.coreControl === true &&
    node.viewOnly !== undefined &&
    (node.watch !== undefined ||
      node.capabilities.files ||
      node.capabilities.changes)
  );
}

/** A node the World window (inspector) may open: actionable, or core resources. */
export function inspectorAdmits(node: {
  stale: boolean;
  actionable: boolean;
  viewOnly?: string;
  coreControl?: true;
  watch?: unknown;
  screen?: unknown;
  linkedDesk?: unknown;
  capabilities: Pick<WorldActionCapabilities, "files" | "changes">;
}): boolean {
  return (
    node.actionable ||
    (!node.stale &&
      (node.screen !== undefined || node.linkedDesk !== undefined)) ||
    isCoreResourceNode(node)
  );
}

/** Live in the view: current, whether or not World can control it. */
export function isLiveNode(node: {
  stale: boolean;
  actionable: boolean;
  viewOnly?: string;
}) {
  return !node.stale && (node.actionable || node.viewOnly !== undefined);
}

export type WorldHostObject = WorldObjectBase & {
  kind: "host";
  parentId: null;
  connection: WorldRuntimeConnection;
  spaces: WorldSpaceObject[];
  coverage: WorldObservedCoverage;
};

export type WorldSpaceObject = WorldObjectBase & {
  kind: "space";
  parentId: string;
  workspace: Workspace;
  tabs: WorldTab[];
  children: WorldLeafObject[];
  coverage: WorldObservedCoverage;
};

export type WorldLeafObject = WorldObjectBase & {
  appearance?: { status?: string; avatar?: string };
  kind: "agent" | "terminal";
  parentId: string;
  /** Its one name, as World publishes it (shared/worldNames.ts). */
  name: string;
  /** Set for an agent herdr-core runs; absent on the TUI (herdr). */
  runtime?: string;
  pane: Pane;
  workspaceId: string;
  tabId: string;
  terminalId: string;
  status: WorldAgentStatus;
  focused: boolean;
  tabLabel?: string;
  tabNumber?: number;
  agentLabel?: string;
  /** The live name supplied to Herdr when the agent was started. */
  agentName?: string;
  /** The harness title for its thread, from the terminal title. */
  terminalTitle?: string;
  modelLabel?: string;
  taskSummary?: string;
  agentSessionIdentity?: string;
  agentSessionFingerprint?: string;
  stateLabels: Partial<Record<WorldAgentStatus, string>>;
  watched?: boolean;
  lastActivityAt?: number;
  spaceLabel: string;
  /**
   * A live herdr-core terminal World watches in its Inspector's Terminal tab
   * (typing goes through core's input): its connection's current generation
   * and core address.
   */
  watch?: { connectionId: string; generation: number; address: string };
};

export type WorldObjectNode =
  WorldHostObject | WorldSpaceObject | WorldLeafObject;

export type WorldObject = {
  version: 1;
  hosts: WorldHostObject[];
  spaces: WorldSpaceObject[];
  leaves: WorldLeafObject[];
  nodes: WorldObjectNode[];
  nodeById: ReadonlyMap<string, WorldObjectNode>;
  coverage: WorldObservedCoverage;
};

export function worldObjectId(
  connectionId: string,
  identity: WorldObjectKind | "pane",
  nativeId: string,
) {
  return JSON.stringify([connectionId, identity, nativeId]);
}

export function emptyStatusCounts(): WorldAgentStatusCounts {
  return { working: 0, idle: 0, blocked: 0, done: 0, unknown: 0 };
}

const NO_COVERAGE: WorldObservedCoverage = {
  spaces: 0,
  tabs: 0,
  leaves: 0,
  agents: 0,
  shells: 0,
  status: emptyStatusCounts(),
};

/** A host's coverage as World published it (none until it has published). */
function observedCoverage(
  connection: WorldRuntimeConnection,
): WorldObservedCoverage {
  const coverage = connection.snapshot?.coverage;
  if (!coverage) return { ...NO_COVERAGE, status: emptyStatusCounts() };
  return {
    spaces: coverage.workspaces,
    tabs: coverage.tabs,
    leaves: coverage.panes,
    agents: coverage.agentPanes,
    shells: Math.max(0, coverage.panes - coverage.agentPanes),
    status: publishedCounts(coverage.status, connection.stale),
    atWork: publishedAtWork([
      { atWork: coverage.atWork, stale: connection.stale },
    ]),
  };
}

function addCoverage(
  left: WorldObservedCoverage,
  right: WorldObservedCoverage,
): WorldObservedCoverage {
  return {
    spaces: left.spaces + right.spaces,
    tabs: left.tabs + right.tabs,
    leaves: left.leaves + right.leaves,
    agents: left.agents + right.agents,
    shells: left.shells + right.shells,
    status: {
      working: left.status.working + right.status.working,
      idle: left.status.idle + right.status.idle,
      blocked: left.status.blocked + right.status.blocked,
      done: left.status.done + right.status.done,
      unknown: left.status.unknown + right.status.unknown,
    },
    atWork: publishedAtWork([
      { atWork: left.atWork, stale: false },
      { atWork: right.atWork, stale: false },
    ]),
  };
}

/**
 * What World published it may do on a host. A host without World's word
 * (not yet published, or this browser's own link to it is down) is not
 * actionable.
 */
function authorityOf(connection: WorldRuntimeConnection): WorldHostAuthority {
  return connection.authority ?? unreachedAuthority(connection.state);
}

/** A ready host is "active" in the browser that focuses it. */
function hostState(
  authority: WorldHostAuthority,
  selectedHost: boolean,
): WorldHostState {
  if (authority.state !== "ready") return authority.state;
  return selectedHost ? "active" : "ready-inactive";
}

// Each published authority's actions, read once as every node's capabilities.
const capabilityRows = new WeakMap<
  WorldHostAuthority,
  Record<WorldObjectKind, WorldActionCapabilities>
>();
function capabilityCache(authority: WorldHostAuthority) {
  let rows = capabilityRows.get(authority);
  if (!rows) {
    rows = {
      host: publishedCapabilities(authority, "host"),
      space: publishedCapabilities(authority, "space"),
      agent: publishedCapabilities(authority, "agent"),
      terminal: publishedCapabilities(authority, "terminal"),
    };
    capabilityRows.set(authority, rows);
  }
  return rows;
}

/** World's capabilities for a kind; the focused host is already active. */
function capabilitiesOf(
  authority: WorldHostAuthority,
  kind: WorldObjectKind,
  selectedHost: boolean,
): WorldActionCapabilities {
  const published = capabilityCache(authority)[kind];
  return selectedHost && published.activateHost
    ? { ...published, activateHost: false }
    : published;
}

// Each connection's host object, unselected [0] and selected [1].
const preparedHosts = new WeakMap<
  WorldRuntimeConnection,
  readonly [WorldHostObject | undefined, WorldHostObject | undefined]
>();
const preparedWorlds = new WeakMap<
  readonly WorldRuntimeConnection[],
  Map<string | null, WorldObject>
>();

/** Yield a task so terminal and keyboard callbacks can run between hosts. */
export function yieldWorldTask(): Promise<void> {
  return scheduleWorldTask("background");
}

/** Bounded transport admission must progress alongside continuously painted scenes. */
export function yieldWorldAdmissionTask(): Promise<void> {
  return scheduleWorldTask("user-visible");
}

function scheduleWorldTask(
  priority: "background" | "user-visible",
): Promise<void> {
  const scheduler = (
    globalThis as typeof globalThis & {
      scheduler?: {
        postTask(
          task: () => void,
          options: { priority: "background" | "user-visible" },
        ): Promise<void>;
      };
    }
  ).scheduler;
  // Model preparation stays in the background. Bounded transport admission
  // needs ordinary turns so a continuously painted scene cannot starve it.
  if (scheduler?.postTask) return scheduler.postTask(() => {}, { priority });
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function prepareWorldObject(
  connections: readonly WorldRuntimeConnection[],
  isCurrent: () => boolean = () => true,
  options: {
    yieldTask?: (
      checkpoint: "host" | "host-batch" | "node-batch" | "complete",
      count: number,
    ) => Promise<void>;
    onWorkSlice?: (
      checkpoint: "host" | "host-batch" | "node-batch",
      count: number,
      durationMs: number,
      connectionId?: string,
    ) => void;
    /**
     * The focused host views present (readWorldObject's
     * selectedConnectionId). Preparing that variant lets render find it.
     */
    selectedConnectionId?: string | null;
  } = {},
): Promise<WorldObject | null> {
  const selectedConnectionId = options.selectedConnectionId ?? null;
  const yieldTask = options.yieldTask ?? yieldWorldTask;
  // Admit already queued lifecycle and transport tasks before model allocation.
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (const connection of connections) {
    if (!isCurrent()) return null;
    const variant = connection.connectionId === selectedConnectionId ? 1 : 0;
    let prepared = preparedHosts.get(connection)?.[variant];
    if (!prepared) {
      const construction = constructHost(connection, selectedConnectionId);
      let result: IteratorResult<number, WorldHostObject>;
      do {
        const sliceStart = performance.now();
        let count = 0;
        do {
          result = construction.next();
          if (result.done) break;
          count += result.value;
        } while (count < 256 && performance.now() - sliceStart < 8);
        options.onWorkSlice?.(
          "host-batch",
          count,
          performance.now() - sliceStart,
          connection.connectionId,
        );
        if (!result.done) {
          await yieldTask("host-batch", count);
          if (!isCurrent()) return null;
        }
      } while (!result.done);
      prepared = result.value;
    }
    // Aggregate focus is independent of runtime authority. Prepare only the
    // variant views present: the focused host selected, every peer not.
    const variants = [...(preparedHosts.get(connection) ?? [])];
    variants[variant] = prepared;
    preparedHosts.set(connection, [variants[0], variants[1]]);
    await yieldTask("host", 1);
  }
  if (!isCurrent()) return null;
  const hosts = [...connections]
    .sort((left, right) =>
      compareWorldOrder(
        { ...left, id: left.connectionId },
        { ...right, id: right.connectionId },
      ),
    )
    .map((connection) => buildHost(connection, selectedConnectionId));
  const spaces: WorldSpaceObject[] = [];
  const leaves: WorldLeafObject[] = [];
  const nodes: WorldObjectNode[] = [];
  const nodeById = new Map<string, WorldObjectNode>();
  let coverage: WorldObservedCoverage = {
    spaces: 0,
    tabs: 0,
    leaves: 0,
    agents: 0,
    shells: 0,
    status: emptyStatusCounts(),
  };
  let batch = 0;
  let sliceCount = 0;
  const indexNode = (node: WorldObjectNode) => {
    nodes.push(node);
    nodeById.set(node.id, node);
    batch += 1;
    sliceCount += 1;
    return sliceCount === 256;
  };
  let indexSliceStart = performance.now();
  for (const host of hosts) {
    coverage = addCoverage(coverage, host.coverage);
    if (indexNode(host)) {
      const durationMs = performance.now() - indexSliceStart;
      options.onWorkSlice?.("node-batch", sliceCount, durationMs);
      await yieldTask("node-batch", sliceCount);
      if (!isCurrent()) return null;
      indexSliceStart = performance.now();
      sliceCount = 0;
    }
    for (const space of host.spaces) {
      spaces.push(space);
      if (indexNode(space)) {
        const durationMs = performance.now() - indexSliceStart;
        options.onWorkSlice?.("node-batch", sliceCount, durationMs);
        await yieldTask("node-batch", sliceCount);
        if (!isCurrent()) return null;
        indexSliceStart = performance.now();
        sliceCount = 0;
      }
      for (const leaf of space.children) {
        leaves.push(leaf);
        if (indexNode(leaf)) {
          const durationMs = performance.now() - indexSliceStart;
          options.onWorkSlice?.("node-batch", sliceCount, durationMs);
          await yieldTask("node-batch", sliceCount);
          if (!isCurrent()) return null;
          indexSliceStart = performance.now();
          sliceCount = 0;
        }
      }
    }
  }
  const world: WorldObject = {
    version: 1,
    hosts,
    spaces,
    leaves,
    nodes,
    nodeById,
    coverage,
  };
  if (sliceCount > 0) {
    options.onWorkSlice?.(
      "node-batch",
      sliceCount,
      performance.now() - indexSliceStart,
    );
  }
  await yieldTask("complete", batch);
  if (!isCurrent()) return null;
  const variants = preparedWorlds.get(connections) ?? new Map();
  variants.set(selectedConnectionId, world);
  preparedWorlds.set(connections, variants);
  return world;
}

function buildHost(
  connection: WorldRuntimeConnection,
  selectedConnectionId: string | null,
): WorldHostObject {
  const prepared =
    preparedHosts.get(connection)?.[
      connection.connectionId === selectedConnectionId ? 1 : 0
    ];
  if (prepared) return prepared;
  const construction = constructHost(connection, selectedConnectionId);
  let result = construction.next();
  while (!result.done) result = construction.next();
  return result.value;
}

// Both entry points consume this constructor. Async preparation can suspend
// indexing without publishing a partial host; the synchronous path keeps
// exactly the same contract.
function* constructHost(
  connection: WorldRuntimeConnection,
  selectedConnectionId: string | null,
): Generator<number, WorldHostObject> {
  const authority = authorityOf(connection);
  const selectedHost = connection.connectionId === selectedConnectionId;
  const connectionHostState = hostState(authority, selectedHost);
  const live = authority.state === "ready";
  const viewOnly = authority.view_only;
  const operational = live && !viewOnly;
  const stale = connection.stale || !live;
  const shared = {
    ...(connection.support ? { support: connection.support } : {}),
    connectionId: connection.connectionId,
    hostState: connectionHostState,
    selectedHost,
    stale,
    actionable: operational,
    ...(viewOnly ? { viewOnly } : {}),
    ...(live &&
    runtimeHas(connection.support ?? connection.runtime, "terminalSeat")
      ? { coreControl: true as const }
      : {}),
    ...(live ? {} : { hostAuthority: authority }),
  };
  const observedGeneration =
    connection.snapshotGeneration ?? connection.generation;
  const id = worldObjectId(
    connection.connectionId,
    "host",
    connection.connectionId,
  );
  const tabsByWorkspace = new Map<string, WorldTab[]>();
  const panesByWorkspace = new Map<string, Pane[]>();
  const tabsById = new Map<string, WorldTab>();
  const workspaceCoverage = new Map<
    string,
    NonNullable<
      NonNullable<WorldRuntimeConnection["snapshot"]>["coverage"]
    >["byWorkspace"][number]
  >();
  for (const coverage of connection.snapshot?.coverage?.byWorkspace ?? []) {
    workspaceCoverage.set(coverage.workspaceId, coverage);
    yield 1;
  }
  const hostLabel = boundedLabel(connection.label, "Host");
  for (const published of connection.snapshot?.tabs ?? []) {
    const tab = namedTab(published);
    const tabs = tabsByWorkspace.get(tab.workspace_id) ?? [];
    tabs.push(tab);
    tabsByWorkspace.set(tab.workspace_id, tabs);
    tabsById.set(tab.tab_id, tab);
    yield 1;
  }
  for (const pane of connection.snapshot?.panes ?? []) {
    const panes = panesByWorkspace.get(pane.workspace_id) ?? [];
    panes.push(pane);
    panesByWorkspace.set(pane.workspace_id, panes);
    yield 1;
  }
  const spaces: WorldSpaceObject[] = [];
  for (const workspace of connection.snapshot?.workspaces ?? []) {
    const spaceId = worldObjectId(
      connection.connectionId,
      "space",
      workspace.workspace_id,
    );
    // Its published name ("" until World has named it).
    const spaceLabel = workspace.name ?? "";
    const roomPanes = panesByWorkspace.get(workspace.workspace_id) ?? [];
    const paneInputs: string[] = [];
    for (const pane of roomPanes) {
      paneInputs.push(JSON.stringify(pane));
      yield 1;
    }
    const roomCache = roomInputCache(workspace, [
      connection.connectionId,
      connection.runtime ?? "herdr",
      observedGeneration,
      connection.generation,
      hostLabel,
      authority,
      connectionHostState,
      selectedHost,
      connection.stale,
      workspace,
      tabsByWorkspace.get(workspace.workspace_id),
      paneInputs,
      workspaceCoverage.get(workspace.workspace_id),
    ]);
    if (roomCache.value) {
      spaces.push(roomCache.value);
      yield 1;
      continue;
    }
    if (DEVTOOLS) countWorldWork("world.room-prepare");
    const children: WorldLeafObject[] = [];
    for (const row of roomPanes) {
      // World's status; on a stale host, unknown (shared/agentStatus.ts).
      // The leaf's pane row carries it too, so a view that reads the row
      // (Spaces' navigator rows, tab chips, ordering) shows the same status.
      const status = publishedStatus(row.status, connection.stale);
      const pane = row.status === status ? row : { ...row, status };
      const facts: WorldLeafFacts = pane.facts ?? {
        kind: "terminal",
        title: namedPane(pane),
      };
      const tab = tabsById.get(pane.tab_id);
      const child: WorldLeafObject = {
        ...shared,
        name: namedPane(pane),
        id: worldObjectId(
          connection.connectionId,
          "terminal",
          pane.terminal_id,
        ),
        kind: facts.kind,
        nativeId: pane.pane_id,
        parentId: spaceId,
        generation: observedGeneration,
        label: facts.title,
        hostLabel,
        ...(facts.screen && !stale ? { screen: facts.screen } : {}),

        ...(viewOnly && !connection.stale && facts.watch_address
          ? {
              watch: {
                connectionId: connection.connectionId,
                generation: connection.generation,
                address: facts.watch_address,
              },
            }
          : {}),
        ...(connection.runtime ? { runtime: connection.runtime } : {}),
        capabilities: capabilitiesOf(
          facts.action_refusal ? { state: authority.state } : authority,
          facts.kind,
          selectedHost,
        ),
        ...(facts.linked_desk
          ? {
              linkedDesk: facts.linked_desk,
              actionable: false,
              viewOnly: facts.action_refusal,
              coreControl: undefined,
              watch: undefined,
              screen: undefined,
            }
          : {}),
        pane,
        workspaceId: pane.workspace_id,
        tabId: pane.tab_id,
        terminalId: pane.terminal_id,
        status,
        focused: pane.focused === true,
        spaceLabel,
        ...(tab?.name ? { tabLabel: tab.name } : {}),
        ...(Number.isSafeInteger(tab?.number)
          ? { tabNumber: tab?.number }
          : {}),
        ...(facts.agent_label ? { agentLabel: facts.agent_label } : {}),
        ...(facts.agent_name ? { agentName: facts.agent_name } : {}),
        ...(facts.terminal_title
          ? { terminalTitle: facts.terminal_title }
          : {}),
        ...(facts.model_label ? { modelLabel: facts.model_label } : {}),
        ...(facts.task_summary ? { taskSummary: facts.task_summary } : {}),
        ...(facts.session_identity
          ? { agentSessionIdentity: facts.session_identity }
          : {}),
        ...(facts.session_fingerprint
          ? { agentSessionFingerprint: facts.session_fingerprint }
          : {}),
        stateLabels: facts.state_labels ?? {},
        ...(facts.last_activity_at
          ? { lastActivityAt: facts.last_activity_at }
          : {}),
      };
      children.push(child);
      yield 1;
    }
    const exactCoverage = workspaceCoverage.get(workspace.workspace_id);
    const room: WorldSpaceObject = {
      ...shared,
      id: spaceId,
      kind: "space",
      nativeId: workspace.workspace_id,
      parentId: id,
      generation: observedGeneration,
      label: spaceLabel,
      hostLabel,
      capabilities: capabilitiesOf(authority, "space", selectedHost),
      workspace,
      tabs: tabsByWorkspace.get(workspace.workspace_id) ?? [],
      children,
      coverage: exactCoverage
        ? {
            spaces: 1,
            tabs: exactCoverage.tabs,
            leaves: exactCoverage.panes,
            agents: exactCoverage.agentPanes,
            shells: Math.max(0, exactCoverage.panes - exactCoverage.agentPanes),
            status: publishedCounts(exactCoverage.status, connection.stale),
          }
        : { ...NO_COVERAGE, spaces: 1, status: emptyStatusCounts() },
    };
    roomCache.save(room);
    spaces.push(room);
    yield 1;
  }
  return {
    ...shared,
    id,
    kind: "host",
    nativeId: connection.connectionId,
    parentId: null,
    generation: connection.generation,
    label: hostLabel,
    hostLabel,
    capabilities: capabilitiesOf(authority, "host", selectedHost),
    connection,
    spaces,
    coverage: observedCoverage(connection),
  };
}

/** Follow World's published link to its exact owner, never a focused/default terminal. */
function linkedWorldDesk(
  world: WorldObject,
  node: WorldObjectNode | undefined,
): WorldObjectNode | undefined {
  if (!node?.linkedDesk) return node;
  return world.leaves.find(
    (leaf) =>
      leaf.connectionId === node.linkedDesk!.connection_id &&
      leaf.terminalId === node.linkedDesk!.terminal_id &&
      !leaf.stale,
  );
}

export const worldDeskForId = (world: WorldObject, id: string) =>
  linkedWorldDesk(world, world.nodeById.get(id));

export function readWorldObject(
  connections: readonly WorldRuntimeConnection[],
  selectedConnectionId: string | null = null,
): WorldObject {
  const prepared = preparedWorlds.get(connections);
  const cached = prepared?.get(selectedConnectionId);
  if (cached) return cached;
  // Synchronous: a render that reaches here blocks on the whole World.
  if (DEVTOOLS) countWorldWork("world.sync-build");
  const hosts = [...connections]
    .sort((left, right) =>
      compareWorldOrder(
        { ...left, id: left.connectionId },
        { ...right, id: right.connectionId },
      ),
    )
    .map((connection) => buildHost(connection, selectedConnectionId));
  const spaces = hosts.flatMap((host) => host.spaces);
  const leaves = spaces.flatMap((space) => space.children);
  const nodes: WorldObjectNode[] = hosts.flatMap((host) => [
    host,
    ...host.spaces.flatMap((space): WorldObjectNode[] => [
      space,
      ...space.children,
    ]),
  ]);
  const coverage = hosts.reduce<WorldObservedCoverage>(
    (total, host) => addCoverage(total, host.coverage),
    {
      spaces: 0,
      tabs: 0,
      leaves: 0,
      agents: 0,
      shells: 0,
      status: emptyStatusCounts(),
    },
  );
  const world: WorldObject = {
    version: 1,
    hosts,
    spaces,
    leaves,
    nodes,
    nodeById: new Map(nodes.map((node) => [node.id, node])),
    coverage,
  };
  prepared?.set(selectedConnectionId, world);
  return world;
}

export function worldObjectForConnection(
  world: WorldObject,
  connectionId: string | null,
): WorldObject {
  const host = connectionId
    ? world.hosts.find((candidate) => candidate.connectionId === connectionId)
    : undefined;
  const hosts = host ? [host] : [];
  const spaces = host?.spaces ?? [];
  const leaves = spaces.flatMap((space) => space.children);
  const nodes: WorldObjectNode[] = host
    ? [
        host,
        ...spaces.flatMap((space): WorldObjectNode[] => [
          space,
          ...space.children,
        ]),
      ]
    : [];
  return {
    version: 1,
    hosts,
    spaces,
    leaves,
    nodes,
    nodeById: new Map(nodes.map((node) => [node.id, node])),
    coverage: host
      ? host.coverage
      : {
          spaces: 0,
          tabs: 0,
          leaves: 0,
          agents: 0,
          shells: 0,
          status: emptyStatusCounts(),
        },
  };
}
