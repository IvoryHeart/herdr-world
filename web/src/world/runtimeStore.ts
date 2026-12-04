import type { WorldApartmentCounts } from "../../../shared/apartmentBlocks";
import type { WorldPullRequest } from "../../../shared/worldPullRequests";
import {
  unreachedAuthority,
  type WorldHostAuthority,
} from "../../../shared/worldFacts";
import type { WorldProfiles } from "../../../shared/worldProfiles";
import {
  decodeObservationHost,
  MissingObservationBase,
  observationBase,
  sameObservationHost,
} from "./observationBase";
import type { HostGrouping } from "../../../shared/hostGrouping";
import { useSyncExternalStore } from "react";
import {
  type BridgeControlMsg,
  type BridgeHello,
  bridge,
  type ConnectionLifecycleState,
  type ConnectionStatus,
} from "../api";
import type { Pane, PaneLayout, Tab, Workspace } from "../types";
import { prepareWorldBoard } from "./board/boardModel";
import { prepareWorldOffice } from "./herdrOfficeProjection";
import {
  prepareWorldObject,
  yieldWorldTask,
  type WorldObject,
} from "./worldObject";
import { worldObjectForHosts } from "./worldFilters";
import { DEVTOOLS } from "./devtools/flag";
import { countWorldWork } from "./devtools/renderer";
import {
  inProgress,
  pendingNames,
  pendingValue,
  pendingPins,
  presentPending,
  presentPins,
  type WorldCommand,
  type WorldUiSettings,
} from "./worldReplica";
import {
  CONNECTION_STATES,
  parseConnection,
  keepPublished,
  parseWorldSnapshotResult,
  record,
  samePublished,
} from "./runtimeDecode";
import type { WorldNeedsYou } from "./worldNeedsYou";
import type { WorldPins } from "../../../shared/worldPins";
import type { WorldAppearance } from "../../../shared/worldAppearance";
import type { Relation } from "../../../shared/relations";
import type { WorldInterest } from "../../../shared/worldInterest";
import type { WorldGroups } from "../../../shared/worldGroups";

const INVALIDATION_DEBOUNCE_MS = 80;
const FALLBACK_REFRESH_MS = 15_000;
const MAX_PRIORITIES = 8;

export type WorldRuntimeStatusCounts = {
  working: number;
  idle: number;
  blocked: number;
  done: number;
  unknown: number;
};

export type WorldRuntimeWorkspaceCoverage = {
  workspaceId: string;
  tabs: number;
  panes: number;
  agentPanes: number;
  status: WorldRuntimeStatusCounts;
};

export type WorldRuntimeCoverage = {
  workspaces: number;
  tabs: number;
  panes: number;
  agentPanes: number;
  status: WorldRuntimeStatusCounts;
  byWorkspace: WorldRuntimeWorkspaceCoverage[];
};

export type WorldRuntimePriority = {
  connectionId: string;
  workspaceId: string;
  paneId?: string;
  terminalId?: string;
};

export type WorldRuntimeSnapshot = {
  workspaces: Workspace[];
  tabs: Tab[];
  panes: Pane[];
  agents: Record<string, unknown>[];
  coverage?: WorldRuntimeCoverage;
  watchAdmission?: WorldRuntimeWatchAdmission;
  /** How the host navigates, as World reads it from a Herdr TUI host. */
  navigation?: WorldRuntimeNavigation;
  /** The geometry of each published tab with more than one pane. */
  layouts?: PaneLayout[];
};

export type WorldRuntimeNavigation = {
  mode: "shared" | "browser-local";
  tabMoveSupported: boolean;
  endpointAvailability?: unknown;
};

export type WorldRuntimeWatchAdmission = {
  revision: number;
  registered: number;
  missing: number;
  unresolved: number;
  matched: number;
  admitted: number;
  admissionFailed: number;
};

export type WorldRuntimeConnection = {
  token?: string | null;
  connectionId: string;
  label: string;
  source: string;
  /** herdr-core agents are observed only; absent means Herdr (TUI). */
  runtime?: "herdr-core";
  isDefault: boolean;
  state: ConnectionLifecycleState;
  generation: number;
  snapshotGeneration: number | null;
  stale: boolean;
  actionable: boolean;
  /**
   * What World may do on this host, as World published it
   * (shared/worldFacts.ts). This browser replaces it while its own link to
   * the host is down; views read it and never derive it.
   */
  authority?: WorldHostAuthority;
  error?: string;
  snapshotError?: string;
  snapshot: WorldRuntimeSnapshot | null;
};

