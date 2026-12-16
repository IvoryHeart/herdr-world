import { useEffect, useState } from "react";
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
  parseContainerEngine,
} from "../../shared/containerEngine";
import { bridge, type ConnectionLifecycleState } from "./api";

/** One terminal as a herdr-core connection last observed it. */
export type CoreObservedTerminal = {
  address: string;
  name: string | null;
  state: string;
  status: string | null;
  program: string | null;
  remote: boolean;
};

export type CoreObservation = {
  state: "live" | "stale";
  reason: string | null;
  core: { id: string; name: string; version: string; pid: number } | null;
  observed_ms: number;
  terminals: CoreObservedTerminal[];
  counts: { live: number; finished: number; remote: number };
  unknown_events: string[];
  /**
   * Core reports that its programs end when the account's last login
   * closes (systemd lingering is off), with the account to fix; null when
   * kept running or unknown.
   */
  stops_at_logout: { linger_user: string | null } | null;
};

/** What every herdr-core connection shows, wherever its core runs. */
type CoreConnectionCommon = {
  id: string;
  label: string;
  runtime: "herdr-core";
  state: ConnectionLifecycleState;
  generation: number;
  error?: { message: string };
  core_session: string;
  core_state_dir: string;
  auto_connect: boolean;
  read_only: boolean;
  observation: CoreObservation | null;
};

/** A herdr-core connection on this computer or an SSH host. */
export type HostCoreConnectionSummary = CoreConnectionCommon & {
  type: "local" | "ssh";
  ssh_destination?: string;
  remote_platform?: "windows";
};

/**
 * A herdr-core connection inside a shared container (openspec share-world).
 * It has no SSH fields: World reaches it through the engine, and only the
 * containers verbs start or destroy it.
 */
export type ContainerCoreConnectionSummary = CoreConnectionCommon & {
  type: "container";
  container_engine: ContainerEngineId;
  share_id: string;
  /** Whether this World started it, or another person shares it. */
  share_role: "owner" | "recipient";
};

/** A herdr-core connection: kept apart from Herdr (TUI) connections. */
export type CoreConnectionSummary =
  | HostCoreConnectionSummary
  | ContainerCoreConnectionSummary;

const STATES: readonly ConnectionLifecycleState[] = [
  "disconnected",
  "connecting",
  "ready",
  "reconnecting",
  "stopping",
  "error",
];

function isLifecycleState(value: string): value is ConnectionLifecycleState {
  return STATES.some((state) => state === value);
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseObservation(value: unknown): CoreObservation | null {
  if (!record(value)) return null;
  if (
    (value.state !== "live" && value.state !== "stale") ||
    !Array.isArray(value.terminals) ||
    !record(value.counts)
  )
    return null;
  const core = record(value.core) ? value.core : null;
  return {
    state: value.state,
    reason: typeof value.reason === "string" ? value.reason : null,
    core:
      core &&
      typeof core.id === "string" &&
      typeof core.name === "string" &&
      typeof core.version === "string" &&
      typeof core.pid === "number"
        ? {
            id: core.id,
            name: core.name,
            version: core.version,
            pid: core.pid,
          }
        : null,
    observed_ms: typeof value.observed_ms === "number" ? value.observed_ms : 0,
    terminals: value.terminals.flatMap((item) =>
      record(item) && typeof item.address === "string"
        ? [
            {
              address: item.address,
              name: typeof item.name === "string" ? item.name : null,
              state: typeof item.state === "string" ? item.state : "live",
              status: typeof item.status === "string" ? item.status : null,
              program: typeof item.program === "string" ? item.program : null,
              remote: item.remote === true,
            },
          ]
        : [],
    ),
    counts: {
      live: Number(value.counts.live) || 0,
      finished: Number(value.counts.finished) || 0,
      remote: Number(value.counts.remote) || 0,
    },
    unknown_events: Array.isArray(value.unknown_events)
      ? value.unknown_events.filter((e): e is string => typeof e === "string")
      : [],
    stops_at_logout: record(value.stops_at_logout)
      ? {
          linger_user:
            typeof value.stops_at_logout.linger_user === "string" &&
            value.stops_at_logout.linger_user.length > 0
              ? value.stops_at_logout.linger_user
              : null,
        }
      : null,
  };
}

/** Parses the `core_connections` catalogue field; invalid items are dropped. */
export function parseCoreConnections(value: unknown): CoreConnectionSummary[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const connection = parseCoreConnection(item);
    return connection ? [connection] : [];
  });
}

function parseCoreConnection(item: unknown): CoreConnectionSummary | null {
  const common = parseCommon(item);
  if (!common || !record(item)) return null;
  if (item.type === "container") {
    const engine = parseContainerEngine(item.container_engine);
    return engine && typeof item.share_id === "string"
      ? {
          ...common,
          type: "container",
          container_engine: engine,
          share_id: item.share_id,
          share_role: item.share_role === "recipient" ? "recipient" : "owner",
        }
      : null;
  }
  if (item.type !== "local" && item.type !== "ssh") return null;
  return {
    ...common,
    type: item.type,
    ...(typeof item.ssh_destination === "string"
      ? { ssh_destination: item.ssh_destination }
      : {}),
    ...(item.type === "ssh" && item.remote_platform === "windows"
      ? { remote_platform: "windows" as const }
      : {}),
  };
}

