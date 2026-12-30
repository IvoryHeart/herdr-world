import {
  type TownSectionCounts,
  townSectionNames,
} from "../../../shared/townSections";
import { MEMORY_LIMITS } from "../../../shared/memory";
import type { Scheduler } from "../service/ports";

/**
 * How often World reads each host's Library shelves again while a browser
 * is connected (towns-per-host 2.7, 3.1): memory files change on the scale
 * of minutes, like the harnesses (harness-watch.ts).
 * @internal
 */
export const MEMORY_WATCH_MS = 5 * 60_000;
/** Reads run at most this many at a time; each lists a host's files. */
const READS_AT_ONCE = 2;

/** One host whose shelves World reads, on its own connection. */
export type MemoryTarget = { connection_id: string; generation: number };

/** What a host's shelves hold, as far as a section needs. */
export type MemoryShelves = { entries: readonly { path: string }[] };

type Entry = {
  generation: number;
  count: number | null;
  names: string[];
  /** The files counted, by path (bounded by MEMORY_LIMITS.entries). */
  files: string[];
  /** When World last tried to read this host: schedules the next read. */
  readAt: number;
  /** When the count and names shown were read (published as as_of). */
  observedAt: number;
  unavailable: string | null;
};

type PublishedConnection = {
  connection_id: string;
  generation: number;
  stale?: boolean;
  actionable?: boolean;
  snapshot: unknown;
};

/** A published connection World can read now: not a stale, cached row. */
const isLive = (connection: PublishedConnection) =>
  connection.stale !== true && connection.actionable !== false;

/** A memory file's name as search finds it: its file name. */
const shelfName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/**
 * Each connection's Library shelves for its section: World lists every
 * published connection's memory files on its own host once when its
 * generation is first live (a reconnecting host's cached row is not: its
 * read would only be refused), then every five minutes while a browser is
 * connected, and publishes the count and the files' names (kept ready for
 * search, bounded per host) as the Library's section counts. A failed read
 * keeps the last count and names, and says why the host is unavailable;
 * only a changed count, name or reason advances World's revision.
 */
export class MemoryWatch {
  private targets = new Map<string, MemoryTarget & { live: boolean }>();
  private readonly entries = new Map<string, Entry>();
  private timer: { cancel(): void } | undefined;
  private running = false;
  private again = false;
  private stopped = false;

  constructor(
    private readonly deps: {
      scheduler: Scheduler;
      now(): number;
      /** True while at least one browser is connected. */
      watching(): boolean;
      /**
       * List one host's memory files on its own connection and generation;
       * null when World has no Library (no storage).
       */
      list(target: MemoryTarget): Promise<MemoryShelves | null>;
      /** A published count, name or reason changed: advance World's revision. */
      publish(): void;
    },
  ) {}

  /** Every published connection's shelves as World last read them. */
  published(connections: readonly PublishedConnection[]): TownSectionCounts {
    const targets = new Map<string, MemoryTarget & { live: boolean }>();
    let fresh = false;
    for (const connection of connections) {
      if (!connection.snapshot) continue;
      const id = connection.connection_id;
      const live = isLive(connection);
      targets.set(id, {
        connection_id: id,
        generation: connection.generation,
        live,
      });
      if (live && this.entries.get(id)?.generation !== connection.generation)
        fresh = true;
    }
    this.targets = targets;
    for (const id of this.entries.keys())
      if (!targets.has(id)) this.entries.delete(id);
    if (fresh) this.soon();
    const counts = new Map<
      string,
      TownSectionCounts extends ReadonlyMap<string, infer V> ? V : never
    >();
    for (const [id, target] of targets) {
      const entry = this.entries.get(id);
      counts.set(
        id,
        entry && entry.generation === target.generation
          ? {
              generation: entry.generation,
              as_of: entry.observedAt,
              count: entry.count,
              unavailable: entry.unavailable,
              names: entry.names,
              files: entry.files,
            }
          : // The first read of this generation is under way.
            {
              generation: target.generation,
              as_of: null,
              count: null,
            },
      );
    }
    return counts;
  }

