import type { PublishedDeskColumn } from "../../../shared/deskPublication";
/** Decoding of World's published snapshot and its connections (runtimeStore.ts). */
import { parseNetworkAccess } from "../../../shared/networkAccess";
import { parseVaultStatus } from "../../../shared/worldVault";
import { parseWorldApartmentCounts } from "../../../shared/apartmentBlocks";
import {
  WORLD_ACTIONS,
  WORLD_OBJECT_KINDS,
  type WorldAction,
  type WorldHostAuthority,
} from "../../../shared/worldFacts";
import { parseWorldPullRequests } from "../../../shared/worldPullRequests";
import { parseWorldHarnesses } from "../../../shared/hostHarnesses";
import { parseTownSections } from "../../../shared/townSections";
import { parseUsagePriceStatus } from "../../../shared/usagePrices";
import { parseUsagePingStatus } from "../../../shared/usagePing";
import { parseWorldProfiles } from "../../../shared/worldProfiles";
import type { ConnectionLifecycleState } from "../api";
import type { Pane, PaneLayout, Tab, Workspace } from "../types";
import { parseHostGrouping } from "../../../shared/hostGrouping";
import { parseWorldPins } from "../../../shared/worldPins";
import {
  keepAppearance,
  parseWorldAppearance,
} from "../../../shared/worldAppearance";
import { parseRelations } from "../../../shared/relations";
import { parseWorldInterest } from "../../../shared/worldInterest";
import { parseWorldGroups } from "../../../shared/worldGroups";
import { parseWorldNeedsYou } from "./worldNeedsYou";
import { parseWorldFinished } from "./worldFinished";
import { parseWorldCommands, parseWorldUiSettings } from "./worldReplica";
import type {
  WorldRuntimeConnection,
  WorldRuntimeNavigation,
  WorldRuntimeState,
  WorldRuntimeWatchAdmission,
} from "./runtimeStore";
import type {
  WorldRuntimeCoverage,
  WorldRuntimeStatusCounts,
  WorldRuntimeWorkspaceCoverage,
} from "./runtimeCoverage";

const MAX_WORKSPACE_COVERAGE = 512;

export const CONNECTION_STATES = new Set<ConnectionLifecycleState>([
  "disconnected",
  "connecting",
  "ready",
  "reconnecting",
  "stopping",
  "error",
]);

export function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function records<T>(value: unknown): T[] {
  return Array.isArray(value)
    ? (value.filter((entry) => record(entry) !== null) as T[])
    : [];
}

function count(value: unknown): number | null {
  return Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : null;
}

function parseStatusCounts(value: unknown): WorldRuntimeStatusCounts | null {
  const item = record(value);
  if (!item) return null;
  const working = count(item.working);
  const idle = count(item.idle);
  const blocked = count(item.blocked);
  const done = count(item.done);
  const unknown = count(item.unknown);
  return working === null ||
    idle === null ||
    blocked === null ||
    done === null ||
    unknown === null
    ? null
    : { working, idle, blocked, done, unknown };
}

const AUTHORITY_STATES = new Set(["ready", "reconnecting", "offline-stale"]);
const ACTIONS = new Set<string>(WORLD_ACTIONS);

/** What World published it may do on a host; undefined when malformed. */
function parseAuthority(value: unknown): WorldHostAuthority | undefined {
  const item = record(value);
  if (
    !item ||
    typeof item.state !== "string" ||
    !AUTHORITY_STATES.has(item.state) ||
    (item.view_only !== undefined && typeof item.view_only !== "string")
  )
    return undefined;
  const published = item.actions === undefined ? {} : record(item.actions);
  if (!published) return undefined;
  const actions: NonNullable<WorldHostAuthority["actions"]> = {};
  for (const kind of WORLD_OBJECT_KINDS) {
    const list = published[kind];
    if (list === undefined) continue;
    if (!Array.isArray(list)) return undefined;
    // An action this browser does not know is one it cannot offer.
    actions[kind] = list.filter(
      (action): action is WorldAction =>
        typeof action === "string" && ACTIONS.has(action),
    );
  }
  return {
    state: item.state as WorldHostAuthority["state"],
    ...(typeof item.retry_at === "number" && Number.isFinite(item.retry_at)
      ? { retry_at: item.retry_at }
      : {}),
    ...(typeof item.reason === "string" && item.reason
      ? { reason: item.reason.slice(0, 300) }
      : {}),
    ...(item.reconnect === true ? { reconnect: true as const } : {}),
    ...(typeof item.view_only === "string"
      ? { view_only: item.view_only }
      : {}),
    ...(Object.keys(actions).length ? { actions } : {}),
  };
}

