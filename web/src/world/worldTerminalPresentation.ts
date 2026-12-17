import type { SourceFileLink } from "../sourceFileLinks";
import type {
  InspectorDock,
  InspectorView,
  WorkspaceInspectorContext,
} from "../workspaceResource";
import {
  inspectorAdmits,
  type WorldObject,
  type WorldObjectNode,
} from "./worldObject";
import type { ChatFocusIntent } from "../chatFocus";
import type { Pane, Workspace } from "../types";
import type { WorldRuntimeConnection } from "./runtimeStore";

/** One independently navigable Inspector backed by the shared app runtime. */
export type WorldInspectorConversation = {
  nodeId: string;
  connectionId: string;
  runtimeGeneration: number;
  resourceIdentity: string;
  workspaceId: string;
  tabId?: string;
  paneId?: string;
  terminalId?: string;
  agentSessionFingerprint?: string;
  /** Per-window opening intent; an explicit view choice cancels it. */
  awaitChatSession?: boolean;
  label: string;
  hostLabel: string;
  spaceLabel: string;
  context: WorkspaceInspectorContext;
  availableViews: InspectorView[];
  view: InspectorView;
  dock: InspectorDock;
  expanded: boolean;
  size: number;
  /** A focused list must start after this admission before absence can retire it. */
  focusedListAdmissionAt?: number;
  /** Local UI intent, never an observed session or persisted preference. */
  chatFocusIntent?: ChatFocusIntent | null;
  /** Local activation failure, never an observed World fact. */
  focusError?: string;
  /** Admission precedes native focus; an earlier focused list cannot prove absence. */
  focusPending?: boolean;
  /** One local file navigation, consumed after this qualified Inspector admits resources. */
  fileIntent?: SourceFileLink;
};

export type WorldFloatingTerminal = {
  nodeId: string;
  connectionId: string;
  runtimeGeneration: number;
  paneId: string;
  terminalId: string;
  label: string;
  hostLabel: string;
  spaceLabel: string;
};

export type WorldTerminalPresentation = Pick<
  WorldInspectorConversation,
  | "nodeId"
  | "connectionId"
  | "runtimeGeneration"
  | "workspaceId"
  | "paneId"
  | "terminalId"
  | "label"
  | "hostLabel"
  | "spaceLabel"
> & {
  paneId: string;
  tabId: string;
  terminalId: string;
  portal: Element | null;
  endpointReadiness?: boolean;
  autoFocus?: boolean;
  /** Source terminals stay attached independently of the visible split pane. */
  retainedPanes?: readonly { paneId: string; terminalId: string }[];
  presentationKind?: "spaces";
  onFocusPane?: (paneId: string) => void;
};

/** A terminal's qualified place, reading its room name from World. */
export function terminalPlace(
  connectionId: string,
  runtimeGeneration: number,
  workspace: Pick<Workspace, "workspace_id" | "name">,
  pane: Pick<Pane, "pane_id" | "terminal_id" | "tab_id">,
) {
  return {
    nodeId: JSON.stringify([connectionId, "pane", pane.pane_id]),
    connectionId,
    runtimeGeneration,
    workspaceId: workspace.workspace_id,
    tabId: pane.tab_id,
    paneId: pane.pane_id,
    terminalId: pane.terminal_id,
    hostLabel: connectionId,
    spaceLabel: workspace.name ?? "",
  };
}

export function worldInspectorWindowId(
  inspector: Pick<
    WorldInspectorConversation,
    "connectionId" | "runtimeGeneration" | "workspaceId" | "tabId" | "nodeId"
  >,
) {
  return JSON.stringify([
    inspector.connectionId,
    inspector.runtimeGeneration,
    inspector.workspaceId,
    inspector.tabId ?? inspector.nodeId,
  ]);
}

