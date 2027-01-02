import type { WorldApartmentCounts } from "../../../shared/apartmentBlocks";
import type { ConnectionId, ConnectionStatus } from "../connections/types";
import type { HostGrouping } from "../../../shared/hostGrouping";
import type { WorldHost } from "../../../shared/hosts";

import type { WorldAgentStatus } from "../../../shared/agentStatus";
import type { WorldNeedsYou } from "../../../shared/needsYou";
import type { WorldFinished } from "../../../shared/worldFinished";
import type { Relation } from "../../../shared/relations";
import type { WorldGroups } from "../../../shared/worldGroups";
import type { WorldInterest } from "../../../shared/worldInterest";
import type { WorldPins } from "../../../shared/worldPins";
import type { WorldAppearance } from "../../../shared/worldAppearance";
import type { WorldProfiles } from "../../../shared/worldProfiles";
import type { WorldHostAuthority } from "../../../shared/worldFacts";
import type { WorldPullRequest } from "../../../shared/worldPullRequests";
import type { WorldHostHarnesses } from "../../../shared/hostHarnesses";
import type { TownSection } from "../../../shared/townSections";

export type WorldAgentStatusCounts = Record<WorldAgentStatus, number>;

export type WorldSnapshotPriority = {
  connection_id: string;
  workspace_id: string;
  pane_id?: string;
  terminal_id?: string;
};

export type WorldWorkspaceCoverage = {
  workspace_id: string;
  tabs: number;
  panes: number;
  agent_panes: number;
  status: WorldAgentStatusCounts;
};

export type WorldSnapshotCoverage = {
  workspaces: number;
  tabs: number;
  panes: number;
  agent_panes: number;
  status: WorldAgentStatusCounts;
  /**
   * Its agents at work by harness: published `working`, counted by their
   * `agent_label` fact (shared/agentStatus.ts `publishedAtWork`). Every
   * read sets it; a snapshot without it has none at work.
   */
  at_work?: Record<string, number>;
  by_workspace: WorldWorkspaceCoverage[];
};

/**
 * How a host's views navigate it, as its runtime reports (Herdr TUI only):
 * shared focus or each browser's own, whether tabs move between rooms, and
 * which terminal endpoints the host advertises.
 */
export type WorldHostNavigation = {
  mode: "shared" | "browser-local";
  tab_move_supported: boolean;
  endpoint_availability?: unknown;
};

/** Facts a host read adds beside its four lists (`HostReader`). */
export type WorldHostFacts = {
  navigation?: WorldHostNavigation;
  /** `pane.layout` of each split tab and each room's active tab. */
  layouts?: Record<string, unknown>[];
};

export type RuntimeLease<Runtime> = {
  connectionId: ConnectionId;
  generation: number;
  runtime: Runtime;
  isCurrent(): boolean;
};

/** Workspaces, tabs, panes and agents as listed, then the host's own facts. */
export type RawHostSnapshot = readonly [
  unknown,
  unknown,
  unknown,
  unknown,
  WorldHostFacts?,
];

/** Service cache entry, including the read fence used for reuse. */
export type CachedSnapshot = {
  generation: number;
  snapshot: WorldSnapshot;
  rawDigest: string;
  priorityKey: string;
  watchRevision: number;
  freshUntil: number;
  dirty: boolean;
  /** Every room the admitted read returned, before any view bound. */
  rooms: readonly Record<string, unknown>[];
  /** The admitted read this entry holds, its host epoch and raw result. */
  readNumber: number;
  epoch: number;
  raw: RawHostSnapshot;
};

/**
 * Reads one host. `previous` is this generation's newest admitted read when
 * no change event arrived since (only activity), so a reader may reuse facts
 * such as split geometry that only change with an event.
 */
export type HostReader<Runtime> = (
  lease: RuntimeLease<Runtime>,
  previous: RawHostSnapshot | null,
) => Promise<RawHostSnapshot>;

export type WorldSnapshot = {
  workspaces: Record<string, unknown>[];
  tabs: Record<string, unknown>[];
  panes: Record<string, unknown>[];
  agents: Record<string, unknown>[];
  coverage: WorldSnapshotCoverage;
  watch_admission: WorldWatchAdmission;
  /** Present when the host read reports it (Herdr TUI). */
  navigation?: WorldHostNavigation;
  /** Geometry of each published split tab and each room's active tab. */
  layouts?: Record<string, unknown>[];
};

export type WorldWatchAdmission = {
  revision: number;
  registered: number;
  missing: number;
  unresolved: number;
  matched: number;
  admitted: number;
  admission_failed: number;
};

export type WorldConnectionSnapshot = {
  desk_columns?: import("../../../shared/deskPublication").PublishedDeskColumn[];
  pane_actions?: Record<
    string,
    import("../../../shared/elements/actions").ElementAction[]
  >;
  connection_id: string;
  label: string;
  source: string;
  /** Present only for herdr-core: its agents are observed, not controlled. */
  runtime?: "herdr-core";
  is_default: boolean;
  state: ConnectionStatus["state"];
  generation: number;
  snapshot_generation: number | null;
  stale: boolean;
  actionable: boolean;
  error?: { message: string };
  /** Epoch ms of the next automatic attempt, while reconnecting (#1869). */
  retry_at?: number;
  snapshot_error?: string;
  snapshot: WorldSnapshot | null;
  /** What World may do on this host, as published (shared/worldFacts.ts). */
  authority?: WorldHostAuthority;
  /**
   * World is still recording the agents its read saw here: their IDs and
   * conversations follow in the next revision (#1928).
   */
  agents_reading?: true;
};