export type WorldRuntimeState = {
  serviceIncarnation?: string;
  status: "idle" | "loading" | "ready" | "error";
  /** World's publication revision; only newer ones are adopted. */
  revision: number;
  observedAt: number;
  /** As published, with pending names shown (worldReplica.ts). */
  connections: WorldRuntimeConnection[];
  /** The host catalogue World publishes beside topology. */
  hosts?: Record<string, unknown>[];
  /** The settings World publishes under the same revision. */
  uiSettings?: WorldUiSettings;
  /** Commands in progress and recently settled. */
  commands?: WorldCommand[];
  /**
   * How every view groups the runtimes, derived by World under this
   * revision (shared/hostGrouping.ts); views never group on their own.
   */
  hostGrouping?: HostGrouping;
  /** Who needs you, as World derived it under this revision (worldNeedsYou.ts). */
  needsYou?: WorldNeedsYou;
  /**
   * Pinned tabs and rooms as World published them, with pending pins shown
   * (shared/worldPins.ts, worldReplica.ts).
   */
  pins?: WorldPins;
  /** Colours and looks as World resolved them (shared/worldAppearance.ts). */
  appearance?: WorldAppearance;
  /** Each agent's launch profile and the Town master (shared/worldProfiles.ts). */
  profiles?: WorldProfiles;
  /** Which terminals know each other, as World derived them (shared/relations.ts). */
  relations?: Relation[];
  /** Each agent's effective interest, as World derived it (shared/worldInterest.ts). */
  interest?: WorldInterest;
  /** Every group and Town's teams, as World derived them (shared/worldGroups.ts). */
  groups?: WorldGroups;
  /** Each room's pull request, as World looked it up (shared/worldPullRequests.ts). */
  pullRequests?: WorldPullRequest[];
  /** Apartments' resident counts by harness (shared/apartmentBlocks.ts). */
  apartments?: WorldApartmentCounts;
  error: string | null;
};

type WorldRuntimeClient = {
  readonly hello?: BridgeHello | null;
  connection?(
    connectionId: string,
    generation: number,
  ): { isCurrent(): boolean };
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
  /** herdr-core generations World observed ready (their Files and Git). */
  setCoreRuntimeGenerations?(
    connections: Array<{ id: string; generation: number }>,
  ): void;
  onControl(callback: (control: BridgeControlMsg) => void): () => void;
  onStatus(callback: (status: ConnectionStatus) => void): () => void;
};

const INITIAL_STATE: WorldRuntimeState = {
  status: "idle",
  revision: 0,
  observedAt: 0,
  connections: [],
  error: null,
};

/** Decode bounded owners in separate tasks; partial admission is never published. */
async function prepareWorldSnapshotResult(
  value: unknown,
  current: () => boolean,
  yieldTask: () => Promise<void> = yieldWorldTask,
  decode = parseConnection,
): Promise<Omit<WorldRuntimeState, "status" | "error"> | null> {
  const item = record(value);
  if (!item || !Array.isArray(item.connections)) return null;
  const header = parseWorldSnapshotResult({ ...item, connections: [] });
  if (!header) return null;
  const seen = new Set<string>();
  for (const value of item.connections) {
    if (!current()) return null;
    const connection = decode(value);
    if (
      decode !== parseConnection &&
      (!connection || seen.has(connection.connectionId))
    )
      throw new Error("invalid World observation catalogue");
    if (connection && !seen.has(connection.connectionId)) {
      seen.add(connection.connectionId);
      header.connections.push(connection);
    }
    await yieldTask();
  }
  return current() ? header : null;
}

export type WorldRuntimeTimers = {
  after(callback: () => void, ms: number): () => void;
  every(callback: () => void, ms: number): () => void;
};
const runtimeTimers: WorldRuntimeTimers = {
  after(callback, ms) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
  every(callback, ms) {
    const timer = setInterval(callback, ms);
    return () => clearInterval(timer);
  },
};

/**
 * What a synthetic scene publishes in World's place (scale/sceneRuntime.ts):
 * its machines, groups, colours and who needs you, as the service publishes
 * World's. The scene's topology is its connections' snapshots
 * (scale/scaleScene.ts `publishSceneSnapshot`).
 */