function parseCoverage(value: unknown): WorldRuntimeCoverage | null {
  const item = record(value);
  if (!item || !Array.isArray(item.by_workspace)) return null;
  const workspaces = count(item.workspaces);
  const tabs = count(item.tabs);
  const panes = count(item.panes);
  const agentPanes = count(item.agent_panes);
  const status = parseStatusCounts(item.status);
  if (
    workspaces === null ||
    tabs === null ||
    panes === null ||
    agentPanes === null ||
    agentPanes > panes ||
    !status ||
    Object.values(status).reduce((total, value) => total + value, 0) !==
      agentPanes ||
    item.by_workspace.length > MAX_WORKSPACE_COVERAGE
  ) {
    return null;
  }
  const seen = new Set<string>();
  const byWorkspace: WorldRuntimeWorkspaceCoverage[] = [];
  for (const value of item.by_workspace) {
    const workspace = record(value);
    if (!workspace || typeof workspace.workspace_id !== "string") return null;
    const workspaceTabs = count(workspace.tabs);
    const workspacePanes = count(workspace.panes);
    const workspaceAgentPanes = count(workspace.agent_panes);
    const workspaceStatus = parseStatusCounts(workspace.status);
    if (
      !workspace.workspace_id ||
      seen.has(workspace.workspace_id) ||
      workspaceTabs === null ||
      workspacePanes === null ||
      workspaceAgentPanes === null ||
      workspaceAgentPanes > workspacePanes ||
      !workspaceStatus ||
      Object.values(workspaceStatus).reduce(
        (total, statusCount) => total + statusCount,
        0,
      ) !== workspaceAgentPanes
    ) {
      return null;
    }
    seen.add(workspace.workspace_id);
    byWorkspace.push({
      workspaceId: workspace.workspace_id,
      tabs: workspaceTabs,
      panes: workspacePanes,
      agentPanes: workspaceAgentPanes,
      status: workspaceStatus,
    });
  }
  const atWork = parseAtWork(item.at_work, status.working);
  if (atWork === null) return null;
  return {
    workspaces,
    tabs,
    panes,
    agentPanes,
    status,
    ...(atWork ? { atWork } : {}),
    byWorkspace,
  };
}

/**
 * A host's agents at work by harness (shared/agentStatus.ts): none when the
 * service sent none; null (the coverage is refused) when they are not counts
 * or add up to more than its working agents.
 */
function parseAtWork(
  value: unknown,
  working: number,
): Record<string, number> | undefined | null {
  if (value === undefined) return undefined;
  const item = record(value);
  if (!item) return null;
  const atWork: Record<string, number> = {};
  let total = 0;
  for (const [harness, raw] of Object.entries(item)) {
    const n = count(raw);
    if (!harness || n === null) return null;
    total += n;
    if (n) atWork[harness] = n;
  }
  return total > working ? null : atWork;
}

function parseWatchAdmission(
  value: unknown,
): WorldRuntimeWatchAdmission | null {
  const item = record(value);
  if (!item) return null;
  const revision = count(item.revision);
  const registered = count(item.registered);
  const missing = count(item.missing);
  const unresolved = count(item.unresolved);
  const matched = count(item.matched);
  const admitted = count(item.admitted);
  const admissionFailed = count(item.admission_failed);
  if (
    revision === null ||
    registered === null ||
    missing === null ||
    unresolved === null ||
    matched === null ||
    admitted === null ||
    admissionFailed === null ||
    registered !== missing + unresolved + matched ||
    matched !== admitted + admissionFailed
  )
    return null;
  return {
    revision,
    registered,
    missing,
    unresolved,
    matched,
    admitted,
    admissionFailed,
  };
}

/** Navigation and split geometry World publishes for a Herdr TUI host. */
function parseHostFacts(snapshot: Record<string, unknown>): {
  navigation?: WorldRuntimeNavigation;
  layouts?: PaneLayout[];
} {
  const navigation = record(snapshot.navigation);
  const layouts = records<PaneLayout>(snapshot.layouts).filter(
    (layout) =>
      typeof layout.tab_id === "string" &&
      typeof layout.workspace_id === "string" &&
      Array.isArray(layout.panes) &&
      Array.isArray(layout.splits) &&
      !!record(layout.area),
  );
  return {
    ...(navigation
      ? {
          navigation: {
            mode:
              navigation.mode === "browser-local" ? "browser-local" : "shared",
            tabMoveSupported: navigation.tab_move_supported === true,
            ...(navigation.endpoint_availability !== undefined
              ? { endpointAvailability: navigation.endpoint_availability }
              : {}),
          },
        }
      : {}),
    ...(layouts.length ? { layouts } : {}),
  };
}

