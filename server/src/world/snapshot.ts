import { publishedViewFacts } from "./snapshot-view-facts";
import { RevisionWaiters } from "./revision-wait";
import { withFolderLabels } from "./harness-folders";
import { groupHostSnapshots } from "./host-snapshots";
import { HostInvalidations } from "./snapshot-invalidation";
import type {
  CachedSnapshot,
  HostReader,
  RawHostSnapshot,
  RuntimeLease,
  WorldSnapshotPriority,
  WorldSnapshot,
  WorldConnectionSnapshot,
  WorldSnapshotResult,
  WorldPublished,
  WorldPublication,
} from "./snapshot-types";
export type {
  WorldSnapshotPriority,
  WorldWorkspaceCoverage,
  WorldSnapshotCoverage,
  WorldSnapshot,
  WorldWatchAdmission,
  WorldConnectionSnapshot,
  WorldSnapshotResult,
  WorldHostSnapshot,
} from "./snapshot-types";
import { parseSnapshotParameters } from "./snapshot-parameters";
import { withFacts } from "../../../shared/worldFacts";
import type { WorldFinished } from "../../../shared/worldFinished";
import { withFinishedStatuses } from "../../../shared/worldFinished";
import { WorldObservation, parseObservationBase } from "./observation-v1";
import * as observation from "./snapshot-observers";
import { nativeId, priorityKey } from "./snapshot-identity";
import {
  fallbackConnection,
  boundedReservedRelevantRecords,
  publishedHostFacts,
  matchWatchedPanes,
  isAgentPane,
  namedRecords,
  paneParentRelevance,
  paneStatusPriority,
  rankedRelevantRecords,
  records,
  runtimeOf,
  retainedAgents,
  topologyCoverage,
} from "./snapshot-records";
import {
  readRuntimeSnapshot,
  type RuntimeReader,
} from "../adapters/runtime-ports";
import { createHash } from "node:crypto";
import { sanitizeConnectionError } from "../connections/manager";
import type {
  ConnectionId,
  RuntimeEventInvalidation,
} from "../connections/types";
import type { WorldWatchlist } from "./watchlist";
import type { WorldRuntimeStatus } from "./runtime-registry";
import type { WorldHost } from "../../../shared/hosts";
import * as timing from "../service/clock";
import { settleSnapshotObservations } from "./snapshot-deadline";
const MAX_WORKSPACES = 512;
/** Tabs one host publishes; its read publishes geometry for as many. */
export const MAX_TABS = 2_048;
const MAX_PANES = 4_096;
const MAX_CONCURRENT_CONNECTIONS = 4;
const SNAPSHOT_RESPONSE_DEADLINE_MS = 20_000;
const SNAPSHOT_FRESH_MS = 15_000;
const MAX_PRESENTED_SPACES = 128;
const MAX_PRESENTED_TABS_PER_SPACE = 8;
const MAX_PRESENTED_LEAVES_PER_SPACE = 16;

type RuntimeWithOperations = { operations: RuntimeReader };