/** The fields every core connection row has, or null when the row is invalid. */
function parseCommon(item: unknown): CoreConnectionCommon | null {
  if (
    !record(item) ||
    item.runtime !== "herdr-core" ||
    typeof item.id !== "string" ||
    typeof item.label !== "string" ||
    typeof item.state !== "string" ||
    !isLifecycleState(item.state) ||
    typeof item.core_session !== "string" ||
    typeof item.core_state_dir !== "string"
  )
    return null;
  return {
    id: item.id,
    label: item.label,
    runtime: "herdr-core",
    state: item.state,
    generation: Number(item.generation) || 0,
    ...(record(item.error) && typeof item.error.message === "string"
      ? { error: { message: item.error.message } }
      : {}),
    core_session: item.core_session,
    core_state_dir: item.core_state_dir,
    auto_connect: item.auto_connect === true,
    read_only: item.read_only === true,
    observation: parseObservation(item.observation),
  };
}

/** Where a core runs, in one phrase. */
export function coreConnectionPlace(connection: CoreConnectionSummary): string {
  if (connection.type === "container")
    return `${CONTAINER_ENGINE_LABELS[connection.container_engine]} container · share ${connection.share_id}`;
  if (connection.type === "ssh")
    return `${connection.ssh_destination}${
      connection.remote_platform === "windows" ? " (Windows)" : ""
    }`;
  return "this computer";
}

/** One plain status line for a core connection. */
export function coreConnectionStatus(
  connection: CoreConnectionSummary,
): string {
  const observed = connection.observation;
  const count = (n: number) => `${n} live terminal${n === 1 ? "" : "s"}`;
  if (connection.state === "ready" && observed?.state === "live") {
    const version = observed.core?.version
      ? `herdr-core ${observed.core.version}`
      : "herdr-core";
    const logout = observed.stops_at_logout ? " · stops at logout" : "";
    return `Connected · ${version} · ${count(observed.counts.live)}${logout}`;
  }
  // Why is said under it: the sharer, a key or the direct connection, never a core to start.
  if (
    connection.type === "container" &&
    connection.share_role === "recipient" &&
    connection.error &&
    connection.state !== "disconnected"
  )
    return "Not open to you now";
  if (observed?.state === "stale" && connection.state !== "disconnected")
    return `Stale · last saw ${count(observed.counts.live)} · retrying`;
  if (connection.state === "reconnecting" || connection.state === "connecting")
    return "Not running · retrying";
  if (connection.state === "error") return "Error";
  return "Disconnected";
}

/**
 * The one command that keeps a host's programs running after logout, quoted
 * the way herdr-core's own warning quotes it.
 */
export function lingerCommand(user: string | null): string {
  const name =
    user === null
      ? "<user>"
      : /^[A-Za-z0-9_.-]+$/.test(user)
        ? user
        : `'${user.replace(/'/g, "'\\''")}'`;
  return `sudo loginctl enable-linger -- ${name}`;
}

export function coreTerminalLabel(terminal: CoreObservedTerminal): string {
  const who = terminal.name ?? terminal.program ?? "terminal";
  const status = terminal.status ? ` · ${terminal.status}` : "";
  const ended = terminal.state === "live" ? "" : " · ended";
  return `${terminal.address} ${who}${status}${ended}`;
}

export type CoreProfileDraft = {
  id: string;
  label: string;
  where: "local" | "ssh" | "windows";
  sshDestination: string;
  session: string;
  stateDir: string;
  autoConnect: boolean;
};

/** The server validates again; this catches mistakes before a round trip. */
export function coreProfilePayload(draft: CoreProfileDraft) {
  const id = draft.id.trim();
  const label = draft.label.trim();
  const session = draft.session.trim() || "default";
  const stateDir = draft.stateDir.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(id) || id.length > 128)
    throw new Error(
      "ID must start with a letter or number and use only letters, numbers, dot, colon, underscore, or hyphen.",
    );
  if (!label) throw new Error("Name is required.");
  if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/.test(session))
    throw new Error("Session must be a herdr-core session name.");
  const windows = draft.where === "windows";
  if (windows) {
    if (stateDir && !/^[A-Za-z]:\\/.test(stateDir))
      throw new Error("State directory must be an absolute Windows path.");
  } else if (stateDir && !stateDir.startsWith("/"))
    throw new Error("State directory must be an absolute path.");
  if (draft.where !== "local" && !draft.sshDestination.trim())
    throw new Error("SSH destination is required.");
  return {
    id,
    label,
    type: draft.where === "local" ? ("local" as const) : ("ssh" as const),
    runtime: "herdr-core" as const,
    ...(draft.where !== "local"
      ? { ssh_destination: draft.sshDestination.trim() }
      : {}),
    ...(windows ? { remote_platform: "windows" as const } : {}),
    core_session: session,
    core_state_dir: stateDir,
    auto_connect: draft.autoConnect,
  };
}

/**
 * herdr-core connections for the open Connections dialog: read from
 * `connections.list` and again whenever the service says connections changed.
 * Herdr views never receive them.
 */
export function useCoreConnections(): CoreConnectionSummary[] {
  const [connections, setConnections] = useState<CoreConnectionSummary[]>([]);
  useEffect(() => {
    let live = true;
    let request = 0;
    const refresh = () => {
      const seq = ++request;
      bridge
        .call("connections.list")
        .then((result: { core_connections?: unknown } | null) => {
          if (live && seq === request)
            setConnections(parseCoreConnections(result?.core_connections));
        })
        .catch(() => undefined);
    };
    refresh();
    const stop = bridge.onControl((control) => {
      if (control.type === "world_connections_changed") refresh();
    });
    return () => {
      live = false;
      stop();
    };
  }, []);
  return connections;
}
