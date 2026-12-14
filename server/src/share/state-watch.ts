/**
 * One of a share's files as World last read it (openspec share-world, D2;
 * tasks 2.5 and 5.1): a bounded, read-only observation of each shared
 * container. World reads a container's file when its connection's generation
 * first appears, then every `SHARE_FILE_WATCH_MS` while a browser is
 * connected, at most two at a time; a snapshot never waits for a read. A
 * failed read keeps the last version, marked unavailable (stale and
 * non-actionable); a command's own write is its observation (`remember`).
 */

import type { Scheduler } from "../service/clock";
import type { ShareFileVersion, ShareHost } from "./state-file";
import type { ShareTarget } from "./target";

/**
 * How often World re-reads each file while a browser is connected.
 * @internal exported for its tests
 */
export const SHARE_FILE_WATCH_MS = 20_000;
const READS_AT_ONCE = 2;
const REASON_LIMIT = 200;

/** A published connection, as `world.snapshot` derives it. */
export type PublishedConnection = {
  connection_id: string;
  generation: number;
  stale?: boolean;
  snapshot?: { panes?: readonly Record<string, unknown>[] } | null;
};

export type ShareWatchPorts = {
  scheduler: Scheduler;
  now(): number;
  /** True while at least one browser is connected. */
  watching(): boolean;
  /** Whether a connection is a shared container. */
  shared(connectionId: string): boolean;
  /** The container's core host, or null when World cannot reach it. */
  host(connectionId: string): ShareHost | null;
  /** What World publishes changed: advance World's revision. */
  publish(): void;
};

/** A terminal the container's core shows live now. */
type LiveTerminal = { agent: boolean; cwd: string | null };
export type LiveTerminals = ReadonlyMap<string, LiveTerminal>;

/** A published file's state, as every view reads it. */
type ShareFileState = {
  state: "ready" | "reading" | "unavailable";
  as_of: number | null;
  reason?: string;
};

/** One container's file as published, or not read yet (`version` null). */
export type ShareFileAt<F> = {
  target: ShareTarget;
  version: ShareFileVersion<F> | null;
  read: ShareFileState;
};

type Entry<F> = {
  generation: number;
  version: ShareFileVersion<F> | null;
  readAt: number;
  observedAt: number | null;
  unavailable: string | null;
  shown: string | null;
};

/** The file a watch reads, and what a read settles in it. */
export type WatchedShareFile<F> = {
  /** In plain words, for "World could not read …". */
  what: string;
  /** Read the file, settling in it what this World must. */
  read(target: ShareTarget, host: ShareHost): Promise<ShareFileVersion<F>>;
  /** What views see of it: a read that changes this is published. */
  shown(target: ShareTarget, version: ShareFileVersion<F>): string;
};

/** The wait until an entry is read again; a clock set back never extends it. */
const untilNextRead = (entry: { readAt: number }, now: number) =>
  now < entry.readAt
    ? 0
    : Math.max(0, entry.readAt + SHARE_FILE_WATCH_MS - now);

/** The terminals a published connection shows live; null when it is stale. */
function liveTerminals(connection: PublishedConnection): LiveTerminals | null {
  if (connection.stale || !connection.snapshot) return null;
  return new Map(
    (connection.snapshot.panes ?? []).flatMap((pane) =>
      typeof pane.terminal_id === "string"
        ? [
            [
              pane.terminal_id,
              {
                agent: Boolean(pane.agent),
                cwd: typeof pane.cwd === "string" ? pane.cwd : null,
              },
            ] as const,
          ]
        : [],
    ),
  );
}

/** See the module note. */
export class ShareFileWatch<F> {
  private targets = new Map<string, ShareTarget>();
  private lives = new Map<string, LiveTerminals>();
  private readonly entries = new Map<string, Entry<F>>();
  private timer: { cancel(): void } | undefined;
  private running = false;
  private again = false;
  private stopped = false;

  constructor(
    private readonly ports: ShareWatchPorts,
    private readonly file: WatchedShareFile<F>,
  ) {}

  /**
   * The file of every published shared container, as last read; a new
   * generation's first read is asked for here and runs in the background.
   */
  observe(connections: readonly PublishedConnection[]): ShareFileAt<F>[] {
    const targets = new Map<string, ShareTarget>();
    this.lives = new Map();
    let fresh = false;
    for (const connection of connections) {
      const id = connection.connection_id;
      if (!connection.snapshot || !this.ports.shared(id)) continue;
      targets.set(id, { connection_id: id, generation: connection.generation });
      const live = liveTerminals(connection);
      if (live) this.lives.set(id, live);
      if (this.entries.get(id)?.generation !== connection.generation)
        fresh = true;
    }
    this.targets = targets;
    for (const id of this.entries.keys())
      if (!targets.has(id)) this.entries.delete(id);
    if (fresh) this.soon();
    return [...targets.values()].map((target) => this.at(target));
  }