type Registry<Runtime> = {
  list(): WorldRuntimeStatus[];
  hosts?(): WorldHost[];
  readyRuntimeLease(connectionId: ConnectionId): RuntimeLease<Runtime> | null;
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

type HostOutcome = { raw: RawHostSnapshot } | { error: string };
type HostWork<Runtime> = {
  status: WorldRuntimeStatus;
  lease: RuntimeLease<Runtime>;
  priorities: readonly WorldSnapshotPriority[];
  invalidationVersion: number;
  activityVersion: number;
  /** Order of the read's start across the service; set when it runs. */
  readNumber: number;
  selected: boolean;
  state: "queued" | "running";
  late: boolean;
  promise: Promise<HostOutcome>;
  resolve(outcome: HostOutcome): void;
};

export class WorldSnapshotService<Runtime extends RuntimeWithOperations> {
  readonly observation: WorldObservation;
  private revision = 0;
  private readonly waiters: RevisionWaiters;
  private readonly cache = new Map<string, CachedSnapshot>();
  private readonly projections = new WeakMap<
    RawHostSnapshot,
    Map<string, WorldSnapshot>
  >();
  private readonly invalidations = new HostInvalidations();
  private readonly workByConnection = new Map<string, HostWork<Runtime>>();
  private readonly queue: HostWork<Runtime>[] = [];
  private readonly lateInvalidations = new Map<string, number>();
  private active = 0;
  private activeInactive = 0;
  private enqueuing = false;
  private priorityStarts = 0;
  private priorityRotation = 0;
  private backgroundRotation = 0;
  private lateInvalidationScheduled = false;
  private readNumber = 0;
  /** Per host, the newest read applied to the cache (the epoch fence). */
  private readonly lastApplied = new Map<string, number>();
  private admittedReadHook?: (read: AdmittedRead) => boolean;
  private publication?: WorldPublication;
  private lastPriorities: readonly WorldSnapshotPriority[] = [];
  private readHost: HostReader<Runtime> = (lease) =>
    readRuntimeSnapshot(lease.runtime.operations);
  /** The admitted read each built connection shows (none: no snapshot). */
  private readonly sourceReads = new WeakMap<
    WorldConnectionSnapshot,
    number | undefined
  >();

  constructor(
    private readonly registry: Registry<Runtime>,
    private readonly now: () => number = timing.systemClock.now,
    private readonly onLateObservation?: (
      connectionId: string,
      generation: number,
    ) => void,
    private readonly responseDeadlineMs = SNAPSHOT_RESPONSE_DEADLINE_MS,
    private readonly watchlist: () => WorldWatchlist = () => ({
      revision: 0,
      records: [],
    }),
    private readonly onFreshObservation?: observation.Fresh,
    private readonly onCompleteObservation?: observation.Complete,
    incarnation?: string,
    private readonly scheduler: timing.Scheduler = timing.systemScheduler,
    private readonly taskTurn: timing.TaskTurn = timing.systemTaskTurn,
  ) {
    this.observation = new WorldObservation(incarnation);
    this.waiters = new RevisionWaiters(() => this.revision, scheduler);
  }

  /** How each host is read (default: its four lists, nothing more). */
  readWith(reader: HostReader<Runtime>) {
    this.readHost = reader;
  }

  /** World's own values beside topology (settings, commands, grouping). */
  publishWith(publication: WorldPublication) {
    this.publication = publication;
  }

  /** Called on each admitted read; true when it changed a published value. */
  onAdmittedRead(hook: (read: AdmittedRead) => boolean) {
    this.admittedReadHook = hook;
  }

  /** A published value beside topology changed: advance the revision. */
  publish(): number {
    this.revision += 1;
    this.waiters.changed();
    return this.revision;
  }

  /** Re-read expired hosts with the newest request's view priorities. */
  async reread(): Promise<void> {
    await this.snapshot({ priorities: this.lastPriorities });
  }

  /** The newest revision; it advances only when a published value changed. */
  currentRevision(): number {
    return this.revision;
  }

  /** Re-read this host next time; only a changed fact advances the revision. */
  expire(connectionId: string): void {
    const cached = this.cache.get(connectionId);
    if (cached) cached.freshUntil = 0;
  }

  /** The host's epoch: reads that began before it are never applied. */
  epoch(connectionId: string): number {
    return this.invalidations.epoch(connectionId);
  }

  /** Rooms from the newest admitted read of this generation, if any. */
  rooms(
    connectionId: string,
    generation: number,
  ): readonly Record<string, unknown>[] | null {
    const cached = this.cache.get(connectionId);
    return cached && cached.generation === generation ? cached.rooms : null;
  }

  /**
   * The newest admitted read of this generation, every tab and pane named
   * (shared/worldNames.ts) and rooms as listed; null if World has none.
   */
  topology(connectionId: string, generation: number) {
    const cached = this.cache.get(connectionId);
    if (!cached || cached.generation !== generation) return null;
    const [tabs, panes] = namedRecords(cached.raw);
    return { rooms: cached.rooms, tabs, panes };
  }

  /** Activity refreshes the cache without rejecting a read; late results only notify. */
  invalidate(
    connectionId?: string,
    kind?: RuntimeEventInvalidation | "late",
  ): number {
    this.revision += 1;
    if (connectionId && kind !== "late") {
      this.invalidations.invalidate(
        connectionId,
        kind,
        kind === "subscription-closed" || kind === "subscription-ready"
          ? this.registry.list().find(({ id }) => id === connectionId)
          : undefined,
      );
      const cached = this.cache.get(connectionId);
      if (cached) cached.dirty = true;
    }
    this.waiters.changed();
    return this.revision;
  }

  waitForRevision(after: number, ms: number, signal?: AbortSignal) {
    return this.waiters.wait(after, ms, signal);
  }

  async snapshot(params?: unknown): Promise<WorldSnapshotResult> {
    parseObservationBase(params);
    const {
      priorities: requestedPriorities,
      selectedConnectionId,
      priorityConnectionIds,
    } = parseSnapshotParameters(params);
    // The profile store bounds the managed catalogue. Preserve that complete
    // candidate set here so each view can apply its own relevance-aware bound.
    const statuses = this.registry.list();
    if (
      selectedConnectionId &&
      !statuses.some(({ id }) => id === selectedConnectionId)
    ) {
      throw new Error("unknown selected World connection");
    }
    const managedIds = new Set(statuses.map(({ id }) => id));
    const priorities = requestedPriorities.filter((priority) =>
      managedIds.has(priority.connection_id),
    );
    this.lastPriorities = priorities;
    const priorityIds = new Set([
      ...priorityConnectionIds.filter((id) => managedIds.has(id)),
      ...(selectedConnectionId ? [selectedConnectionId] : []),
      ...priorities.map((priority) => priority.connection_id),
    ]);
    for (const cachedId of this.cache.keys()) {
      if (!managedIds.has(cachedId)) this.cache.delete(cachedId);
    }
    this.invalidations.prune(statuses);
    for (const appliedId of this.lastApplied.keys()) {
      if (!managedIds.has(appliedId)) this.lastApplied.delete(appliedId);
    }
    const rotate = (group: typeof statuses, cursor: number) => {
      const offset = group.length ? cursor % group.length : 0;
      return [...group.slice(offset), ...group.slice(0, offset)];
    };
    const hinted = priorityIds.size > 0;
    const ordered = [
      ...rotate(
        statuses.filter((status) => priorityIds.has(status.id)),
        hinted ? this.priorityRotation : 0,
      ),
      ...rotate(
        statuses.filter((status) => !priorityIds.has(status.id)),
        hinted ? this.backgroundRotation : 0,
      ),
    ];
    const work = new Map<string, HostWork<Runtime> | null>();
    const completed = new Map<string, WorldConnectionSnapshot>();
    let scheduledNewWork = false;
    this.enqueuing = true;
    try {
      for (const status of ordered) {
        const fresh = this.freshCachedConnection(status, priorities);
        if (fresh) {
          completed.set(status.id, fresh);
          work.set(status.id, null);
          continue;
        }
        const previous = this.workByConnection.get(status.id);
        const observation = this.workFor(
          status,
          priorities,
          priorityIds.has(status.id),
        );
        if (observation && observation !== previous) scheduledNewWork = true;
        work.set(status.id, observation);
      }
    } finally {
      this.enqueuing = false;
      this.drain();
    }
    // Coalesced and cached requests do not consume another fair scheduling turn.
    if (hinted && scheduledNewWork) {
      this.priorityRotation++;
      this.backgroundRotation++;
    }

    let accepting = true;
    const observations = statuses.map(async (status) => {
      if (completed.has(status.id)) return;
      const hostWork = work.get(status.id);
      const connection = hostWork
        ? await this.observe(status, hostWork, priorities)
        : this.fallback(status);
      if (accepting) completed.set(status.id, connection);
    });
    await settleSnapshotObservations(
      observations,
      this.scheduler,
      this.responseDeadlineMs,
      () => {
        accepting = false;
      },
    );
    const gathered = statuses.map((status) => {
      const connection = completed.get(status.id);
      if (connection) return connection;
      const hostWork = work.get(status.id);
      if (hostWork) hostWork.late = true;
      return this.fallback(status, "observation deadline exceeded");
    });
    // Read own values after taking the revision, then join the newest host
    // observations without another await. Every value is at least that new;
    // a newer response must never regress a value a browser already adopted.
    let revision = this.revision;
    let published: WorldPublished = {};
    for (let attempt = 0; this.publication; attempt++) {
      revision = this.revision;
      published = await this.publication.values();
      if (this.revision === revision || attempt >= 3) break;
    }
    const newest = this.newest(gathered, priorities);
    const attributed = this.publication?.attribute?.(newest);
    const { desk_columns: columns, ...derived } =
      this.publication?.derive?.(published, newest) ?? {};
    const inventory = derived?.harnesses ?? published.harnesses;
    // A finished, unreviewed agent is `done` (shared/worldFinished.ts).
    const connections = withFinishedStatuses(
      withFolderLabels(
        attributed?.connections ?? newest,
        attributed?.agents,
        Array.isArray(inventory) ? inventory : undefined,
      ),
      (derived?.finished ?? published.finished) as WorldFinished | undefined,
    );
    return {
      ...published,
      ...derived,
      ...publishedViewFacts(connections, attributed?.agents, columns),
      revision,
      observed_at: this.now(),
      ...(this.registry.hosts
        ? { hosts: groupHostSnapshots(this.registry.hosts(), connections) }
        : {}),
    };
  }

  private freshCachedConnection(
    status: WorldRuntimeStatus,
    priorities: readonly WorldSnapshotPriority[],
  ): WorldConnectionSnapshot | null {
    const cached = this.cache.get(status.id);
    if (
      status.state !== "ready" ||
      this.invalidations.recovery(status) ||
      !cached ||
      cached.generation !== status.generation ||
      cached.dirty ||
      this.now() >= cached.freshUntil ||
      cached.priorityKey !== priorityKey(status.id, priorities) ||
      cached.watchRevision !== this.watchlist().revision
    ) {
      return null;
    }
    try {
      const lease = this.registry.readyRuntimeLease(status.id);
      if (
        !lease ||
        lease.generation !== status.generation ||
        !lease.isCurrent()
      ) {
        return null;
      }
    } catch {
      return null;
    }
    return this.sourced(
      {
        connection_id: status.id,
        label: status.label,
        source: status.source,
        ...runtimeOf(status),
        is_default: status.is_default,
        state: status.state,
        generation: status.generation,
        snapshot_generation: status.generation,
        stale: false,
        actionable: true,
        snapshot: cached.snapshot,
      },
      cached.readNumber,
    );
  }

  private sourced(connection: WorldConnectionSnapshot, read?: number) {
    this.sourceReads.set(connection, read);
    return connection;
  }

  /**
   * Bring each gathered connection up to its host's newest admitted read and
   * current registry state, so a reply never combines a host's older read
   * with a revision (or a settled command) that a newer read produced.
   */
  private newest(
    gathered: readonly WorldConnectionSnapshot[],
    priorities: readonly WorldSnapshotPriority[],
  ): WorldConnectionSnapshot[] {
    const statuses = new Map(
      this.registry.list().map((status) => [status.id, status]),
    );
    return gathered.flatMap((connection) => {
      const status = statuses.get(connection.connection_id);
      if (!status) return [];
      const recovery = this.invalidations.recovery(status);
      if (recovery)
        return [
          this.fallback(
            status,
            recovery.acknowledged
              ? "awaiting subscription reconciliation"
              : "event subscription closed",
          ),
        ];
      const cached = this.cache.get(status.id);
      const sameRead = this.sourceReads.get(connection) === cached?.readNumber;
      const sameStatus =
        status.generation === connection.generation &&
        status.state === connection.state &&
        status.label === connection.label;
      if (sameRead && sameStatus) return [connection];
      if (!connection.actionable)
        return [
          this.fallback(
            status,
            typeof connection.snapshot_error === "string"
              ? connection.snapshot_error
              : undefined,
          ),
        ];
      let lease: RuntimeLease<Runtime> | null;
      try {
        lease = this.registry.readyRuntimeLease(status.id);
      } catch {
        lease = null;
      }
      if (
        status.state !== "ready" ||
        !cached ||
        cached.generation !== status.generation ||
        !lease ||
        lease.generation !== status.generation ||
        !lease.isCurrent()
      )
        return [this.fallback(status, "connection changed during snapshot")];
      return [this.live(status, cached.raw, priorities, cached.readNumber)];
    });
  }

  private workFor(
    status: WorldRuntimeStatus,
    priorities: readonly WorldSnapshotPriority[],
    selected: boolean,
  ): HostWork<Runtime> | null {
    if (this.invalidations.recovery(status)?.acknowledged === false)
      return null;
    let lease: RuntimeLease<Runtime> | null;
    try {
      lease = this.registry.readyRuntimeLease(status.id);
    } catch {
      return null;
    }
    if (!lease || lease.generation !== status.generation) return null;
    const existing = this.workByConnection.get(status.id);
    if (
      existing &&
      existing.lease.generation === lease.generation &&
      existing.lease.runtime === lease.runtime &&
      existing.lease.isCurrent()
    ) {
      if (existing.state === "queued" && selected && !existing.selected) {
        existing.selected = true;
        this.drain();
      }
      return existing;
    }
    if (existing?.state === "queued") {
      const queuedIndex = this.queue.indexOf(existing);
      if (queuedIndex >= 0) this.queue.splice(queuedIndex, 1);
      existing.resolve({ error: "connection changed during snapshot" });
    }
    let resolve!: (outcome: HostOutcome) => void;
    const promise = new Promise<HostOutcome>((done) => {
      resolve = done;
    });
    const work: HostWork<Runtime> = {
      status,
      lease,
      priorities,
      invalidationVersion: this.invalidations.epoch(status.id),
      activityVersion: this.invalidations.activity(status.id),
      readNumber: 0,
      selected,
      state: "queued",
      late: false,
      promise,
      resolve,
    };
    this.workByConnection.set(status.id, work);
    this.queue.push(work);
    this.drain();
    return work;
  }

  private drain() {
    if (this.enqueuing) return;
    while (this.active < MAX_CONCURRENT_CONNECTIONS) {
      const selectedIndex = this.queue.findIndex((work) => work.selected);
      const backgroundIndex = this.queue.findIndex((work) => !work.selected);
      const backgroundAvailable =
        this.activeInactive <
        (selectedIndex >= 0 || this.active > this.activeInactive
          ? MAX_CONCURRENT_CONNECTIONS - 1
          : MAX_CONCURRENT_CONNECTIONS);
      const index =
        selectedIndex >= 0 &&
        (this.priorityStarts < 3 || backgroundIndex < 0 || !backgroundAvailable)
          ? selectedIndex
          : backgroundIndex >= 0 && backgroundAvailable
            ? backgroundIndex
            : selectedIndex;
      if (index < 0 || this.queue.length === 0) {
        return;
      }
      const [work] = this.queue.splice(index, 1);
      if (
        this.workByConnection.get(work.status.id) !== work ||
        !work.lease.isCurrent()
      ) {
        if (this.workByConnection.get(work.status.id) === work) {
          this.workByConnection.delete(work.status.id);
        }
        work.resolve({ error: "connection changed during snapshot" });
        continue;
      }
      work.state = "running";
      this.priorityStarts = work.selected ? this.priorityStarts + 1 : 0;
      this.active += 1;
      if (!work.selected) this.activeInactive += 1;
      void this.runWork(work);
    }
  }

  private async runWork(work: HostWork<Runtime>) {
    const observedAt = this.now();
    work.readNumber = ++this.readNumber;
    let outcome: HostOutcome;
    try {
      const before = this.cache.get(work.status.id);
      const raw = await this.readHost(
        work.lease,
        before?.generation === work.lease.generation &&
          before.epoch === work.invalidationVersion
          ? before.raw
          : null,
      );
      // An expired catalogue can complete every downstream read immediately.
      // Break that microtask chain before host projection/digest work so native
      // terminal input and socket replies get an ordinary event-loop turn.
      // Revalidate the lease after yielding before publishing any topology.
      await this.taskTurn();
      if (!this.current(work)) {
        outcome = { error: "connection changed during snapshot" };
      } else if (!this.admitted(work)) {
        // The epoch fence: a read that began before the host's last change,
        // or before a read already applied, never replaces what is published.
        // A fresh read follows.
        this.queueLateInvalidation(work.status.id, work.lease.generation);
        outcome = { raw };
      } else {
        this.lastApplied.set(work.status.id, work.readNumber);
        const snapshot = this.projectSnapshot(
          work.status,
          raw,
          work.priorities,
          this.watchlist(),
        );
        const rawDigest = createHash("sha256")
          .update(JSON.stringify(raw))
          .digest("hex");
        const previous = this.cache.get(work.status.id);
        const changed =
          Boolean(this.invalidations.recovery(work.status)) ||
          previous?.generation !== work.lease.generation ||
          previous.rawDigest !== rawDigest;
        const rooms = records(raw[0], "workspaces");
        this.cache.set(work.status.id, {
          generation: work.lease.generation,
          snapshot,
          rawDigest,
          priorityKey: priorityKey(work.status.id, work.priorities),
          watchRevision: this.watchlist().revision,
          freshUntil: this.now() + SNAPSHOT_FRESH_MS,
          dirty:
            this.invalidations.activity(work.status.id) !==
            work.activityVersion,
          rooms,
          readNumber: work.readNumber,
          epoch: work.invalidationVersion,
          raw,
        });
        this.invalidations.observed(work.status);
        observation.complete(
          this.onCompleteObservation,
          work.lease,
          raw[2],
          observedAt,
          raw[1],
        );
        this.onFreshObservation?.(
          work.status.id,
          work.lease.generation,
          snapshot.panes,
          observedAt,
          snapshot.agents,
          { workspaces: snapshot.workspaces, tabs: snapshot.tabs },
        );
        // A changed value, or a command settled by this read, is published
        // under a new revision even when the topology itself is unchanged.
        const settled =
          this.admittedReadHook?.({
            connectionId: work.status.id,
            generation: work.lease.generation,
            epoch: work.invalidationVersion,
            rooms,
            tabs: records(raw[1], "tabs"),
            panes: records(raw[2], "panes"),
            snapshot,
          }) === true;
        if (changed || settled) this.revision += 1;
        if (work.late && changed) {
          this.queueLateInvalidation(work.status.id, work.lease.generation);
        }
        outcome = { raw };
      }
    } catch (error) {
      outcome = { error: sanitizeConnectionError(error) };
    }
    work.resolve(outcome);
    this.active -= 1;
    if (!work.selected) this.activeInactive -= 1;
    if (this.workByConnection.get(work.status.id) === work) {
      this.workByConnection.delete(work.status.id);
    }
    this.drain();
  }

  /** The per-host epoch fence (openspec world-one-object, task 4.2). */
  private admitted(work: HostWork<Runtime>) {
    return (
      !this.wasInvalidatedSinceStart(work) &&
      work.readNumber > (this.lastApplied.get(work.status.id) ?? 0)
    );
  }

  private current(work: HostWork<Runtime>) {
    return (
      this.invalidations.recovery(work.status)?.acknowledged !== false &&
      work.lease.isCurrent() &&
      this.registry
        .list()
        .some(
          ({ id, generation, state }) =>
            id === work.status.id &&
            generation === work.lease.generation &&
            state === "ready",
        )
    );
  }

  private wasInvalidatedSinceStart(work: HostWork<Runtime>) {
    return (
      this.invalidations.epoch(work.status.id) !== work.invalidationVersion
    );
  }

  private queueLateInvalidation(connectionId: string, generation: number) {
    if (!this.onLateObservation) return;
    this.lateInvalidations.set(connectionId, generation);
    if (this.lateInvalidationScheduled) return;
    this.lateInvalidationScheduled = true;
    queueMicrotask(() => {
      this.lateInvalidationScheduled = false;
      for (const [id, observedGeneration] of this.lateInvalidations) {
        if (
          this.registry
            .list()
            .some(
              ({ id: currentId, generation: currentGeneration, state }) =>
                currentId === id &&
                currentGeneration === observedGeneration &&
                state === "ready",
            )
        ) {
          this.onLateObservation?.(id, observedGeneration);
        }
      }
      this.lateInvalidations.clear();
    });
  }

  private async observe(
    status: WorldRuntimeStatus,
    work: HostWork<Runtime>,
    priorities: readonly WorldSnapshotPriority[],
  ): Promise<WorldConnectionSnapshot> {
    const outcome = await work.promise;
    if ("error" in outcome) return this.fallback(status, outcome.error);
    if (!this.current(work)) {
      return this.fallback(status, "connection changed during snapshot");
    }
    if (
      this.wasInvalidatedSinceStart(work) ||
      this.lastApplied.get(status.id) !== work.readNumber
    ) {
      // The epoch fence kept this read out, and a fresh read follows. The
      // host is live, so World's copy stays what it was: the newest admitted
      // read of this generation, still live (quint/world-write-path.qnt
      // applyRead). Publishing the host stale here made every agent on it
      // vanish for one revision whenever a source event crossed a read.
      const cached = this.cache.get(status.id);
      if (cached?.generation !== work.lease.generation)
        return this.fallback(status, "observation changed during snapshot");
      return this.live(status, cached.raw, priorities, cached.readNumber);
    }
    return this.live(status, outcome.raw, priorities, work.readNumber);
  }

  /** A live host's row, projected from one of its admitted reads. */
  private live(
    status: WorldRuntimeStatus,
    raw: RawHostSnapshot,
    priorities: readonly WorldSnapshotPriority[],
    read: number,
  ) {
    return this.sourced(
      {
        connection_id: status.id,
        label: status.label,
        source: status.source,
        ...runtimeOf(status),
        is_default: status.is_default,
        state: status.state,
        generation: status.generation,
        snapshot_generation: status.generation,
        stale: false,
        actionable: true,
        snapshot: this.projectSnapshot(
          status,
          raw,
          priorities,
          this.watchlist(),
        ),
      },
      read,
    );
  }

  private fallback(status: WorldRuntimeStatus, snapshotError?: string) {
    const cached = this.cache.get(status.id);
    const row = fallbackConnection(status, cached, snapshotError);
    return this.sourced(row, cached?.readNumber);
  }

  private projectSnapshot(
    status: WorldRuntimeStatus,
    raw: RawHostSnapshot,
    priorities: readonly WorldSnapshotPriority[],
    watchlist: WorldWatchlist,
  ): WorldSnapshot {
    const key = JSON.stringify([
      status.id,
      status.generation,
      priorityKey(status.id, priorities),
      watchlist.revision,
    ]);
    let projections = this.projections.get(raw);
    const cached = projections?.get(key);
    if (cached) return cached;
    if (!projections) this.projections.set(raw, (projections = new Map()));
    const connectionPriorities = priorities.filter(
      ({ connection_id }) => connection_id === status.id,
    );
    const [allTabs, allPanes, allAgents, allWorkspaces] = namedRecords(raw);
    const watched = watchlist.records.filter(
      (watch) =>
        watch.connection_id === status.id &&
        watch.connection_generation === status.generation,
    );
    const {
      matchedWatchedPanes,
      watchedWorkspaceIds,
      watchedTabIds,
      missing,
      unresolved,
    } = matchWatchedPanes(watched, allWorkspaces, allTabs, allPanes);
    const matched = matchedWatchedPanes.size;
    const explicitPanes = allPanes.filter((pane) =>
      connectionPriorities.some(
        (priority) =>
          (priority.pane_id && priority.pane_id === pane.pane_id) ||
          (priority.terminal_id && priority.terminal_id === pane.terminal_id),
      ),
    );
    const priorityWorkspaceIds = new Set([
      ...connectionPriorities.map(({ workspace_id }) => workspace_id),
      ...explicitPanes.flatMap((pane) => {
        const workspaceId = nativeId(pane.workspace_id);
        return workspaceId ? [workspaceId] : [];
      }),
    ]);
    const workspaceRelevance = paneParentRelevance(allPanes, "workspace_id");
    const workspaceRelevanceTuple = (workspace: Record<string, unknown>) => {
      const workspaceId = nativeId(workspace.workspace_id);
      const relevance = workspaceId
        ? workspaceRelevance.get(workspaceId)
        : undefined;
      return [
        Number(Boolean(workspaceId && priorityWorkspaceIds.has(workspaceId))),
        Number(workspace.focused === true || relevance?.focused === true),
        Number(relevance?.attention === true),
        relevance?.agentCount ?? 0,
      ];
    };
    const workspaces = boundedReservedRelevantRecords(
      allWorkspaces,
      MAX_WORKSPACES,
      new Set(
        allWorkspaces.filter((workspace) =>
          watchedWorkspaceIds.has(String(workspace.workspace_id)),
        ),
      ),
      workspaceRelevanceTuple,
    );
    const retainedWorkspaceIds = new Set(
      workspaces.flatMap((workspace) => {
        const workspaceId = nativeId(workspace.workspace_id);
        return workspaceId ? [workspaceId] : [];
      }),
    );
    const presentedWorkspaceIds = new Set(
      rankedRelevantRecords(workspaces, workspaceRelevanceTuple)
        .slice(0, MAX_PRESENTED_SPACES)
        .flatMap((workspace) => {
          const workspaceId = nativeId(workspace.workspace_id);
          return workspaceId ? [workspaceId] : [];
        }),
    );
    const panesInRetainedWorkspaces = allPanes.filter((pane) =>
      retainedWorkspaceIds.has(String(pane.workspace_id)),
    );
    const paneIsExplicit = (pane: Record<string, unknown>) =>
      connectionPriorities.some(
        (priority) =>
          (priority.pane_id && priority.pane_id === pane.pane_id) ||
          (priority.terminal_id && priority.terminal_id === pane.terminal_id),
      );
    const paneRelevanceTuple = (pane: Record<string, unknown>) => [
      Number(matchedWatchedPanes.has(pane)),
      Number(paneIsExplicit(pane)),
      Number(pane.focused === true),
      paneStatusPriority(pane),
      Number(isAgentPane(pane)),
    ];
    const panes = boundedReservedRelevantRecords(
      panesInRetainedWorkspaces,
      MAX_PANES,
      new Set(
        panesInRetainedWorkspaces.filter((pane) =>
          matchedWatchedPanes.has(pane),
        ),
      ),
      paneRelevanceTuple,
      (pane) => nativeId(pane.workspace_id),
      presentedWorkspaceIds,
      MAX_PRESENTED_LEAVES_PER_SPACE,
    );
    const priorityTabIds = new Set(
      explicitPanes.flatMap((pane) => {
        const tabId = nativeId(pane.tab_id);
        return tabId ? [tabId] : [];
      }),
    );
    for (const workspace of workspaces) {
      const activeTabId = nativeId(workspace.active_tab_id);
      if (activeTabId) priorityTabIds.add(activeTabId);
    }
    const tabRelevance = paneParentRelevance(allPanes, "tab_id");
    const tabs = boundedReservedRelevantRecords(
      allTabs.filter((tab) =>
        retainedWorkspaceIds.has(String(tab.workspace_id)),
      ),
      MAX_TABS,
      new Set(allTabs.filter((tab) => watchedTabIds.has(String(tab.tab_id)))),
      (tab) => {
        const tabId = nativeId(tab.tab_id);
        const relevance = tabId ? tabRelevance.get(tabId) : undefined;
        return [
          Number(Boolean(tabId && priorityTabIds.has(tabId))),
          Number(tab.focused === true || relevance?.focused === true),
          Number(relevance?.attention === true),
          relevance?.agentCount ?? 0,
        ];
      },
      (tab) => nativeId(tab.workspace_id),
      presentedWorkspaceIds,
      MAX_PRESENTED_TABS_PER_SPACE,
    );
    const admitted = [...matchedWatchedPanes].filter((pane) =>
      panes.includes(pane),
    ).length;
    const snapshot: WorldSnapshot = {
      ...withFacts({ workspaces, panes, agents: allAgents }),
      tabs,
      agents: retainedAgents(allAgents, panes, connectionPriorities),
      coverage: topologyCoverage(
        allWorkspaces,
        allTabs,
        allPanes,
        workspaces,
        allAgents,
      ),
      watch_admission: {
        revision: watchlist.revision,
        registered: watched.length,
        missing,
        unresolved,
        matched,
        admitted,
        admission_failed: matched - admitted,
      },
      ...publishedHostFacts(raw[4], tabs),
    };
    // Concurrent browsers may request distinct projections of the same acquired host.
    // Bound retained projection variants even if many sockets share one read.
    if (projections.size >= 64)
      projections.delete(projections.keys().next().value!);
    projections.set(key, snapshot);
    return snapshot;
  }
}