/**
 * One World agent (openspec world-agent-identity): its store-issued ID,
 * derived state, observed labels, conversation and seat. Ended agents stay
 * in the store and are not published.
 */
export type WorldAgentEntry = {
  actions?: import("../../../shared/elements/actions").ElementAction[];
  desk?: import("../../../shared/deskPublication").PublishedDeskColumn;
  harness_folder?: string | null;
  agent_id: string;
  state: "live" | "away" | "unresolved" | "ended";
  harness: string;
  folder: string | null;
  /**
   * The name a rename command stored, else the seat pane's one name while
   * live (shared/worldNames.ts).
   */
  name: string | null;
  /** The runtime's own name, when it still differs from the stored one. */
  runtime_name?: string | null;
  conversation: {
    /**
     * `empty`: a verified source names it but the harness saved no turn yet;
     * `unknown` carries its reason (world-agent-identity 2.3).
     */
    state: "known" | "empty" | "unknown" | "conflict";
    /** `<harness>/<conversation ID>`. */
    item: string | null;
    /** Who named the live agent's conversation: the runtime's report or `process`. */
    source?: string;
    /** Why World cannot tell the conversation. */
    reason?: string;
    /** `conflict` between sources: what each one names. */
    sources?: { source: string; item: string }[];
  };
  /**
   * "Same agent as …?": the one away agent that ran this live agent's
   * conversation. Only the user's choice binds it (world-agent-identity 9.1).
   */
  offer?: { agent_id: string; name: string | null };
  seat: {
    connection_id: string;
    terminal_id: string;
    pane_id?: string;
    tab_id?: string;
    workspace_id?: string;
  } | null;
};

export type WorldSnapshotResult = {
  board?: Pick<
    import("./board-types").BoardDocument,
    "revision" | "layout" | "notes" | "strings" | "shapes" | "elements"
  >;
  revision: number;
  observed_at: number;
  connections: WorldConnectionSnapshot[];
  /** World's agents under this revision; terminal rows carry `agent_id`. */
  agents?: WorldAgentEntry[];
  /** Host catalogue; runtime topology remains indexed by immutable connection_id. */
  hosts?: WorldHostSnapshot[];
  /** How every view groups the runtimes, derived under this revision. */
  host_grouping?: HostGrouping;
  /** Who needs you under this revision (shared/needsYou.ts). */
  needs_you?: WorldNeedsYou;
  /** The finished agents not yet reviewed (shared/worldFinished.ts). */
  finished?: WorldFinished;
  /**
   * World's own settings (settings.json `ui`) with their commit order, among
   * them the agent order (shared/worldAgentOrder.ts).
   */
  ui_settings?: { ui?: Record<string, unknown>; revision?: number };
  /** Each pinned tab and room under this revision (shared/worldPins.ts). */
  pins?: WorldPins;
  /** Each colour and agent look under this revision (shared/worldAppearance.ts). */
  appearance?: WorldAppearance;
  /** Each agent's launch profile and the Town master (shared/worldProfiles.ts). */
  profiles?: WorldProfiles;
  /** Which terminals know each other under this revision (shared/relations.ts). */
  relations?: Relation[];
  /** Each agent's effective interest under this revision (shared/worldInterest.ts). */
  /** World's groups and teams (shared/worldGroups.ts). */
  groups?: WorldGroups;
  interest?: WorldInterest;
  /** Each room's pull request under this revision (shared/worldPullRequests.ts). */
  pull_requests?: WorldPullRequest[];
  /** Apartments' resident counts by harness (shared/apartmentBlocks.ts). */
  apartments?: WorldApartmentCounts;
  /** Each host's harnesses: skills and MCP servers (shared/hostHarnesses.ts). */
  harnesses?: WorldHostHarnesses[];
  /** Each per-host building's section per host (shared/townSections.ts). */
  sections?: TownSection[];
};

export type WorldHostSnapshot = Omit<WorldHost, "runtimes"> & {
  runtimes: (WorldHost["runtimes"][number] & {
    snapshot_generation: number | null;
    stale: boolean;
    actionable: boolean;
  })[];
};

/** World's own published values beside topology, under the same revision. */
export type WorldPublished = Record<string, unknown>;

/**
 * World's own values: read after the revision is taken, so a reply's values
 * are at least that new. `derive` adds, with no await, what follows from the
 * values and connections that one reply carries, so they match exactly.
 */
export type WorldPublication = {
  values(): Promise<WorldPublished> | WorldPublished;
  derive?(
    published: WorldPublished,
    connections: readonly WorldConnectionSnapshot[],
  ): WorldPublished;
  /**
   * The reply's connections as published: the same ones, with terminal rows
   * attributed (`agent_id`). Copies; cached snapshots are never changed.
   */
  attribute?(connections: readonly WorldConnectionSnapshot[]): {
    agents: WorldAgentEntry[];
    connections: WorldConnectionSnapshot[];
  };
};

/**
 * An admitted read: it began at the host's current epoch, on the current
 * generation, after every read already applied. Commands settle only here.
 */
export type AdmittedRead = {
  connectionId: string;
  generation: number;
  /** The host epoch the read began in (its invalidation version). */
  epoch: number;
  rooms: readonly Record<string, unknown>[];
  /** The read's tab rows, as the runtime listed them. */
  tabs: readonly Record<string, unknown>[];
  /** The read's pane rows (a herdr-core tab's pin is on its terminals). */
  panes: readonly Record<string, unknown>[];
  snapshot?: WorldSnapshot;
};