  /**
   * Start or stop with the browser count. With no browser World reads a host
   * only when a snapshot asks for its new generation (published()): a read
   * queued while a browser was connected is dropped when the last one
   * leaves, and the next snapshot asks again.
   */
  reconcile(): void {
    if (this.stopped || this.running) return;
    const delay = this.deps.watching() ? this.nextDelay() : null;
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

  /**
   * Whether a host is due now; a new generation is due without a browser
   * too. A host World cannot read now waits until it is live again.
   */
  private isDue(
    id: string,
    target: MemoryTarget & { live: boolean },
    now: number,
  ) {
    if (!target.live) return false;
    const entry = this.entries.get(id);
    if (!entry || entry.generation !== target.generation) return true;
    return this.deps.watching() && now - entry.readAt >= MEMORY_WATCH_MS;
  }

  /** While a browser is connected, until the first host is due. */
  private nextDelay(): number | null {
    const now = this.deps.now();
    let delay: number | null = null;
    for (const [id, target] of this.targets) {
      if (!target.live) continue;
      if (this.isDue(id, target, now)) return 0;
      const wait = Math.max(
        0,
        this.entries.get(id)!.readAt + MEMORY_WATCH_MS - now,
      );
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
    const timer = this.deps.scheduler.schedule(
      (() => {
        if (this.timer === timer) this.timer = undefined;
        return this.tick();
      }) as () => void,
      delay,
    );
    timer.unref?.();
    this.timer = timer;
  }

  private async tick(): Promise<void> {
    if (this.stopped) return;
    this.running = true;
    let changed = false;
    try {
      const now = this.deps.now();
      const queue = [...this.targets]
        .filter(([id, target]) => this.isDue(id, target, now))
        .values();
      const worker = async () => {
        for (const [id, target] of queue) {
          if (this.stopped) return;
          const previous = this.entries.get(id);
          const before =
            previous?.generation === target.generation ? previous : undefined;
          let next: Omit<Entry, "readAt" | "observedAt" | "generation">;
          let read = true;
          try {
            const shelves = await this.deps.list({
              connection_id: target.connection_id,
              generation: target.generation,
            });
            next = shelves
              ? {
                  count: shelves.entries.length,
                  names: townSectionNames(
                    shelves.entries.map((entry) => shelfName(entry.path)),
                  ),
                  files: shelves.entries
                    .slice(0, MEMORY_LIMITS.entries)
                    .map((entry) => entry.path),
                  unavailable: null,
                }
              : {
                  count: null,
                  names: [],
                  files: [],
                  unavailable: "World keeps no Library here.",
                };
          } catch (error) {
            read = false;
            const message =
              error instanceof Error ? error.message : String(error);
            next = {
              count: before?.count ?? null,
              names: before?.names ?? [],
              files: before?.files ?? [],
              unavailable:
                `World could not read this host's memory files: ${message}`.slice(
                  0,
                  200,
                ),
            };
          }
          if (this.targets.get(id)?.generation !== target.generation) continue;
          const shown = (
            entry?: Omit<Entry, "readAt" | "observedAt" | "generation">,
          ) =>
            JSON.stringify([
              entry?.count ?? null,
              entry?.names ?? [],
              entry?.files ?? [],
              entry?.unavailable ?? null,
            ]);
          if (!before || shown(next) !== shown(before)) changed = true;
          const at = this.deps.now();
          this.entries.set(id, {
            ...next,
            generation: target.generation,
            readAt: at,
            // A failed refresh keeps the last count and names, and so the
            // time they were read; a host never read is as of this attempt.
            observedAt: read || !before ? at : before.observedAt,
          });
        }
      };
      await Promise.all(Array.from({ length: READS_AT_ONCE }, () => worker()));
    } finally {
      this.running = false;
      if (changed && !this.stopped) this.deps.publish();
      if (this.again) {
        this.again = false;
        this.soon();
      } else this.reconcile();
    }
  }
}
