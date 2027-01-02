import type { AgentSessionIdentity } from "../types";
import { runtimeHas } from "../../../shared/runtimeAbilities";
import type { QualifiedFocusTarget } from "../store/types";
import { type WorkspaceSurfaceSelection } from "../appSurface";
import { type ConnectionSummary } from "../api";
import { store, connectionSnapshot } from "../store";
import {
  readInspectorPreferences,
  resourceScopeForWorkspace,
  type InspectorView,
  type WorkspaceInspectorContext,
  WORKSPACE_INSPECTOR_REQUEST_EVENT,
  type WorkspaceInspectorRequest,
} from "../workspaceResource";
import { type WorldRuntimePriority } from "./runtimeStore";
import { hostStateLabel } from "./hostConnection";
import { readOfficePreferences, type TownOpens } from "./officePreferences";
import { worldLocalStorage } from "../browserStorage";
import {
  inspectorAdmits,
  isCoreResourceNode,
  worldDeskForId,
  type WorldHostObject,
  type WorldObject,
  type WorldObjectNode,
} from "./worldObject";
import {
  worldInspectorForNode,
  worldInspectorWindowId,
  worldInspectorWindowIdForNode,
  type WorldInspectorConversation,
} from "./worldTerminalPresentation";

export function worldSelectionIsCurrent(
  selected: WorldObjectNode | null,
  current: WorldObjectNode | null | undefined,
) {
  return selected !== null && current?.generation === selected.generation;
}

/**
 * The node a surface selection names, when World's window can open it: an
 * actionable Herdr node or a live herdr-core terminal or room (inspectorAdmits).
 */
export function worldNodeForWorkspaceSurfaceSelection(
  world: WorldObject,
  selection: WorkspaceSurfaceSelection,
): WorldObjectNode | null {
  return (
    world.nodes.find((candidate) => {
      // What World's window admits: actionable Herdr nodes and live
      // herdr-core resources, which are never actionable (#1329).
      if (
        !inspectorAdmits(candidate) ||
        candidate.connectionId !== selection.connectionId ||
        candidate.generation !== selection.runtimeGeneration
      ) {
        return false;
      }
      if (selection.paneId) {
        return (
          (candidate.kind === "agent" || candidate.kind === "terminal") &&
          candidate.nativeId === selection.paneId &&
          candidate.workspaceId === selection.workspaceId
        );
      }
      return (
        candidate.kind === "space" &&
        candidate.nativeId === selection.workspaceId
      );
    }) ?? null
  );
}

export function worldNodeForInspectorConversation(
  world: WorldObject,
  conversation: WorldInspectorConversation,
): WorldObjectNode | null {
  const valid = (node: WorldObjectNode) =>
    node.kind !== "host" &&
    inspectorAdmits(node) &&
    node.connectionId === conversation.connectionId &&
    node.generation === conversation.runtimeGeneration &&
    worldInspectorWindowIdForNode(node) ===
      worldInspectorWindowId(conversation);
  const selected = world.nodeById.get(conversation.nodeId);
  if (selected && valid(selected)) return selected;
  if (!conversation.tabId) return null;
  const siblings = world.leaves.filter(valid);
  return siblings.find((node) => node.focused) ?? siblings[0] ?? null;
}

export function worldNodeForInspectorPaneFocus(
  world: WorldObject,
  conversation: WorldInspectorConversation,
  paneId: string,
) {
  if (!conversation.tabId) return null;
  const windowId = worldInspectorWindowId(conversation);
  return (
    world.leaves.find(
      (node) =>
        node.nativeId === paneId &&
        inspectorAdmits(node) &&
        worldInspectorWindowIdForNode(node) === windowId,
    ) ?? null
  );
}

export function worldIntentViews(node: WorldObjectNode): InspectorView[] {
  if (node.kind === "host") return [];
  // A live herdr-core node opens in the same Inspector: an agent's Chat
  // (the shared Chat, read through core), the watched terminal, Files and
  // Changes.
  const leaf = node.kind === "agent" || node.kind === "terminal" ? node : null;
  const core = leaf !== null && isCoreResourceNode(leaf);
  const coreChat =
    core &&
    leaf.kind === "agent" &&
    runtimeHas(leaf.support ?? leaf.runtime, "conversation");
  const coreTerminal =
    (core && leaf.watch !== undefined) || leaf?.screen !== undefined;
  return [
    ...(coreChat ? (["history"] as const) : []),
    ...(node.capabilities.openTerminal || coreTerminal
      ? (["terminal"] as const)
      : []),
    ...(node.capabilities.files ? (["files"] as const) : []),
    ...(node.capabilities.changes ? (["changes"] as const) : []),
    ...(node.kind === "agent" && node.capabilities.agentHistory
      ? (["history"] as const)
      : []),
  ];
}

