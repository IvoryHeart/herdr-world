import { clock } from "../clock";
import {
  type GitStatusPush,
  parseGitStatusPush,
  withGitStatuses,
} from "../gitStatusPush";
import {
  state,
  set,
  captureConnectionLease,
  leaseSnapshot,
  leaseIsCurrent,
  setForConnection,
} from "../store";
import { type Workspace, type Tab } from "../types";
import { withAgentActivity } from "../agentOrder";
import { recordObservedRecency } from "../agentRecency";
import { forgetTerminalRelayViewportsExcept } from "../terminalResize";
import {
  forgetTabLayoutsExcept,
  provisionalTabLayout,
  rememberTabLayout,
  tabLayoutFor,
} from "../tabLayout";
import { trackTaskCompletions, notifyCompletedTasks } from "./notifications";
import { type State, type StoreConnectionLease } from "./types";
import { parseEndpointAvailability } from "../endpointAvailability";
import {
  projectBrowserNavigation,
  projectBrowserLayout,
} from "../browserNavigation";
import { pickActiveTabId, stabilizeRefreshPatch } from "./sessions";
import {
  type WorldRuntimeConnection,
  worldRuntimeStore,
} from "../world/runtimeStore";

const refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
const refreshingConnectionKeys = new Set<string>();
export const gitStatusPushesDuringRefresh = new Map<string, GitStatusPush>();
const refreshCompletions = new Map<
  string,
  { promise: Promise<void>; resolve(): void }
>();
const queuedConnectionKeys = new Set<string>();
const focusActionChains = new Map<string, Promise<unknown>>();

export function applyGitStatusPush(lease: StoreConnectionLease, data: unknown) {
  const push = parseGitStatusPush(data);
  if (!push || !leaseIsCurrent(lease)) return;
  const key = `${lease.connectionId}:${lease.generation}`;
  if (refreshingConnectionKeys.has(key)) {
    const pending = gitStatusPushesDuringRefresh.get(key) ?? new Map();
    for (const [path, status] of push) pending.set(path, status);
    gitStatusPushesDuringRefresh.set(key, pending);
  }
  const snapshot = leaseSnapshot(lease);
  const workspaces = withGitStatuses(snapshot.workspaces, push);
  if (workspaces !== snapshot.workspaces)
    setForConnection(lease, { workspaces });
}

function enqueueFocusAction<T>(
  fn: () => Promise<T>,
  connectionId = state.activeConnectionId,
): Promise<T> {
  const chain = focusActionChains.get(connectionId) ?? Promise.resolve();
  const task = chain.then(fn, fn);
  const settled = task.catch(() => undefined);
  focusActionChains.set(connectionId, settled);
  void settled.then(() => {
    if (focusActionChains.get(connectionId) === settled)
      focusActionChains.delete(connectionId);
  });
  return task;
}

let nextPendingFocusWorkspaceSeq = 1;

/**
 * Marks a workspace focus as in flight and returns the sequence token that
 * identifies this attempt. The pending flag suppresses focus-follower
 * effects until a fresh refresh observes the workspace focused (or the focus
 * is declared lost after the action settled).
 */
function stampPendingFocusWorkspace(workspaceId: string): number {
  const seq = nextPendingFocusWorkspaceSeq++;
  set({
    pendingFocusWorkspaceId: workspaceId,
    pendingFocusWorkspaceSeq: seq,
    pendingFocusWorkspaceSettledAt: null,
  });
  return seq;
}

/** Clears an in-flight focus marker identified by its sequence token. */
function clearPendingFocusWorkspace(seq: number): void {
  if (state.pendingFocusWorkspaceSeq !== seq) return;
  set({
    pendingFocusWorkspaceId: null,
    pendingFocusWorkspaceSettledAt: null,
  });
}

/** Records that the action behind an in-flight focus has completed. */
function settlePendingFocusWorkspace(seq: number): void {
  if (
    !state.pendingFocusWorkspaceId ||
    state.pendingFocusWorkspaceSeq !== seq ||
    state.pendingFocusWorkspaceSettledAt !== null
  ) {
    return;
  }
  set({ pendingFocusWorkspaceSettledAt: Date.now() });
}

/** A host Spaces shows besides the active one (an Inspector's host). */
export type HeldOwner = {
  connection_id: string;
  connection_generation: number;
};
const holds = new Map<object, HeldOwner>();