export type WorldScenePublication = {
  /** Its machines; a scene with none (Town's scale scene) keeps World's. */
  hosts?: Record<string, unknown>[];
  hostGrouping?: HostGrouping;
  colours: WorldAppearance["colours"];
  needsYou?: WorldNeedsYou;
};

/** A synthetic scene on this page: what it publishes, and when that changes. */
type WorldSceneSource = {
  publication(): WorldScenePublication;
  subscribe(listener: () => void): () => void;
};

const NO_TERMINALS: WorldAppearance["terminals"] = Object.freeze({});

export class WorldRuntimeStore {
  private state: WorldRuntimeState = INITIAL_STATE;
  /** The page's synthetic scene, or null: looked up when first read. */
  private scene: () => WorldSceneSource | null = () => null;
  private sceneView: {
    base: WorldRuntimeState;
    scene: WorldScenePublication;
    value: WorldRuntimeState;
  } | null = null;
  private sceneColours: {
    base: WorldAppearance["colours"] | undefined;
    scene: WorldAppearance["colours"];
    value: WorldAppearance["colours"];
  } | null = null;
  private readonly listeners = new Set<() => void>();
  private connectionHealth = new Map<
    string,
    { generation: number; state: ConnectionLifecycleState }
  >();
  private observationEpoch = 0;
  private refreshInFlight: Promise<void> | null = null;
  private refreshQueued = false;
  private invalidationTimer: (() => void) | null = null;
  private fallbackTimer: (() => void) | null = null;
  private unlistenControl: (() => void) | null = null;
  private unlistenStatus: (() => void) | null = null;
  private priorities: WorldRuntimePriority[] = [];
  private priorityVersion = 0;
  private appliedPriorityVersion = 0;
  private selectedConnectionId: string | null = null;
  private presentedSelection: () => string | null = () => null;
  private observationHello: BridgeHello | null | undefined;
  private baseRefused = false;
  private readonly viewConsumers = new Map<"town" | "board", number>();
  private viewProjection: ((world: WorldObject) => WorldObject) | null = null;
  private viewScopeVersion = 0;
  private visibleViewScope: readonly string[] | null = null;
  /** Connections exactly as World published them (observation base). */
  private published: WorldRuntimeConnection[] = [];
  /** Pins exactly as World published them (pending ones go over them). */
  private publishedPins: WorldPins | undefined;
  /**
   * This browser's commands until World publishes their outcome; `after` is
   * the first request that began once World answered the command.
   */
  private readonly local = new Map<
    string,
    {
      command: WorldCommand;
      incarnation?: string;
      after?: number;
      settled?: (outcome: WorldCommand | null) => void;
    }
  >();
  private requestSeq = 0;
  /** The newest request whose read has settled, adopted or not. */
  private settledSeq = 0;
  /** The newest publication adopted, even one that changed nothing shown. */
  private adoptedRevision = -1;

  /**
   * Hold a pending value from a command this browser sends, so every view
   * shows it until World publishes the outcome. `settled` hears the outcome,
   * or null when World no longer reports the command (it restarted).
   */
  holdPending(
    command: WorldCommand,
    settled?: (outcome: WorldCommand | null) => void,
  ) {
    this.local.set(command.id, {
      command,
      incarnation: this.state.serviceIncarnation,
      settled,
    });
    this.present();
    return {
      /** World answered: a publication that starts now carries the command. */
      answered: () => {
        const held = this.local.get(command.id);
        if (held) {
          held.after = this.requestSeq + 1;
          this.scheduleRefresh();
        }
      },
      release: () => {
        if (this.local.delete(command.id)) this.present();
      },
    };
  }

  /** The value a command in progress sets on the entity's field, if any. */
  pendingValue(entity: WorldCommand["entity"], field: WorldCommand["field"]) {
    const local = [...this.local.values()].map(({ command }) => command);
    return pendingValue(local, this.state.commands ?? [], entity, field);
  }

  private presented(
    connections: WorldRuntimeConnection[],
    commands: readonly WorldCommand[] | undefined,
  ) {
    return presentPending(
      connections,
      pendingNames(
        [...this.local.values()].map(({ command }) => command),
        commands ?? [],
      ),
    );
  }