  /** The terminals live in a target's core; null when that is not known. */
  live(target: ShareTarget): LiveTerminals | null {
    return this.targets.get(target.connection_id)?.generation ===
      target.generation
      ? (this.lives.get(target.connection_id) ?? null)
      : null;
  }

  /** The newest version for a target, if read on its generation. */
  current(target: ShareTarget): ShareFileVersion<F> | null {
    const entry = this.entries.get(target.connection_id);
    return entry?.generation === target.generation && !entry.unavailable
      ? entry.version
      : null;
  }

  /** A command wrote this version: it is World's observation of the file. */
  remember(target: ShareTarget, version: ShareFileVersion<F>): void {
    // A write on an older generation than the one published is not kept.
    const known = this.targets.get(target.connection_id);
    if (known && known.generation !== target.generation) return;
    const at = this.ports.now();
    this.entries.set(target.connection_id, {
      generation: target.generation,
      version,
      readAt: at,
      observedAt: at,
      unavailable: null,
      shown: this.file.shown(target, version),
    });
  }

  /** Start or stop with the browser count; a new generation reads anyway. */
  reconcile(): void {
    if (this.stopped || this.running) return;
    const delay = this.ports.watching() ? this.nextDelay() : null;
    if (delay === null) {
      this.timer?.cancel();
      this.timer = undefined;
      return;
    }
    if (!this.timer) this.schedule(delay);
  }

  stop(): void {
    this.stopped = true;
    this.timer?.cancel();
    this.timer = undefined;
  }

  private at(target: ShareTarget): ShareFileAt<F> {
    const entry = this.entries.get(target.connection_id);
    if (!entry || entry.generation !== target.generation)
      return {
        target,
        version: null,
        read: { state: "reading", as_of: null },
      };
    return {
      target,
      version: entry.version,
      read: {
        state: entry.unavailable ? "unavailable" : "ready",
        as_of: entry.observedAt,
        ...(entry.unavailable ? { reason: entry.unavailable } : {}),
      },
    };
  }

  private isDue(target: ShareTarget, now: number) {
    const entry = this.entries.get(target.connection_id);
    if (!entry || entry.generation !== target.generation) return true;
    return this.ports.watching() && untilNextRead(entry, now) === 0;
  }

  private nextDelay(): number | null {
    const now = this.ports.now();
    let delay: number | null = null;
    for (const target of this.targets.values()) {
      const entry = this.entries.get(target.connection_id);
      if (!entry || this.isDue(target, now)) return 0;
      const wait = untilNextRead(entry, now);
      delay = delay === null ? wait : Math.min(delay, wait);
    }
    return delay;
  }

  private soon() {
    if (this.stopped) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.timer?.cancel();
    this.schedule(0);
  }

  private schedule(delay: number) {
    // The callback returns the reads, so a test scheduler can await them.
    const run: () => void = () => {
      if (this.timer === timer) this.timer = undefined;
      return this.tick();
    };
    const timer = this.ports.scheduler.schedule(run, delay);
    timer.unref?.();
    this.timer = timer;
  }

  private async tick(): Promise<void> {
    if (this.stopped) return;
    this.running = true;
    let changed = false;
    try {
      const now = this.ports.now();
      const queue = [...this.targets.values()]
        .filter((target) => this.isDue(target, now))
        .values();
      const worker = async () => {
        for (const target of queue) {
          if (this.stopped) return;
          if (await this.read(target)) changed = true;
        }
      };
      await Promise.all(Array.from({ length: READS_AT_ONCE }, worker));
    } finally {
      this.running = false;
      if (changed && !this.stopped) this.ports.publish();
      if (this.again) {
        this.again = false;
        this.soon();
      } else this.reconcile();
    }
  }

  /** Read one target; true when what views see of it changed. */
  private async read(target: ShareTarget): Promise<boolean> {
    const before = this.entries.get(target.connection_id);
    const previous = before?.generation === target.generation ? before : null;
    const host = this.ports.host(target.connection_id);
    let version = previous?.version ?? null;
    let unavailable: string | null = null;
    try {
      if (!host) throw new Error("World cannot reach the shared container.");
      version = await this.file.read(target, host);
    } catch (error) {
      unavailable = `World could not read ${this.file.what}: ${
        error instanceof Error ? error.message : String(error)
      }`.slice(0, REASON_LIMIT);
    }
    if (
      this.targets.get(target.connection_id)?.generation !== target.generation
    )
      return false;
    // A command wrote while this read was under way: its version is newer.
    if (this.entries.get(target.connection_id) !== before) return false;
    const at = this.ports.now();
    const shown = version && this.file.shown(target, version);
    this.entries.set(target.connection_id, {
      generation: target.generation,
      version,
      readAt: at,
      // A failed read keeps the last version and the time it was read.
      observedAt: unavailable ? (previous?.observedAt ?? null) : at,
      unavailable,
      shown,
    });
    return (
      !previous ||
      previous.unavailable !== unavailable ||
      previous.shown !== shown
    );
  }
}