/**
 * Whether an Inspector window's terminal takes the keyboard: the active
 * window's, once its pane's focus is admitted, and only when it shows
 * Terminal by choice. A window opened for Chat shows Terminal while it waits
 * for the conversation; there the keyboard stays with the window, so Escape
 * closes it rather than reaching the agent (port-65, item 2).
 */
export function worldTerminalTakesFocus(
  conversation: Pick<
    WorldInspectorConversation,
    | "connectionId"
    | "runtimeGeneration"
    | "workspaceId"
    | "tabId"
    | "nodeId"
    | "focusPending"
    | "awaitChatSession"
  >,
  activeWindowId: string | null,
) {
  return (
    activeWindowId === worldInspectorWindowId(conversation) &&
    !conversation.focusPending &&
    conversation.awaitChatSession !== true
  );
}

export function worldInspectorWindowIdForNode(node: WorldObjectNode) {
  return worldInspectorWindowId({
    connectionId: node.connectionId,
    runtimeGeneration: node.generation,
    workspaceId: "workspaceId" in node ? node.workspaceId : node.nativeId,
    ...(node.kind === "agent" || node.kind === "terminal"
      ? { tabId: node.tabId }
      : {}),
    nodeId: node.id,
  });
}

export function upsertWorldInspectorConversation(
  current: readonly WorldInspectorConversation[],
  next: WorldInspectorConversation,
) {
  const retained = current.filter(
    (conversation) => !sameWorldInspector(conversation, next),
  );
  return {
    conversations: [...retained, next],
    admitted: true,
  } as const;
}

/** Reconcile against a fresh catalogue, including same-generation unavailable owners. */
export function retainWorldInspectorConversations(
  current: readonly WorldInspectorConversation[],
  lease:
    | { connectionId: string; runtimeGeneration: number }
    | readonly { connectionId: string; runtimeGeneration: number }[]
    | null,
) {
  if (!lease) return [];
  const leases = Array.isArray(lease) ? lease : [lease];
  return current.filter((conversation) =>
    leases.some(
      (owner) =>
        conversation.connectionId === owner.connectionId &&
        conversation.runtimeGeneration === owner.runtimeGeneration,
    ),
  );
}

export function sameWorldInspector(
  left: Parameters<typeof worldInspectorWindowId>[0],
  right: Parameters<typeof worldInspectorWindowId>[0],
) {
  return worldInspectorWindowId(left) === worldInspectorWindowId(right);
}

export function reconcileWorldInspectorConversation(
  current: WorldInspectorConversation,
  observed: WorldInspectorConversation,
): WorldInspectorConversation {
  const sameResource = current.resourceIdentity === observed.resourceIdentity;
  const sameWorkspace =
    current.connectionId === observed.connectionId &&
    current.runtimeGeneration === observed.runtimeGeneration &&
    current.workspaceId === observed.workspaceId;
  const samePane =
    sameWorkspace &&
    current.paneId === observed.paneId &&
    current.terminalId === observed.terminalId &&
    current.context.agent === observed.context.agent;
  const waiting = samePane && current.awaitChatSession === true;
  // An opening window keeps its view while its session first arrives in the
  // same terminal and harness; a replaced session, terminal or harness resets
  // it, however the opening wait ended.
  const sessionReplaced =
    Boolean(current.agentSessionFingerprint) &&
    current.agentSessionFingerprint !== observed.agentSessionFingerprint;
  const keepView =
    sameWorkspace &&
    observed.availableViews.includes(current.view) &&
    (current.paneId !== observed.paneId ||
      sameResource ||
      (samePane && current.awaitChatSession !== undefined && !sessionReplaced));
  const next: WorldInspectorConversation = {
    ...observed,
    view: keepView ? current.view : observed.view,
    ...(current.awaitChatSession !== undefined
      ? {
          awaitChatSession: waiting,
        }
      : {}),
    dock: current.dock,
    expanded: current.expanded,
    size: current.size,
    ...(samePane && !sessionReplaced && current.fileIntent
      ? { fileIntent: current.fileIntent }
      : {}),
    ...(samePane && !sessionReplaced && current.focusPending !== undefined
      ? { focusPending: current.focusPending }
      : {}),
    ...(samePane && current.focusError
      ? { focusError: current.focusError }
      : {}),
    ...(current.chatFocusIntent !== undefined
      ? { chatFocusIntent: current.chatFocusIntent }
      : {}),
    ...(current.focusedListAdmissionAt !== undefined
      ? { focusedListAdmissionAt: current.focusedListAdmissionAt }
      : {}),
  };
  return inspectorConversationEqual(current, next) ? current : next;
}