export function worldInspectorContext(
  node: WorldObjectNode,
): WorkspaceInspectorContext | null {
  if (node.kind === "host") return null;
  const leaf = node.kind === "agent" || node.kind === "terminal" ? node : null;
  const statusLabel = leaf
    ? (leaf.stateLabels[leaf.status] ?? leaf.status)
    : hostStateLabel(node.hostState);
  return {
    kind: node.kind,
    // Its one name, as World publishes it and every view shows it.
    label: leaf ? leaf.name : node.label,
    stateLabel: statusLabel,
    locationLabel: leaf
      ? `${leaf.spaceLabel} · ${node.hostLabel}`
      : node.hostLabel,
    ...(leaf?.kind === "agent" ? { agent: leaf.pane.agent } : {}),
    ...(leaf?.tabLabel ? { tabName: leaf.tabLabel } : {}),
    ...(leaf ? { statusTone: leaf.status } : {}),
    ...(leaf?.taskSummary ? { taskSummary: leaf.taskSummary } : {}),
  };
}

export function worldIntentInitialView(
  node: WorldObjectNode,
  preferred: InspectorView | null,
): InspectorView | null {
  const views = worldIntentViews(node);
  if (preferred && views.includes(preferred)) return preferred;
  if (views.includes("terminal")) return "terminal";
  return views[0] ?? null;
}

/**
 * What opening an agent or terminal shows, wherever it is opened (Town,
 * Board, Desk): prefer Chat when Agents open chooses it. The window stays on
 * Terminal until its conversation can actually be read. A plain shell opens
 * Terminal.
 */
export function worldNodeOpenView(
  node: WorldObjectNode,
  opens: TownOpens,
): InspectorView | null {
  if (
    opens === "chat" &&
    node.kind === "agent" &&
    worldIntentViews(node).includes("history")
  )
    return "history";
  return worldIntentInitialView(node, "terminal");
}

/**
 * worldNodeOpenView with the Agents open setting as it is now. openTerminalById
 * takes a view, or null for this default (Chat, else terminal).
 */
export const defaultOpenView = (node: WorldObjectNode) =>
  worldNodeOpenView(node, readOfficePreferences(worldLocalStorage).townOpens);

export function worldDeskOpening(
  world: WorldObject,
  id: string,
  requested: InspectorView | null,
) {
  const node = worldDeskForId(world, id);
  if (!node) throw new Error("This terminal is no longer available");
  return { node, opened: requested ?? defaultOpenView(node) ?? "terminal" };
}

/** Preview follows the same published owner link as opening, without runtime focus. */
export async function previewWorldDesk(
  world: WorldObject,
  id: string,
  select: (
    id: string,
    view: InspectorView | null,
    focus: boolean,
    world: WorldObject,
  ) => Promise<unknown>,
) {
  const node = worldDeskForId(world, id);
  if (node) await select(node.id, defaultOpenView(node), false, world);
}

/** Whether the selected node's host is still ready at its generation. */
export function ownerReady(
  selected: WorldObjectNode | null,
  { connections }: { connections: readonly ConnectionSummary[] },
) {
  if (selected && !selected.actionable && inspectorAdmits(selected))
    return true;
  return (
    !!selected &&
    connections.some(
      (owner) =>
        owner.id === selected.connectionId &&
        owner.state === "ready" &&
        owner.generation === selected.generation,
    )
  );
}

/** A host, or a node from an old or unactionable snapshot, shows its profile. */
export const selectionShowsProfile = (
  selected: WorldObjectNode | null,
  current: boolean,
) =>
  !!selected &&
  (selected.kind === "host" || !current || !inspectorAdmits(selected));

export function worldSnapshotPriorityForNode(
  node: WorldObjectNode,
): WorldRuntimePriority | null {
  if (node.kind === "host") return null;
  const leaf = node.kind === "agent" || node.kind === "terminal" ? node : null;
  return {
    connectionId: node.connectionId,
    workspaceId: leaf?.workspaceId ?? node.nativeId,
    ...(leaf ? { paneId: leaf.nativeId, terminalId: leaf.terminalId } : {}),
  };
}

export function snapshotPriorityForConversation(
  conversation: WorldInspectorConversation,
): WorldRuntimePriority {
  return {
    connectionId: conversation.connectionId,
    workspaceId: conversation.workspaceId,
    ...(conversation.paneId ? { paneId: conversation.paneId } : {}),
    ...(conversation.terminalId ? { terminalId: conversation.terminalId } : {}),
  };
}

