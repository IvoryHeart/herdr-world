import { isLocalCoreAddress } from "./coreAddress";
import { agentActivityAt, agentListRecord, agentTitle } from "./agentMetadata";
import type { WorldAgentStatus } from "./agentStatus";
import { withoutTitleSpinner } from "./titleActivity";
import { runtimeDescriptor, runtimeHas } from "./runtimeAbilities";
import { sha256 } from "./worldDigest";
import { boundedCodePointPrefix, boundedOptionalText } from "./worldNames";

/**
 * The facts every view shows of a room, a terminal and a host (openspec
 * world-one-object 14.1). The service derives them once per read and
 * publishes them in `world.snapshot`: `name` on each workspace row, `facts`
 * on each pane row (after its `name`, shared/worldNames.ts) and `authority`
 * on each connection. Town, Desk, Board, Spaces and the Inspector read them
 * (web/src/world/worldObject.ts) and never derive one themselves.
 */
type Row = Record<string, unknown>;

/** What World publishes of one terminal beside its name and status. */
export type WorldLeafFacts = {
  kind: "agent" | "terminal";
  /** Its title: an agent's name and harness ("reviewer · claude"), else its name. */
  title: string;
  agent_label?: string;
  harness_folder?: { key: string; label: string };
  agent_name?: string;
  /** The harness title for its thread, from the terminal title. */
  terminal_title?: string;
  model_label?: string;
  /** Its task summary, admitted only for the session that wrote it. */
  task_summary?: string;
  session_identity?: string;
  session_fingerprint?: string;
  last_activity_at?: number;
  state_labels?: Partial<Record<WorldAgentStatus, string>>;
  /** A herdr-core terminal's address, which World's Inspector watches. */
  watch_address?: string;
  screen?: { pane: string; occupant: string };
  state_reason?: string;
  linked_desk?: { connection_id: string; terminal_id: string };
  action_refusal?: string;
};

export type WorldActionCapabilities = {
  activateHost: boolean;
  openTerminal: boolean;
  openSpaces: boolean;
  files: boolean;
  changes: boolean;
  agentHistory: boolean;
  roomMutation: boolean;
  launcher: boolean;
};

export type WorldObjectKind = "host" | "space" | "agent" | "terminal";

export type WorldAction = keyof WorldActionCapabilities;

export const WORLD_ACTIONS: readonly WorldAction[] = [
  "activateHost",
  "openTerminal",
  "openSpaces",
  "files",
  "changes",
  "agentHistory",
  "roomMutation",
  "launcher",
];

export const WORLD_OBJECT_KINDS: readonly WorldObjectKind[] = [
  "host",
  "space",
  "agent",
  "terminal",
];

/**
 * What World may do on a host, as World published it: whether it is ready,
 * why its live nodes are view-only (herdr-core) and the actions each kind
 * allows. A kind left out allows none, so a host that is not ready
 * publishes only its state. Which host a browser focuses is that browser's
 * own; a ready host is "active" there and "ready-inactive" elsewhere.
 */
export type WorldHostAuthority = {
  state: "ready" | "reconnecting" | "offline-stale";
  /**
   * While reconnecting: when World tries again by itself (epoch ms). Absent
   * while an attempt is under way (openspec host-connection-state).
   */
  retry_at?: number;
  /** Why the host is not ready, in the connection's own words. */
  reason?: string;
  /** The host is saved on World and Reconnect can try it at once. */
  reconnect?: true;
  view_only?: string;
  actions?: Partial<Record<WorldObjectKind, WorldAction[]>>;
};

/**
 * The one reason every view-only control shows.
 * @internal Views read it from World's published authority; tests name it.
 */
export const CORE_VIEW_ONLY_REASON = "World can't mark core work reviewed yet";

const TASK_SUMMARY_TOKEN = "task_summary";
const TASK_SUMMARY_SESSION_TOKEN = "task_summary_session";
const STATUSES = ["working", "idle", "blocked", "done", "unknown"] as const;