  private presentedPins(
    connections: readonly WorldRuntimeConnection[],
    commands: readonly WorldCommand[] | undefined,
  ) {
    if (!this.publishedPins) return undefined;
    return presentPins(
      this.publishedPins,
      connections,
      pendingPins(
        [...this.local.values()].map(({ command }) => command),
        commands ?? [],
      ),
    );
  }

  private present() {
    const connections = this.presented(this.published, this.state.commands);
    const pins = this.presentedPins(this.published, this.state.commands);
    if (
      connections.length !== this.state.connections.length ||
      connections.some((c, i) => c !== this.state.connections[i]) ||
      pins !== this.state.pins
    )
      this.set({ ...this.state, connections, ...(pins ? { pins } : {}) });
  }

  /**
   * Release this browser's commands the publication settled, or that it
   * should carry and does not (settled long ago, or World restarted).
   */
  private settleLocal(
    parsed: Omit<WorldRuntimeState, "status" | "error">,
    requestSeq: number,
  ) {
    const commands = new Map((parsed.commands ?? []).map((c) => [c.id, c]));
    for (const [id, held] of this.local) {
      const published = commands.get(id);
      if (published && inProgress(published)) continue;
      const restarted =
        held.incarnation !== undefined &&
        parsed.serviceIncarnation !== undefined &&
        held.incarnation !== parsed.serviceIncarnation;
      if (
        !published &&
        !restarted &&
        (held.after === undefined || requestSeq < held.after)
      )
        continue;
      this.local.delete(id);
      held.settled?.(published ?? null);
    }
  }

  /** The same Hosts/watch/appearance projection passed to mounted views. */
  presentViewsFrom(project: (world: WorldObject) => WorldObject) {
    this.viewProjection = project;
    this.viewScopeVersion++;
    return () => {
      if (this.viewProjection !== project) return;
      this.viewProjection = null;
      this.viewScopeVersion++;
    };
  }