/**
 * Keep projecting another host's topology into its store slot while a view
 * (an Inspector window) shows it. Every host is already in World's
 * published object; a hold only chooses which slots Spaces fills.
 */
export function holdFocusedOwner(owner: HeldOwner): () => void {
  const token = {};
  holds.set(token, owner);
  scheduleRefresh(captureConnectionLease(owner.connection_id));
  return () => {
    holds.delete(token);
  };
}

/** Return-to-page catch-up reads World again for every held host. */
export function refreshHeldOwners(): void {
  for (const owner of new Set([...holds.values()].map((o) => o.connection_id)))
    scheduleRefresh(captureConnectionLease(owner));
  scheduleRefresh();
}

/** The host World publishes for this lease, if it publishes the same runtime. */
function publishedHost(
  lease: StoreConnectionLease,
  connections: readonly WorldRuntimeConnection[] = worldRuntimeStore.get()
    .connections,
): WorldRuntimeConnection | null {
  const host = connections.find(
    (entry) => entry.connectionId === lease.connectionId,
  );
  const generation = lease.client.serverRuntimeGeneration;
  if (
    !host ||
    (typeof generation === "number" && host.generation !== generation)
  )
    return null;
  return host;
}

/** World's publication as read after the call (the browser replica). */
type WorldRead = (
  lease: StoreConnectionLease,
) => Promise<readonly WorldRuntimeConnection[]>;
const replicaRead: WorldRead = async () => {
  startReplicaProjection();
  await worldRuntimeStore.refreshAfterNow();
  return worldRuntimeStore.get().connections;
};
let readWorld: WorldRead = replicaRead;

/**
 * Tests stand in for the World service here (store/testing/worldService.ts).
 * @internal
 */
export function readWorldWith(read: WorldRead | null): void {
  readWorld = read ?? replicaRead;
}

type PendingFocusEntry = { seq: number; settledAt: number | null };
/** The advertisements each slot showed after its last projection. */
const projectedEndpoints = new Map<string, State["endpointAvailability"]>();

/**
 * Spaces shows World's published host: its rooms, tabs, panes with agent
 * activity, navigation facts and the active tab's geometry. Nothing here
 * reads the runtime; World read it once for every view.
 */