export function parseConnection(value: unknown): WorldRuntimeConnection | null {
  const item = record(value);
  if (
    !item ||
    typeof item.connection_id !== "string" ||
    item.connection_id.length === 0 ||
    typeof item.label !== "string" ||
    typeof item.source !== "string" ||
    typeof item.is_default !== "boolean" ||
    typeof item.state !== "string" ||
    !CONNECTION_STATES.has(item.state as ConnectionLifecycleState) ||
    !Number.isSafeInteger(item.generation) ||
    (item.generation as number) < 0 ||
    (item.snapshot_generation !== null &&
      (!Number.isSafeInteger(item.snapshot_generation) ||
        (item.snapshot_generation as number) < 0)) ||
    typeof item.stale !== "boolean" ||
    typeof item.actionable !== "boolean"
  ) {
    return null;
  }
  const rawSnapshot = item.snapshot === null ? null : record(item.snapshot);
  if (item.snapshot !== null && !rawSnapshot) return null;
  const coverage = rawSnapshot ? parseCoverage(rawSnapshot.coverage) : null;
  const watchAdmission =
    rawSnapshot?.watch_admission === undefined
      ? undefined
      : parseWatchAdmission(rawSnapshot.watch_admission);
  if (rawSnapshot && !coverage) return null;
  if (rawSnapshot?.watch_admission !== undefined && !watchAdmission)
    return null;
  const error = record(item.error)?.message;
  const authority = parseAuthority(item.authority);
  return {
    connectionId: item.connection_id,
    label: item.label,
    source: item.source,
    ...(item.runtime === "herdr-core"
      ? { runtime: "herdr-core" as const }
      : {}),
    isDefault: item.is_default,
    state: item.state as ConnectionLifecycleState,
    generation: item.generation as number,
    snapshotGeneration: item.snapshot_generation as number | null,
    stale: item.stale,
    actionable: item.actionable,
    ...(authority ? { authority } : {}),
    ...(item.agents_reading === true ? { agentsReading: true as const } : {}),
    ...(Array.isArray(item.desk_columns)
      ? {
          deskColumns: Object.fromEntries(
            records<PublishedDeskColumn>(item.desk_columns)
              .filter(
                (row) =>
                  row.connection_id === item.connection_id &&
                  row.connection_generation === item.snapshot_generation &&
                  typeof row.pane_id === "string" &&
                  ["needs", "review", "working", "quiet"].includes(
                    row.column,
                  ) &&
                  Number.isSafeInteger(row.order) &&
                  row.order >= 0 &&
                  typeof row.reviewed === "boolean" &&
                  (row.since === null || Number.isFinite(row.since)) &&
                  typeof row.handoff_id === "string",
              )
              .map((row) => [row.pane_id, row]),
          ),
        }
      : {}),
    ...(typeof error === "string" ? { error } : {}),
    ...(typeof item.snapshot_error === "string"
      ? { snapshotError: item.snapshot_error }
      : {}),
    snapshot: rawSnapshot
      ? {
          workspaces: records<Workspace>(rawSnapshot.workspaces),
          tabs: records<Tab>(rawSnapshot.tabs),
          panes: records<Pane>(rawSnapshot.panes),
          agents: records<Record<string, unknown>>(rawSnapshot.agents),
          coverage: coverage!,
          ...(watchAdmission ? { watchAdmission } : {}),
          ...parseHostFacts(rawSnapshot),
        }
      : null,
  };
}