/** Text trimmed and bounded to 100 code points, else the fallback. */
export function boundedLabel(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim();
  return normalized ? boundedCodePointPrefix(normalized, 100) : fallback;
}

/**
 * A harness thread title, without spinners or a repeat of the harness.
 * @internal Views read it from World's published facts; tests name the rule.
 */
export function agentThreadTitle(
  value: unknown,
  agent: unknown,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = withoutTitleSpinner(value)
    .replace(/^[\s·*•]+/u, "")
    .split(" | ")[0]
    ?.trim();
  if (!cleaned) return undefined;
  if (
    typeof agent === "string" &&
    cleaned.toLowerCase() === agent.toLowerCase()
  )
    return undefined;
  return boundedCodePointPrefix(cleaned, 120);
}

/** A room's name: its label, else Herdr's number, else (herdr-core) "Room". */
function roomName(workspace: object): string {
  const row = workspace as Row;
  return boundedLabel(
    row.label,
    typeof row.number === "number" ? `Space ${row.number}` : "Room",
  );
}

type AgentSession = {
  source: string;
  agent: string;
  kind: string;
  value: string;
};

function agentSession(value: unknown): AgentSession | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const session = value as Row;
  if (
    typeof session.source !== "string" ||
    typeof session.agent !== "string" ||
    typeof session.kind !== "string" ||
    typeof session.value !== "string" ||
    !session.source ||
    !session.agent ||
    !session.kind ||
    !session.value
  )
    return null;
  return {
    source: session.source,
    agent: session.agent,
    kind: session.kind,
    value: session.value,
  };
}

const sameSession = (left: AgentSession, right: AgentSession) =>
  left.source === right.source &&
  left.agent === right.agent &&
  left.kind === right.kind &&
  left.value === right.value;

export function taskSummarySessionFingerprint(session: AgentSession) {
  return sha256(
    JSON.stringify([
      session.source,
      session.agent,
      session.kind,
      session.value,
    ]),
  );
}

/** The pane's captured session, unless the agent list names another. */
function admittedSession(pane: Row, metadata: Row | null) {
  const current = agentSession(pane.agent_session);
  if (!current) return null;
  const observed = metadata?.agent_session;
  if (observed === undefined) return current;
  const listed = agentSession(observed);
  return listed && sameSession(current, listed) ? current : null;
}

function sessionIdentity(metadata: Row | null) {
  const value = metadata?.agent_session;
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const session = value as Row;
  const agent = boundedOptionalText(session.agent, 100);
  const kind = boundedOptionalText(session.kind, 100);
  const identity = boundedOptionalText(session.value, 512);
  if (!agent && !kind && !identity) return undefined;
  return JSON.stringify([agent ?? null, kind ?? null, identity ?? null]);
}

/** A task summary from Herdr tokens, admitted only for its own session. */
function tokenTaskSummary(pane: Row, metadata: Row | null) {
  const tokens = pane.tokens;
  if (!tokens || typeof tokens !== "object" || Array.isArray(tokens))
    return undefined;
  const summary = (tokens as Row)[TASK_SUMMARY_TOKEN];
  const fingerprint = (tokens as Row)[TASK_SUMMARY_SESSION_TOKEN];
  if (typeof summary !== "string" || typeof fingerprint !== "string")
    return undefined;
  if (!/^[a-f0-9]{64}$/u.test(fingerprint)) return undefined;
  const session = admittedSession(pane, metadata);
  if (!session || fingerprint !== taskSummarySessionFingerprint(session))
    return undefined;
  return boundedOptionalText(summary, 160);
}

function stateLabels(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const result: Partial<Record<WorldAgentStatus, string>> = {};
  for (const key of STATUSES) {
    const label = boundedOptionalText((value as Row)[key], 96);
    if (label) result[key] = label;
  }
  return Object.keys(result).length ? result : undefined;
}

const defined = <T extends Row>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as T;