function inspectorConversationEqual(
  left: WorldInspectorConversation,
  right: WorldInspectorConversation,
) {
  return (
    left.nodeId === right.nodeId &&
    left.connectionId === right.connectionId &&
    left.runtimeGeneration === right.runtimeGeneration &&
    left.resourceIdentity === right.resourceIdentity &&
    left.workspaceId === right.workspaceId &&
    left.tabId === right.tabId &&
    left.paneId === right.paneId &&
    left.terminalId === right.terminalId &&
    left.agentSessionFingerprint === right.agentSessionFingerprint &&
    left.awaitChatSession === right.awaitChatSession &&
    left.fileIntent === right.fileIntent &&
    left.focusError === right.focusError &&
    left.focusPending === right.focusPending &&
    left.label === right.label &&
    left.hostLabel === right.hostLabel &&
    left.spaceLabel === right.spaceLabel &&
    left.view === right.view &&
    left.dock === right.dock &&
    left.expanded === right.expanded &&
    left.size === right.size &&
    left.chatFocusIntent === right.chatFocusIntent &&
    left.focusedListAdmissionAt === right.focusedListAdmissionAt &&
    left.availableViews.length === right.availableViews.length &&
    left.availableViews.every(
      (view, index) => view === right.availableViews[index],
    ) &&
    left.context.kind === right.context.kind &&
    left.context.label === right.context.label &&
    left.context.stateLabel === right.context.stateLabel &&
    left.context.locationLabel === right.context.locationLabel &&
    left.context.agent === right.context.agent &&
    left.context.taskSummary === right.context.taskSummary &&
    left.context.statusTone === right.context.statusTone
  );
}

export function worldInspectorForNode(
  node: WorldObjectNode,
  view: InspectorView,
  availableViews: InspectorView[],
  context: WorkspaceInspectorContext,
  preferences: { dock: InspectorDock; expanded: boolean; size: number },
): WorldInspectorConversation | null {
  if (
    node.kind === "host" ||
    !inspectorAdmits(node) ||
    !availableViews.includes(view)
  ) {
    return null;
  }
  const leaf = node.kind === "agent" || node.kind === "terminal" ? node : null;
  const resourceIdentity = leaf
    ? JSON.stringify([
        node.connectionId,
        node.generation,
        leaf.workspaceId,
        leaf.nativeId,
        leaf.terminalId,
        leaf.kind,
        leaf.kind === "agent" ? leaf.pane.agent : null,
        leaf.agentSessionIdentity ?? null,
        leaf.agentSessionFingerprint ?? null,
      ])
    : JSON.stringify([node.connectionId, node.generation, node.nativeId]);
  const awaiting =
    view === "history" &&
    leaf?.kind === "agent" &&
    availableViews.includes("terminal");
  return {
    nodeId: node.id,
    connectionId: node.connectionId,
    runtimeGeneration: node.generation,
    resourceIdentity,
    workspaceId: leaf?.workspaceId ?? node.nativeId,
    ...(leaf ? { tabId: leaf.tabId } : {}),
    ...(leaf ? { paneId: leaf.nativeId, terminalId: leaf.terminalId } : {}),
    ...(leaf?.kind === "agent" && leaf.agentSessionFingerprint
      ? { agentSessionFingerprint: leaf.agentSessionFingerprint }
      : {}),
    label: node.label,
    hostLabel: node.hostLabel,
    spaceLabel: leaf?.spaceLabel ?? node.label,
    context,
    availableViews,
    view: awaiting ? "terminal" : view,
    ...(awaiting ? { awaitChatSession: true } : {}),
    ...preferences,
  };
}