  retainView(view: "town" | "board") {
    this.viewConsumers.set(view, (this.viewConsumers.get(view) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.viewConsumers.set(view, (this.viewConsumers.get(view) ?? 1) - 1);
    };
  }

  private visibleConnectionIds: string[] = [];
  private openConnectionIds: string[] = [];

  setVisibleConnectionIds(ids: readonly string[]) {
    const next = [...new Set(ids)].slice(0, 128);
    if (
      this.visibleViewScope !== null &&
      JSON.stringify(next) === JSON.stringify(this.visibleConnectionIds)
    )
      return;
    this.visibleConnectionIds = next;
    this.visibleViewScope = next;
    this.viewScopeVersion++;
    if (this.refreshInFlight) this.refreshQueued = true;
    else if (this.unlistenControl) this.scheduleRefresh();
  }

  constructor(
    private readonly client: WorldRuntimeClient,
    private readonly preparationYield: (
      stage: "decode" | "object" | "office" | "board",
    ) => Promise<void> = yieldWorldTask,
    private readonly timers: WorldRuntimeTimers = runtimeTimers,
  ) {}

  /**
   * World's publication as this page shows it. While a synthetic scene shows
   * (`?scene=`), its machines, groups, colours and Needs you stand in for
   * World's, so every view reads them from this one replica; the same object
   * while neither changes.
   */
  get = (): WorldRuntimeState => {
    const scene = this.scene()?.publication();
    if (!scene) return this.state;
    const presented = this.sceneView;
    if (presented?.base === this.state && presented.scene === scene)
      return presented.value;
    const appearance = this.state.appearance;
    const value: WorldRuntimeState = {
      ...this.state,
      hosts: scene.hosts ?? this.state.hosts,
      hostGrouping: scene.hostGrouping ?? this.state.hostGrouping,
      needsYou: scene.needsYou ?? this.state.needsYou,
      appearance: {
        terminals: appearance?.terminals ?? NO_TERMINALS,
        colours: this.withSceneColours(appearance?.colours, scene.colours),
      },
    };
    this.sceneView = { base: this.state, scene, value };
    return value;
  };

  /** World's colours over the scene's rooms' own; kept while neither changes. */
  private withSceneColours(
    base: WorldAppearance["colours"] | undefined,
    scene: WorldAppearance["colours"],
  ) {
    const kept = this.sceneColours;
    if (kept && kept.base === base && kept.scene === scene) return kept.value;
    const value = { ...scene, ...base };
    this.sceneColours = { base, scene, value };
    return value;
  }

  /**
   * Let a synthetic scene publish in World's place: `source` names the
   * page's scene (null on an ordinary page), looked up when first read.
   */
  presentSceneFrom(source: () => WorldSceneSource | null) {
    this.scene = source;
    this.sceneView = null;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    const stopScene = this.scene()?.subscribe(listener);
    return () => {
      this.listeners.delete(listener);
      stopScene?.();
    };
  };

  start() {
    if (this.unlistenControl) return;
    this.unlistenControl = this.client.onControl((control) => {
      if (control.type === "world_invalidated") {
        this.observeConnectionHealth(control);
        this.scheduleRefresh();
      }
    });
    this.unlistenStatus = this.client.onStatus((status) => {
      if (status === "connected") void this.refresh();
      else if (status === "disconnected") {
        this.invalidateObservation("World service disconnected");
      }
    });
    this.fallbackTimer = this.timers.every(
      () => void this.refresh(),
      FALLBACK_REFRESH_MS,
    );
  }

  stop() {
    this.connectionHealth.clear();
    this.observationEpoch += 1;
    this.refreshQueued = false;
    this.unlistenControl?.();
    this.unlistenStatus?.();
    this.unlistenControl = null;
    this.unlistenStatus = null;
    this.invalidationTimer?.();
    this.fallbackTimer?.();
    this.invalidationTimer = null;
    this.fallbackTimer = null;
  }

  setPriorities(values: readonly WorldRuntimePriority[]): number {
    const seen = new Set<string>();
    const normalized = values.flatMap((value) => {
      if (
        !value.connectionId ||
        !value.workspaceId ||
        (value.paneId !== undefined && !value.paneId) ||
        (value.terminalId !== undefined && !value.terminalId)
      ) {
        return [];
      }
      const normalized: WorldRuntimePriority = {
        connectionId: value.connectionId,
        workspaceId: value.workspaceId,
        ...(value.paneId ? { paneId: value.paneId } : {}),
        ...(value.terminalId ? { terminalId: value.terminalId } : {}),
      };
      const key = JSON.stringify(normalized);
      if (seen.has(key)) return [];
      seen.add(key);
      return [normalized];
    });
    const next = normalized.slice(0, MAX_PRIORITIES);
    const openConnectionIds = [
      ...new Set(normalized.map((priority) => priority.connectionId)),
    ].slice(0, 128);
    if (
      JSON.stringify(next) === JSON.stringify(this.priorities) &&
      JSON.stringify(openConnectionIds) ===
        JSON.stringify(this.openConnectionIds)
    ) {
      return this.priorityVersion;
    }
    this.openConnectionIds = openConnectionIds;
    this.priorities = next;
    this.priorityVersion += 1;
    if (this.unlistenControl) this.scheduleRefresh();
    return this.priorityVersion;
  }

  /**
   * The focused host as views present it (readWorldObject's
   * selectedConnectionId). Preparation builds that variant of the World
   * object in the background, so render finds it ready instead of building
   * it synchronously.
   */
  presentSelectionFrom(read: () => string | null) {
    this.presentedSelection = read;
  }

  setSelectedConnectionId(connectionId: string | null) {
    if (this.selectedConnectionId === connectionId) return;
    this.selectedConnectionId = connectionId;
    // Scheduling preferences do not retire otherwise valid catalogue responses.
    if (this.refreshInFlight) this.refreshQueued = true;
    else if (this.unlistenControl) this.scheduleRefresh();
  }

  async ensurePriorities(values: readonly WorldRuntimePriority[]) {
    const requiredVersion = this.setPriorities(values);
    while (this.appliedPriorityVersion < requiredVersion) {
      await this.refresh();
      if (
        this.appliedPriorityVersion < requiredVersion &&
        this.state.status === "error" &&
        !this.refreshInFlight
      ) {
        throw new Error(this.state.error ?? "World snapshot refresh failed");
      }
    }
  }

  /**
   * Settles once a World read that began after this call has settled, so a
   * view that just wrote sees a publication taken after its write. Throws
   * when that read failed.
   */
  async refreshAfterNow(): Promise<void> {
    const target = this.requestSeq + 1;
    while (this.settledSeq < target) await this.refresh();
    if (this.state.status === "error")
      throw new Error(this.state.error ?? "World snapshot refresh failed");
  }

  async refresh() {
    if (this.refreshInFlight) {
      this.refreshQueued = true;
      return this.refreshInFlight;
    }
    const observationEpoch = this.observationEpoch;
    if (this.state.status === "idle") {
      this.set({ ...this.state, status: "loading", error: null });
    }
    const request = this.performRefresh(observationEpoch);
    const seq = this.requestSeq;
    this.refreshInFlight = request;
    await request;
    this.settledSeq = Math.max(this.settledSeq, seq);
    if (this.refreshInFlight !== request) return;
    this.refreshInFlight = null;
    if (this.refreshQueued) {
      this.refreshQueued = false;
      void this.refresh();
    }
  }

  private async performRefresh(observationEpoch: number) {
    const priorityVersion = this.priorityVersion;
    const priorities = this.priorities;
    try {
      const params = {
        priority_connection_ids: [
          ...new Set([
            // Open owners outrank the overview. With All hosts, promoting
            // every visible peer would erase that scheduling preference.
            ...(this.openConnectionIds.length
              ? this.openConnectionIds
              : this.visibleConnectionIds),
          ]),
        ].slice(0, 128),
        ...(this.selectedConnectionId
          ? { selected_connection_id: this.selectedConnectionId }
          : {}),
        priorities: priorities.map((priority) => ({
          connection_id: priority.connectionId,
          workspace_id: priority.workspaceId,
          ...(priority.paneId ? { pane_id: priority.paneId } : {}),
          ...(priority.terminalId ? { terminal_id: priority.terminalId } : {}),
        })),
      };
      const requestSeq = ++this.requestSeq;
      const parsed = await this.readObservation(params, observationEpoch);
      if (observationEpoch !== this.observationEpoch) return;
      if (!parsed) throw new Error("invalid World snapshot response");
      const current = () => observationEpoch === this.observationEpoch;
      const sameService =
        this.state.status === "ready" &&
        !!parsed.serviceIncarnation &&
        parsed.serviceIncarnation === this.state.serviceIncarnation;
      // One ordered publication: an older revision never replaces a newer one.
      if (sameService && parsed.revision < this.adoptedRevision) return;
      this.settleLocal(parsed, requestSeq);
      if (
        sameService &&
        parsed.connections.length === this.published.length &&
        parsed.connections.every(
          (host, i) =>
            host === this.published[i] &&
            this.withConnectionHealth(host) === host &&
            (!host.actionable ||
              !this.client.connection ||
              this.client
                .connection(host.connectionId, host.generation)
                .isCurrent()),
        )
      ) {
        this.appliedPriorityVersion = Math.max(
          this.appliedPriorityVersion,
          priorityVersion,
        );
        this.adopt({ ...parsed, connections: this.published });
        return;
      }
      // Preparation yields to input and lifecycle events. Revalidate each
      // captured owner after those boundaries without retiring healthy siblings.
      for (;;) {
        parsed.connections = parsed.connections.map((c) =>
          this.withConnectionHealth(c),
        );
        if (DEVTOOLS) countWorldWork("world.prepare");
        const selected = this.presentedSelection();
        const viewScopeVersion = this.viewScopeVersion;
        const world = await prepareWorldObject(
          this.presented(parsed.connections, parsed.commands),
          current,
          {
            selectedConnectionId: selected,
            yieldTask: () => this.preparationYield("object"),
            // Units, not slices: a construction slice also ends after 8 ms.
            onWorkSlice: DEVTOOLS
              ? (_checkpoint, units) =>
                  countWorldWork("world.build-units", units)
              : undefined,
          },
        );
        if (!world) return;
        const viewWorld =
          this.viewConsumers.get("town") || this.viewConsumers.get("board")
            ? this.viewProjection
              ? this.viewProjection(world)
              : worldObjectForHosts(world, this.visibleViewScope)
            : world;
        if (this.viewConsumers.get("town"))
          await prepareWorldOffice(
            viewWorld,
            () =>
              current() &&
              viewScopeVersion === this.viewScopeVersion &&
              !!this.viewConsumers.get("town"),
            () => this.preparationYield("office"),
          );
        else await this.preparationYield("office");
        if (this.viewConsumers.get("board"))
          await prepareWorldBoard(
            viewWorld,
            () =>
              current() &&
              viewScopeVersion === this.viewScopeVersion &&
              !!this.viewConsumers.get("board"),
            () => this.preparationYield("board"),
          );
        else await this.preparationYield("board");
        if (!current()) return;
        let changed = false;
        const connections = parsed.connections.map((connection) => {
          const observed = this.withConnectionHealth(connection);
          if (observed !== connection) {
            changed = true;
            return observed;
          }
          // A core connection has no browser runtime lease: World only
          // observes it, and its health arrives with the snapshot.
          if (
            !connection.actionable ||
            connection.runtime === "herdr-core" ||
            !this.client.connection ||
            this.client
              .connection(connection.connectionId, connection.generation)
              .isCurrent()
          )
            return connection;
          changed = true;
          return {
            ...connection,
            stale: connection.snapshot !== null,
            actionable: false,
            authority: unreachedAuthority(connection.state),
          };
        });
        // A host focused during preparation is prepared too (only its
        // host and the index are built again).
        if (
          !changed &&
          this.presentedSelection() === selected &&
          viewScopeVersion === this.viewScopeVersion
        )
          break;
        parsed.connections = connections;
      }
      this.appliedPriorityVersion = Math.max(
        this.appliedPriorityVersion,
        priorityVersion,
      );
      const retained = new Set(parsed.connections.map((c) => c.connectionId));
      for (const id of this.connectionHealth.keys())
        if (!retained.has(id)) this.connectionHealth.delete(id);
      this.adopt(parsed);
    } catch (error) {
      if (observationEpoch !== this.observationEpoch) return;
      this.markUnavailable(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /** Adopt a publication: published connections, then pending names over them. */
  private adopt(parsed: Omit<WorldRuntimeState, "status" | "error">) {
    this.published = parsed.connections;
    this.adoptedRevision = parsed.revision;
    const connections = this.presented(parsed.connections, parsed.commands);
    this.publishedPins = parsed.pins;
    let pins = this.presentedPins(parsed.connections, parsed.commands);
    // The same pins keep their object, so views reading them do not rerender.
    if (JSON.stringify(pins) === JSON.stringify(this.state.pins))
      pins = this.state.pins;
    // Unchanged derived values keep their objects (runtimeDecode.ts).
    parsed = keepPublished(this.state, { ...parsed, pins });
    // Nothing shown changed: views are not asked to render again, but the
    // replica still records the revision it now holds.
    if (
      this.state.status === "ready" &&
      this.state.serviceIncarnation === parsed.serviceIncarnation &&
      this.state.uiSettings?.revision === parsed.uiSettings?.revision &&
      connections.length === this.state.connections.length &&
      connections.every((c, i) => c === this.state.connections[i]) &&
      JSON.stringify(parsed.hosts) === JSON.stringify(this.state.hosts) &&
      samePublished(this.state, parsed) &&
      JSON.stringify(parsed.commands) === JSON.stringify(this.state.commands)
    ) {
      if (
        this.state.revision !== parsed.revision ||
        this.state.observedAt !== parsed.observedAt
      )
        this.state = {
          ...this.state,
          revision: parsed.revision,
          observedAt: parsed.observedAt,
        };
      return;
    }
    this.set({ ...parsed, connections, status: "ready", error: null });
  }

  private async readObservation(
    params: Record<string, unknown>,
    epoch: number,
  ) {
    const hello = this.client.hello;
    if (hello !== this.observationHello) {
      if (
        hello?.service_incarnation &&
        this.state.serviceIncarnation &&
        hello.service_incarnation !== this.state.serviceIncarnation
      )
        this.connectionHealth.clear();
      this.observationHello = hello;
      this.baseRefused = false;
    }
    const incarnation =
      hello?.capabilities.world_observation_v1 === true
        ? hello.service_incarnation
        : undefined;
    // The base is what World published, never this browser's pending names.
    let base =
      incarnation && !this.baseRefused
        ? observationBase(
            { ...this.state, connections: this.published },
            incarnation,
          )
        : undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: unknown;
      try {
        response = await this.client.call("world.snapshot", {
          ...params,
          ...(base ? { base } : {}),
        });
      } catch (error) {
        if (epoch !== this.observationEpoch) return null;
        if (
          !base ||
          attempt !== 0 ||
          !(error instanceof Error) ||
          !/^((invalid|unsupported) World (observation|snapshot) base|invalid World snapshot parameters)$/i.test(
            error.message,
          )
        )
          throw error;
        this.baseRefused = true;
        base = undefined;
        continue;
      }
      if (epoch !== this.observationEpoch) return null;
      if (incarnation && this.client.hello?.service_incarnation !== incarnation)
        throw new Error("World observation service incarnation mismatch");
      if (
        incarnation &&
        Array.isArray(record(response)?.connections) &&
        (record(response)!.connections as unknown[]).length > 64
      )
        throw new Error("invalid World observation catalogue");
      if (incarnation && record(response)?.service_incarnation !== incarnation)
        throw new Error("World observation service incarnation mismatch");
      try {
        return await prepareWorldSnapshotResult(
          response,
          () => epoch === this.observationEpoch,
          () => this.preparationYield("decode"),
          incarnation
            ? (row) =>
                decodeObservationHost(
                  row,
                  { ...this.state, connections: this.published },
                  incarnation,
                  base,
                  parseConnection,
                )
            : parseConnection,
        );
      } catch (error) {
        if (!(error instanceof MissingObservationBase) || attempt !== 0)
          throw error;
        base = undefined;
      }
    }
    return null;
  }

  private observeConnectionHealth(control: BridgeControlMsg) {
    const id = control.connection_id;
    const generation = control.connection_generation;
    const state = control.connection_state;
    if (
      typeof id !== "string" ||
      !id ||
      !Number.isSafeInteger(generation) ||
      generation! < 0 ||
      !state ||
      !CONNECTION_STATES.has(state)
    )
      return;
    const previous = this.connectionHealth.get(id);
    const retained = this.state.connections.find((c) => c.connectionId === id);
    if (
      generation! <
      Math.max(previous?.generation ?? -1, retained?.generation ?? -1)
    )
      return;
    this.connectionHealth.set(id, { generation: generation!, state });
    const published = this.published.map((c) => this.withConnectionHealth(c));
    if (published.some((c, index) => c !== this.published[index])) {
      this.published = published;
      this.present();
    }
  }

  private withConnectionHealth(
    connection: WorldRuntimeConnection,
  ): WorldRuntimeConnection {
    const health = this.connectionHealth.get(connection.connectionId);
    if (
      !health ||
      health.generation < connection.generation ||
      (health.generation === connection.generation &&
        health.state === connection.state &&
        (!connection.actionable || health.state === "ready"))
    )
      return connection;
    const next = {
      ...connection,
      generation: health.generation,
      state: health.state,
      stale: connection.snapshot !== null,
      actionable: false,
      authority: unreachedAuthority(health.state),
    };
    const held = this.state.connections.find(
      (c) => c.connectionId === connection.connectionId,
    );
    return held && sameObservationHost(held, next) ? held : next;
  }

  private invalidateObservation(message: string) {
    this.connectionHealth.clear();
    this.observationEpoch += 1;
    this.refreshQueued = false;
    this.markUnavailable(message);
  }

  private markUnavailable(message: string) {
    this.published = this.published.map((connection) => ({
      ...connection,
      stale: connection.stale || connection.snapshot !== null,
      actionable: false,
      authority: unreachedAuthority(connection.state),
    }));
    this.set({
      ...this.state,
      status: "error",
      error: message,
      connections: this.presented(this.published, this.state.commands),
    });
  }

  private scheduleRefresh() {
    if (this.invalidationTimer) return;
    this.invalidationTimer = this.timers.after(() => {
      this.invalidationTimer = null;
      void this.refresh();
    }, INVALIDATION_DEBOUNCE_MS);
  }

  private set(next: WorldRuntimeState) {
    this.client.setCoreRuntimeGenerations?.(
      next.connections
        .filter(
          (c) => c.runtime === "herdr-core" && c.state === "ready" && !c.stale,
        )
        .map((c) => ({ id: c.connectionId, generation: c.generation })),
    );

    this.state = next;
    for (const listener of this.listeners) listener();
  }
}

export const worldRuntimeStore = new WorldRuntimeStore(bridge);

export function useWorldRuntime(): WorldRuntimeState {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    worldRuntimeStore.get,
    worldRuntimeStore.get,
  );
}