function projectHost(
  lease: StoreConnectionLease,
  host: WorldRuntimeConnection,
  observationStartedAt: number,
  pendingFocusAtEntry: PendingFocusEntry | null,
  endpointsAtEntry?: State["endpointAvailability"],
): void {
  const snapshot = host.snapshot;
  if (!snapshot) {
    setForConnection(lease, {
      error: host.snapshotError ?? host.error ?? "World has not read this host",
    });
    return;
  }
  const current = leaseSnapshot(lease);
  const workspaces: Workspace[] = snapshot.workspaces;
  const tabs: Tab[] = snapshot.tabs;
  const agents = { agents: snapshot.agents };
  const panes = withAgentActivity(snapshot.panes, agents);
  const tabIds = new Set(tabs.map((tab) => tab.tab_id));
  forgetTerminalRelayViewportsExcept(
    lease.connectionId,
    host.generation,
    tabIds,
  );
  forgetTabLayoutsExcept(lease.connectionId, host.generation, tabIds);
  for (const layout of snapshot.layouts ?? [])
    rememberTabLayout(lease.connectionId, host.generation, layout);
  const completedPanes = trackTaskCompletions(lease.connectionId, panes);
  const navigationMode = snapshot.navigation?.mode ?? "shared";
  const next: Partial<State> = {
    serverRuntimeGeneration: host.generation,
    navigationMode,
    tabMoveSupported: snapshot.navigation?.tabMoveSupported === true,
    endpointAvailability: parseEndpointAvailability(
      snapshot.navigation?.endpointAvailability,
    ),
    workspaces,
    tabs,
    panes,
    error: host.stale ? (host.snapshotError ?? host.error ?? null) : null,
    lastRefresh: Date.now(),
  };
  if (navigationMode === "browser-local")
    Object.assign(
      next,
      projectBrowserNavigation(
        current.browserNavigation,
        workspaces,
        tabs,
        panes,
      ),
    );
  // A read that began before a newer focus attempt cannot settle it; a
  // replica publication (no entry) shows the workspace as World now has it.
  if (
    current.pendingFocusWorkspaceId &&
    (!pendingFocusAtEntry ||
      current.pendingFocusWorkspaceSeq === pendingFocusAtEntry.seq) &&
    workspaces.some(
      (w) => w.workspace_id === current.pendingFocusWorkspaceId && w.focused,
    )
  ) {
    next.pendingFocusWorkspaceId = null;
    next.pendingFocusWorkspaceSettledAt = null;
  } else if (
    pendingFocusAtEntry &&
    current.pendingFocusWorkspaceId &&
    current.pendingFocusWorkspaceSeq === pendingFocusAtEntry.seq &&
    pendingFocusAtEntry.settledAt !== null &&
    current.pendingFocusWorkspaceSettledAt === pendingFocusAtEntry.settledAt
  ) {
    // The focus action settled before this World read started, yet the
    // read still does not show the workspace focused: the focus was
    // pre-empted or the workspace vanished, so release follower effects.
    next.pendingFocusWorkspaceId = null;
    next.pendingFocusWorkspaceSettledAt = null;
  }
  if (
    navigationMode === "shared" &&
    current.selectedPaneId &&
    !panes.some((p) => p.pane_id === current.selectedPaneId)
  )
    next.selectedPaneId = null;

  const activeTabId = pickActiveTabId({ ...current, ...next } as State);
  const published =
    snapshot.layouts?.find((layout) => layout.tab_id === activeTabId) ?? null;
  // World reads every room's active tab, so in shared navigation a missing
  // layout is one the runtime did not give. In browser-local navigation a
  // tab this browser shows but its room does not keeps its last geometry.
  const observed =
    published ??
    (navigationMode === "browser-local"
      ? provisionalTabLayout(
          tabLayoutFor(lease.connectionId, host.generation, activeTabId),
          panes,
          activeTabId,
        )
      : null);
  const selected =
    next.selectedPaneId === undefined
      ? current.selectedPaneId
      : next.selectedPaneId;
  // Never substitute shared layout focus for a missing browser-selected pane.
  const layout =
    navigationMode === "browser-local" &&
    observed &&
    selected &&
    !observed.panes.some((pane) => pane.pane_id === selected)
      ? null
      : observed;
  next.layout =
    navigationMode === "browser-local"
      ? projectBrowserLayout(layout, selected ?? null)
      : layout;
  if (
    navigationMode === "shared" &&
    layout &&
    current.selectedPaneId &&
    !layout.panes.some((p) => p.pane_id === current.selectedPaneId)
  )
    next.selectedPaneId = null;

  Object.assign(
    next,
    recordObservedRecency(
      lease.connectionId,
      current.agentActivity,
      panes,
      agents,
      state.agentActivityHistory,
    ),
  );
  const refreshKey = `${lease.connectionId}:${lease.generation}`;
  // Close/reattach can replace advertisements while World reads. Keep that
  // newer slice and read again rather than show the older advertisement.
  const endpointsSeen = endpointsAtEntry ?? projectedEndpoints.get(refreshKey);
  if (endpointsSeen && endpointsSeen !== current.endpointAvailability) {
    delete next.endpointAvailability;
    if (refreshingConnectionKeys.has(refreshKey))
      queuedConnectionKeys.add(refreshKey);
    else void refreshNow(lease);
  }
  const overlappingGitStatuses = gitStatusPushesDuringRefresh.get(refreshKey);
  if (overlappingGitStatuses && next.workspaces)
    next.workspaces = withGitStatuses(next.workspaces, overlappingGitStatuses);
  const patch = stabilizeRefreshPatch(current, next);
  if (
    !setForConnection(lease, {
      ...(patch ?? {}),
      ...(next.agentActivityHistory && {
        agentActivityHistory: next.agentActivityHistory,
      }),
      lastTopologyObservationStartedAt: observationStartedAt,
    })
  )
    return;
  projectedEndpoints.set(refreshKey, leaseSnapshot(lease).endpointAvailability);
  notifyCompletedTasks(lease, completedPanes, workspaces, tabs);
}

/**
 * Show World's object as read after this call: World reads the host again
 * (a write's reply already moved its epoch) and Spaces projects the result.
 */