/**
 * The pane a window waiting to open on Chat watches. A herdr-core agent has
 * no Herdr session, so it is read from World's observation of its core, and
 * only while that observation is current for the window's generation; any
 * other agent is read from its Herdr session.
 */
export function chatOpeningPane(
  conversation: Pick<
    WorldInspectorConversation,
    | "connectionId"
    | "runtimeGeneration"
    | "workspaceId"
    | "tabId"
    | "paneId"
    | "terminalId"
    | "context"
  >,
  herdrPanes: readonly Pane[],
  connections: readonly WorldRuntimeConnection[],
): Pane | undefined {
  const core = connections.find(
    (connection) =>
      connection.connectionId === conversation.connectionId &&
      connection.runtime === "herdr-core",
  );
  const panes = core
    ? core.state === "ready" &&
      !core.stale &&
      core.generation === conversation.runtimeGeneration
      ? (core.snapshot?.panes ?? [])
      : []
    : herdrPanes;
  return panes.find(
    (pane) =>
      pane.workspace_id === conversation.workspaceId &&
      pane.tab_id === conversation.tabId &&
      pane.pane_id === conversation.paneId &&
      pane.terminal_id === conversation.terminalId &&
      pane.agent === conversation.context.agent,
  );
}

export function upsertWorldFloatingTerminal(
  current: readonly WorldFloatingTerminal[],
  next: WorldFloatingTerminal,
) {
  const retained = current.filter(
    (terminal) =>
      terminal.connectionId !== next.connectionId ||
      terminal.runtimeGeneration !== next.runtimeGeneration ||
      terminal.terminalId !== next.terminalId,
  );
  return { terminals: [...retained, next], admitted: true } as const;
}

export function retainWorldFloatingTerminals<
  T extends {
    connectionId: string;
    runtimeGeneration: number;
  },
>(
  current: readonly T[],
  lease: { connectionId: string; runtimeGeneration: number } | null,
) {
  if (!lease) return [];
  return current.filter(
    (conversation) =>
      conversation.connectionId === lease.connectionId &&
      conversation.runtimeGeneration === lease.runtimeGeneration,
  );
}

export function floatingTerminalForNode(
  node: WorldObjectNode,
): WorldInspectorConversation | null {
  if (
    (node.kind !== "agent" && node.kind !== "terminal") ||
    !node.capabilities.openTerminal
  ) {
    return null;
  }
  return worldInspectorForNode(
    node,
    "terminal",
    ["terminal"],
    {
      kind: node.kind,
      label: node.label,
      stateLabel: node.stateLabels[node.status] ?? node.status,
      locationLabel: `${node.spaceLabel} · ${node.hostLabel}`,
      ...(node.kind === "agent" ? { agent: node.pane.agent } : {}),
      ...(node.taskSummary ? { taskSummary: node.taskSummary } : {}),
    },
    { dock: "right", expanded: false, size: 520 },
  );
}

/**
 * The terminal a launcher started, once World shows it as a window can open
 * it: a Herdr terminal or a live herdr-core one (never actionable; World
 * watches it). A delayed receipt never retargets a replacement runtime.
 */
export function launchedWorldLeaf(
  world: Pick<WorldObject, "leaves">,
  target: {
    connectionId: string;
    runtimeGeneration: number;
    terminalId: string;
  },
) {
  return world.leaves.find(
    (leaf) =>
      inspectorAdmits(leaf) &&
      leaf.connectionId === target.connectionId &&
      leaf.generation === target.runtimeGeneration &&
      leaf.terminalId === target.terminalId,
  );
}