export function snapshotPriorityForSurface(
  selection: WorkspaceSurfaceSelection,
): WorldRuntimePriority {
  return {
    connectionId: selection.connectionId,
    workspaceId: selection.workspaceId,
    ...(selection.paneId ? { paneId: selection.paneId } : {}),
  };
}

export function hasValidSelectedConnection(
  activeConnectionId: string,
  connections: readonly Pick<ConnectionSummary, "id">[],
) {
  return connections.some(({ id }) => id === activeConnectionId);
}

export function chooseWorldSelectedConnection({
  activeConnectionId,
  defaultConnectionId,
  storedConnectionId,
  connections,
}: {
  activeConnectionId: string;
  defaultConnectionId: string;
  storedConnectionId: string | null;
  connections: readonly Pick<ConnectionSummary, "id">[];
}): string | null {
  const ids = new Set(connections.map(({ id }) => id));
  if (storedConnectionId && ids.has(storedConnectionId)) {
    return storedConnectionId;
  }
  if (ids.has(defaultConnectionId)) return defaultConnectionId;
  if (ids.has(activeConnectionId)) return activeConnectionId;
  return null;
}

export function selectedHostStatusLabel(
  host: Pick<WorldHostObject, "label" | "hostState"> | null,
) {
  return host
    ? `${host.label} · ${hostStateLabel(host.hostState)}`
    : "No host selected";
}

function workspaceTarget(node: WorldObjectNode) {
  if (node.kind === "space")
    return { workspaceId: node.nativeId, paneId: null };
  if (node.kind === "agent" || node.kind === "terminal") {
    return { workspaceId: node.workspaceId, paneId: node.nativeId };
  }
  return null;
}

type WorldFocusStore = {
  get(): {
    activeConnectionId: string;
    connectionGeneration?: number;
    serverRuntimeGeneration: number | null;
    connections: Array<{
      id: string;
      state: string;
      generation: number;
    }>;
  };
  selectConnection(connectionId: string): boolean;
  refresh(): Promise<unknown>;
  focusQualifiedTarget(target: QualifiedFocusTarget): Promise<boolean>;
};

type WorldEventTarget = Pick<EventTarget, "dispatchEvent">;

export async function dispatchWorldInspectorRequest(
  node: WorldObjectNode,
  view: InspectorView,
  focusStore: WorldFocusStore = store,
  eventTarget: WorldEventTarget = window,
  onAdmitted: () => void = () => {},
) {
  const target = workspaceTarget(node);
  if (!target) throw new Error("Select a space, agent, or terminal first");
  const availableViews = worldIntentViews(node);
  if (!availableViews.includes(view)) {
    throw new Error(`${view} is not available for this selection`);
  }
  await focusWorldNode(node, focusStore);
  if (!worldNodeLeaseIsCurrent(node, focusStore)) {
    throw new Error("The selected host changed while it was opening");
  }
  const connectionGeneration = focusStore.get().connectionGeneration;
  if (
    typeof connectionGeneration !== "number" ||
    !Number.isSafeInteger(connectionGeneration)
  ) {
    throw new Error("The browser connection changed while it was opening");
  }
  onAdmitted();
  eventTarget.dispatchEvent(
    new CustomEvent<WorkspaceInspectorRequest>(
      WORKSPACE_INSPECTOR_REQUEST_EVENT,
      {
        detail: {
          connectionId: node.connectionId,
          generation: connectionGeneration,
          workspaceId: target.workspaceId,
          view,
          ...(target.paneId ? { originPaneId: target.paneId } : {}),
          availableViews,
        },
      },
    ),
  );
}

function worldNodeLeaseIsCurrent(
  node: WorldObjectNode,
  focusStore: WorldFocusStore,
) {
  const snapshot = focusStore.get();
  const connection = snapshot.connections.find(
    (candidate) => candidate.id === node.connectionId,
  );
  return (
    connection?.state === "ready" &&
    connection.generation === node.generation &&
    node.actionable
  );
}