/** World's published snapshot as the replica holds it; null if malformed. */
export function parseWorldSnapshotResult(
  value: unknown,
): Omit<WorldRuntimeState, "status" | "error"> | null {
  const item = record(value);
  if (
    !item ||
    !Number.isSafeInteger(item.revision) ||
    (item.revision as number) < 0 ||
    typeof item.observed_at !== "number" ||
    !Number.isFinite(item.observed_at) ||
    !Array.isArray(item.connections)
  ) {
    return null;
  }
  const seen = new Set<string>();
  const connections: WorldRuntimeConnection[] = [];
  // The same-origin service has already bounded the managed catalogue. A
  // renderer cap here would discard selection and descendant information.
  for (const value of item.connections) {
    const connection = parseConnection(value);
    if (!connection || seen.has(connection.connectionId)) continue;
    seen.add(connection.connectionId);
    connections.push(connection);
  }
  const uiSettings = parseWorldUiSettings(item.ui_settings);
  const hostGrouping = parseHostGrouping(item.host_grouping);
  const needsYou = parseWorldNeedsYou(item.needs_you);
  const finished = parseWorldFinished(item.finished);
  const pins = parseWorldPins(item.pins);
  const appearance = parseWorldAppearance(item.appearance);
  const profiles = parseWorldProfiles(item.profiles);
  const relations = parseRelations(item.relations);
  const interest = parseWorldInterest(item.interest);
  const groups = parseWorldGroups(item.groups);
  const pullRequests = parseWorldPullRequests(item.pull_requests);
  const apartments = parseWorldApartmentCounts(item.apartments);
  const harnesses = parseWorldHarnesses(item.harnesses);
  const sections = parseTownSections(item.sections);
  const usagePrices = parseUsagePriceStatus(item.usage_prices);
  const usagePing = parseUsagePingStatus(item.usage_ping);
  // Kept as published; Chat checks each record when it reads them
  // (agentShares.ts), so first paint carries no share parser.
  const shares = Array.isArray(item.shares) ? item.shares : undefined;
  const networkAccess = parseNetworkAccess(item.network_access);
  const vault = parseVaultStatus(item.vault);
  return {
    ...(typeof item.service_incarnation === "string"
      ? { serviceIncarnation: item.service_incarnation }
      : {}),
    revision: item.revision as number,
    observedAt: item.observed_at,
    connections,
    ...(Array.isArray(item.hosts)
      ? {
          hosts: item.hosts.flatMap((host) => {
            const value = record(host);
            return value ? [value] : [];
          }),
        }
      : {}),
    ...(uiSettings ? { uiSettings } : {}),
    ...(hostGrouping ? { hostGrouping } : {}),
    ...(needsYou ? { needsYou } : {}),
    ...(finished ? { finished } : {}),
    ...(pins ? { pins } : {}),
    ...(appearance ? { appearance } : {}),
    ...(profiles ? { profiles } : {}),
    ...(relations ? { relations } : {}),
    ...(interest ? { interest } : {}),
    ...(groups ? { groups } : {}),
    ...(pullRequests ? { pullRequests } : {}),
    ...(apartments ? { apartments } : {}),
    ...(harnesses ? { harnesses } : {}),
    ...(sections ? { sections } : {}),
    ...(shares ? { shares } : {}),
    ...(networkAccess ? { networkAccess } : {}),
    ...(vault ? { vault } : {}),
    ...(usagePrices ? { usagePrices } : {}),
    ...(usagePing ? { usagePing } : {}),
    commands: parseWorldCommands(item.commands),
  };
}

type Published = Omit<WorldRuntimeState, "status" | "error">;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The next publication with the objects of World's derived values it shares
 * with the one the replica holds, so views reading an unchanged value do not
 * render again.
 */
export function keepPublished(
  before: Partial<Published>,
  next: Published,
): Published {
  const keep = <
    K extends
      | "hostGrouping"
      | "needsYou"
      | "finished"
      | "relations"
      | "interest"
      | "groups"
      | "profiles"
      | "pullRequests"
      | "apartments"
      | "harnesses"
      | "sections"
      | "shares"
      | "networkAccess"
      | "vault"
      | "usagePrices"
      | "usagePing",
  >(
    key: K,
  ) => (next[key] && same(next[key], before[key]) ? before[key] : next[key]);
  return {
    ...next,
    hostGrouping: keep("hostGrouping"),
    needsYou: keep("needsYou"),
    finished: keep("finished"),
    relations: keep("relations"),
    interest: keep("interest"),
    groups: keep("groups"),
    profiles: keep("profiles"),
    pullRequests: keep("pullRequests"),
    apartments: keep("apartments"),
    harnesses: keep("harnesses"),
    sections: keep("sections"),
    shares: keep("shares"),
    networkAccess: keep("networkAccess"),
    vault: keep("vault"),
    usagePrices: keep("usagePrices"),
    usagePing: keep("usagePing"),
    appearance: keepAppearance(before.appearance, next.appearance),
  };
}

/** Whether every value World derived is the one the replica holds. */
export const samePublished = (before: Partial<Published>, next: Published) =>
  next.hostGrouping === before.hostGrouping &&
  next.needsYou === before.needsYou &&
  next.finished === before.finished &&
  next.pins === before.pins &&
  next.appearance === before.appearance &&
  next.relations === before.relations &&
  next.interest === before.interest &&
  next.groups === before.groups &&
  next.profiles === before.profiles &&
  next.pullRequests === before.pullRequests &&
  next.apartments === before.apartments &&
  next.harnesses === before.harnesses &&
  next.shares === before.shares &&
  next.networkAccess === before.networkAccess &&
  next.vault === before.vault &&
  next.usagePrices === before.usagePrices &&
  next.usagePing === before.usagePing &&
  next.sections === before.sections;