function agentLabelOf(pane: Row, metadata: Row | null) {
  return boundedOptionalText(
    pane.display_agent ?? metadata?.display_agent ?? pane.agent,
    100,
  );
}

/**
 * An agent pane's harness as World publishes it (its `agent_label` fact),
 * for the service's per-harness counts (shared/agentStatus.ts).
 */
export function leafAgentLabel(row: object, agents: readonly object[]) {
  const pane = row as Row;
  return agentLabelOf(pane, agentListRecord(agents as Row[], pane as never));
}

/**
 * One terminal's facts. `pane` carries its published name
 * (shared/worldNames.ts); `agents` is the host's agent list.
 * @internal withFacts applies it; exported for its unit test.
 */
export function leafFacts(
  row: object,
  agents: readonly object[],
): WorldLeafFacts {
  const pane = row as Row;
  const name = typeof pane.name === "string" ? pane.name : "";
  const watch_address =
    typeof pane.pane_id === "string" && isLocalCoreAddress(pane.pane_id)
      ? pane.pane_id
      : undefined;
  const resource = pane.screen_resource as
    | { pane?: unknown; occupant?: unknown }
    | undefined;
  const screen =
    resource &&
    typeof resource.pane === "string" &&
    typeof resource.occupant === "string"
      ? { pane: resource.pane, occupant: resource.occupant }
      : undefined;
  const state_reason =
    typeof pane.state_reason === "string" ? pane.state_reason : undefined;
  const link = pane.linked_desk as WorldLeafFacts["linked_desk"];
  const linked_desk =
    link &&
    typeof link.connection_id === "string" &&
    typeof link.terminal_id === "string"
      ? link
      : undefined;
  const action_refusal = linked_desk
    ? "Watching only; open the linked agent desk"
    : undefined;
  if (typeof pane.agent !== "string" || !pane.agent.trim())
    return defined({
      kind: "terminal",
      title: name,
      watch_address,
      screen,
      state_reason,
      linked_desk,
      action_refusal,
    });
  const metadata = agentListRecord(agents as Row[], pane as never);
  const agent_label = agentLabelOf(pane, metadata);
  const session = admittedSession(pane, metadata);
  const activity = agentActivityAt(pane, metadata);
  return defined({
    kind: "agent",
    title: agentTitle(name, agent_label),
    agent_label,
    agent_name: boundedOptionalText(metadata?.name, 100),
    terminal_title: agentThreadTitle(
      metadata?.terminal_title_stripped ?? metadata?.terminal_title,
      pane.agent,
    ),
    model_label: boundedOptionalText(
      pane.model_name ?? pane.model ?? metadata?.model_name ?? metadata?.model,
      100,
    ),
    task_summary:
      tokenTaskSummary(pane, metadata) ??
      boundedOptionalText(pane.task_summary ?? metadata?.task_summary, 160),
    session_identity: sessionIdentity(metadata),
    session_fingerprint: session
      ? taskSummarySessionFingerprint(session)
      : undefined,
    last_activity_at: activity ?? undefined,
    state_labels: stateLabels(pane.state_labels ?? metadata?.state_labels),
    watch_address,
    screen,
    state_reason,
  });
}

/**
 * A host's rows with their facts: every workspace gains `name`, every pane
 * `facts`. Panes must already carry their names (shared/worldNames.ts). The
 * rows are copies; the runtime's fields are unchanged.
 */
export function withFacts<
  Snapshot extends { workspaces: Row[]; panes: Row[]; agents: Row[] },
>(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    workspaces: snapshot.workspaces.map((workspace) => ({
      ...workspace,
      name: roomName(workspace),
    })),
    panes: snapshot.panes.map((pane) => ({
      ...pane,
      facts: leafFacts(pane, snapshot.agents),
    })),
  };
}