async function refreshNow(
  lease = captureConnectionLease(),
  waitForRunning = false,
) {
  if (
    leaseSnapshot(lease).connectionPaused ||
    leaseSnapshot(lease).status !== "connected" ||
    !leaseIsCurrent(lease)
  ) {
    return;
  }
  const refreshKey = `${lease.connectionId}:${lease.generation}`;
  if (refreshingConnectionKeys.has(refreshKey)) {
    queuedConnectionKeys.add(refreshKey);
    return waitForRunning
      ? refreshCompletions.get(refreshKey)?.promise
      : undefined;
  }
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  const completion = { promise, resolve };
  refreshCompletions.set(refreshKey, completion);
  refreshingConnectionKeys.add(refreshKey);
  const observationStartedAt = clock.monotonic();
  // Only a read that began after the focus action settled may declare the
  // focus lost, and only while the marker still belongs to that attempt.
  const pendingFocusAtEntry = {
    seq: leaseSnapshot(lease).pendingFocusWorkspaceSeq,
    settledAt: leaseSnapshot(lease).pendingFocusWorkspaceSettledAt,
  };
  const endpointsAtEntry = leaseSnapshot(lease).endpointAvailability;
  try {
    const connections = await readWorld(lease);
    if (!leaseIsCurrent(lease)) return;
    const host = publishedHost(lease, connections);
    if (!host) {
      setForConnection(lease, { error: "World does not publish this host" });
      return;
    }
    projected.set(lease.connectionId, host);
    projectHost(
      lease,
      host,
      observationStartedAt,
      pendingFocusAtEntry,
      endpointsAtEntry,
    );
  } catch (error) {
    setForConnection(lease, { error: (error as Error).message });
  } finally {
    refreshingConnectionKeys.delete(refreshKey);
    gitStatusPushesDuringRefresh.delete(refreshKey);
    refreshCompletions.delete(refreshKey);
    completion.resolve();
    if (queuedConnectionKeys.delete(refreshKey) && leaseIsCurrent(lease)) {
      void refreshNow(lease);
    }
  }
}

/** The published host each slot last showed, so an unchanged one is skipped. */
const projected = new Map<string, WorldRuntimeConnection>();
let projecting: (() => void) | null = null;

/**
 * Follow World's replica: whenever a publication changes a host Spaces
 * shows (the active one or a held one), project it.
 */
export function startReplicaProjection(): void {
  if (projecting) return;
  projecting = worldRuntimeStore.subscribe(() => {
    if (state.connectionPaused || state.status !== "connected") return;
    const shown = new Set([
      state.activeConnectionId,
      ...[...holds.values()].map((owner) => owner.connection_id),
    ]);
    for (const connectionId of shown) {
      if (!connectionId) continue;
      const lease = captureConnectionLease(connectionId);
      if (!leaseIsCurrent(lease)) continue;
      const host = publishedHost(lease);
      if (!host || projected.get(connectionId) === host) continue;
      projected.set(connectionId, host);
      projectHost(lease, host, clock.monotonic(), null);
    }
  });
}

/** Show World's host as read after this call (a focus change or `store.refresh`),
 * not a read already running. */
async function refreshAfterCurrent(lease = captureConnectionLease()) {
  const key = `${lease.connectionId}:${lease.generation}`;
  const pending = refreshCompletions.get(key)?.promise;
  if (pending) await pending;
  if (!leaseIsCurrent(lease)) return;
  // The old observation may have started its queued successor in finally.
  const successor = refreshCompletions.get(key)?.promise;
  if (successor) await successor;
  else await refreshNow(lease);
}

function scheduleRefresh(lease = captureConnectionLease()) {
  if (state.connectionPaused || !leaseIsCurrent(lease)) return;
  const key = `${lease.connectionId}:${lease.generation}`;
  const previous = refreshTimers.get(key);
  if (previous) clearTimeout(previous);
  refreshTimers.set(
    key,
    setTimeout(() => {
      refreshTimers.delete(key);
      if (leaseIsCurrent(lease)) void refreshNow(lease);
    }, 80),
  );
}
export {
  refreshTimers,
  refreshingConnectionKeys,
  queuedConnectionKeys,
  focusActionChains,
  enqueueFocusAction,
  stampPendingFocusWorkspace,
  clearPendingFocusWorkspace,
  settlePendingFocusWorkspace,
  refreshNow,
  refreshAfterCurrent,
  scheduleRefresh,
};