export async function focusWorldNode(
  node: WorldObjectNode,
  focusStore: WorldFocusStore = store,
  agentSession?: string | AgentSessionIdentity,
  isCurrent?: () => boolean,
) {
  if (isCurrent?.() === false)
    throw new Error("Inspector activation was superseded");
  // A herdr-core node has no Herdr pane to focus: its window reads through
  // its own generation-qualified client.
  if (!node.actionable && inspectorAdmits(node)) return;
  const agentSessionId =
    typeof agentSession === "string" ? agentSession : agentSession?.value;
  const target = workspaceTarget(node);
  if (!target) throw new Error("Select a space, agent, or terminal first");
  const connection = focusStore
    .get()
    .connections.find((candidate) => candidate.id === node.connectionId);
  if (
    !connection ||
    connection.state !== "ready" ||
    connection.generation !== node.generation ||
    !node.actionable
  ) {
    throw new Error("The selected host generation is no longer available");
  }
  if (!worldNodeLeaseIsCurrent(node, focusStore)) {
    throw new Error("The selected host changed while it was opening");
  }
  const focused = await focusStore.focusQualifiedTarget({
    connectionId: node.connectionId,
    runtimeGeneration: node.generation,
    workspaceId: target.workspaceId,
    paneId: target.paneId,
    ...(isCurrent ? { isCurrent } : {}),
    ...(typeof agentSession === "object" ? { agentSession } : {}),
    ...(agentSessionId
      ? {
          agentSessionId,
          ...(node.kind === "agent" || node.kind === "terminal"
            ? { terminalId: node.terminalId }
            : {}),
        }
      : {}),
  });
  if (isCurrent?.() === false)
    throw new Error("Inspector activation was superseded");
  if (!focused) {
    throw new Error("The selected item could not be focused");
  }
  if (!worldNodeLeaseIsCurrent(node, focusStore)) {
    throw new Error("The selected host changed while it was opening");
  }
}

export async function activateWorldNodeHost(
  node: WorldObjectNode,
  focusStore: WorldFocusStore = store,
) {
  if (!node.capabilities.activateHost) {
    throw new Error(`${node.hostLabel} is not ready for activation`);
  }
  const connection = focusStore
    .get()
    .connections.find((candidate) => candidate.id === node.connectionId);
  if (
    !connection ||
    connection.state !== "ready" ||
    connection.generation !== node.generation
  ) {
    throw new Error("The observed host generation is no longer ready");
  }
  if (!focusStore.selectConnection(node.connectionId)) {
    throw new Error("The selected host could not be activated");
  }
  await focusStore.refresh();
  const snapshot = focusStore.get();
  const current = snapshot.connections.find(
    (candidate) => candidate.id === node.connectionId,
  );
  if (
    snapshot.activeConnectionId !== node.connectionId ||
    snapshot.serverRuntimeGeneration !== node.generation ||
    current?.state !== "ready" ||
    current.generation !== node.generation
  ) {
    throw new Error("The host changed while it was being activated");
  }
}

/** Apply observed metadata only to the conversations present when it was read. */
export function reconcileObservedInspectors(
  current: readonly WorldInspectorConversation[],
  observed: readonly WorldInspectorConversation[],
  retained: readonly WorldInspectorConversation[],
) {
  const before = new Map(
    observed.map((conversation) => [
      worldInspectorWindowId(conversation),
      conversation,
    ]),
  );
  const after = new Map(
    retained.map((conversation) => [
      worldInspectorWindowId(conversation),
      conversation,
    ]),
  );
  return current.flatMap((conversation) => {
    const id = worldInspectorWindowId(conversation);
    if (before.get(id) !== conversation) return [conversation];
    const replacement = after.get(id);
    return replacement ? [replacement] : [];
  });
}

/** Bind the selection owner once; abort cannot cancel a later intent. */
export function bindWorldIntentAbort(
  intentRequestRef: { current: number },
  onAbort: (opening: boolean) => void,
) {
  return (signal: AbortSignal | undefined, requestId: number) => {
    if (!signal) return () => {};
    const abort = () => {
      if (intentRequestRef.current !== requestId) return;
      intentRequestRef.current += 1;
      onAbort(false);
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    return () => signal.removeEventListener("abort", abort);
  };
}

/** Build a qualified Inspector from the published workspace and local presentation preferences. */
export function conversationForWorldNode(
  node: WorldObjectNode,
  requestedView: InspectorView | null,
  candidateWorld: WorldObject,
) {
  if (node.kind === "host") return null;
  const view = worldIntentInitialView(node, requestedView);
  const context = worldInspectorContext(node);
  if (!view || !context) return null;
  const workspaceId = node.kind === "space" ? node.nativeId : node.workspaceId;
  const workspace =
    connectionSnapshot(store.get(), node.connectionId).workspaces.find(
      (candidate) => candidate.workspace_id === workspaceId,
    ) ??
    candidateWorld.spaces.find(
      (space) =>
        space.connectionId === node.connectionId &&
        space.generation === node.generation &&
        space.nativeId === workspaceId &&
        inspectorAdmits(space),
    )?.workspace;
  if (!workspace) return null;
  const preferences = readInspectorPreferences(
    worldLocalStorage,
    resourceScopeForWorkspace(node.connectionId, workspace),
  );
  return worldInspectorForNode(node, view, worldIntentViews(node), context, {
    dock: preferences.dock,
    expanded: preferences.expanded,
    size:
      preferences.dock === "right"
        ? preferences.rightSize
        : preferences.bottomSize,
  });
}