function allowed(
  kind: WorldObjectKind,
  ready: boolean,
  viewOnly: boolean,
): WorldActionCapabilities {
  const operational = ready && !viewOnly;
  const leaf = kind === "agent" || kind === "terminal";
  const space = kind === "space";
  return {
    // A ready host can be focused; the browser focusing it already cannot.
    activateHost: operational,
    openTerminal: operational && leaf,
    openSpaces: operational && (leaf || space),
    // A live herdr-core node's Files and Changes come from World's own host
    // helpers, so they open even though its terminal and chat cannot.
    files: ready && (leaf || space),
    changes: ready && (leaf || space),
    agentHistory: operational && kind === "agent",
    roomMutation: operational && space,
    launcher: operational && space,
  };
}

/** The lifecycle fields of a connection World publishes. */
export type HostLifecycle = {
  support?: import("./runtimeAbilities").RuntimeDescriptor;
  state: string;
  actionable: boolean;
  stale: boolean;
  generation: number;
  snapshot_generation: number | null;
  runtime?: string;
  retry_at?: number;
  error?: { message: string };
  /** Why World's last read of a connected host failed (#1919). */
  snapshot_error?: unknown;
};

/** What World may do on a host now, from its connection's lifecycle. */
export function hostAuthority(host: HostLifecycle): WorldHostAuthority {
  const ready =
    host.state === "ready" &&
    host.actionable &&
    !host.stale &&
    host.snapshot_generation === host.generation;
  const state = ready
    ? "ready"
    : host.state === "connecting" ||
        host.state === "reconnecting" ||
        host.state === "stopping"
      ? "reconnecting"
      : "offline-stale";
  // herdr-core: World starts, places and ends terminals there (coreControl),
  // while Chat uses its own core send route, without TUI authority.
  const viewOnly =
    ready && !runtimeHas(host.support ?? host.runtime, "focusedTopology");
  if (!ready) {
    // One published connection state for every view (#1869): when World
    // tries again, why it is down, and that Reconnect can try it now.
    // A connected runtime whose read failed says so too (#1919).
    const reason =
      host.error?.message.trim() ||
      (typeof host.snapshot_error === "string" && host.state === "ready"
        ? `World could not read it: ${host.snapshot_error.trim()}`
        : undefined);
    return {
      state,
      ...(state === "reconnecting" && host.retry_at !== undefined
        ? { retry_at: host.retry_at }
        : {}),
      ...(reason ? { reason } : {}),
      reconnect: true,
    };
  }
  const actions: Partial<Record<WorldObjectKind, WorldAction[]>> = {};
  for (const kind of WORLD_OBJECT_KINDS) {
    const capabilities = allowed(kind, ready, viewOnly);
    if (!runtimeHas(host.support ?? host.runtime, "hostFiles")) {
      capabilities.files = false;
      capabilities.changes = false;
    }
    const list = WORLD_ACTIONS.filter((action) => capabilities[action]);
    if (list.length) actions[kind] = list;
  }
  return {
    state,
    ...(viewOnly
      ? {
          view_only:
            runtimeDescriptor(host.support ?? host.runtime)?.watchingOnly ??
            CORE_VIEW_ONLY_REASON,
        }
      : {}),
    actions,
  };
}

const NO_ACTIONS = Object.freeze(
  Object.fromEntries(WORLD_ACTIONS.map((action) => [action, false])),
) as WorldActionCapabilities;

/** The actions World published for a kind, as each node's capabilities. */
export function publishedCapabilities(
  authority: WorldHostAuthority,
  kind: WorldObjectKind,
): WorldActionCapabilities {
  const list = authority.actions?.[kind];
  if (!list?.length) return NO_ACTIONS;
  const capabilities = { ...NO_ACTIONS };
  for (const action of list) capabilities[action] = true;
  return capabilities;
}

/**
 * A host this browser cannot reach now (its own link is down or replaced):
 * nothing is actionable here until World publishes the host again.
 */
export function unreachedAuthority(state: string): WorldHostAuthority {
  // This browser cannot reach World, so it cannot ask World to reconnect.
  return {
    state:
      state === "connecting" || state === "reconnecting" || state === "stopping"
        ? "reconnecting"
        : "offline-stale",
  };
}
