import type {
  College,
  WorldHostColleges,
} from "../../../shared/harnessColleges";
import { COLLEGE_HARNESSES } from "../../../shared/harnessColleges";
import { harnessReadiness } from "../agent/harness-readiness";
import type { CollegeHostInput } from "../agent/college-host";
import {
  coreCollegeRunner,
  readHostColleges,
  runCollegeHost,
  tuiCollegeRunner,
} from "../agent/colleges";
import { launchFileOwner } from "../agent/profile-attach";
import type { CoreHost } from "../herdr-core/host";
import { coreHarnessReadiness } from "../herdr-core/host";
import type { Scheduler } from "../service/ports";
import { shQuote } from "../utils/process-utils";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";

/**
 * How often World reads each host's colleges again while a browser is
 * connected. Skills and MCP servers change when someone installs one, on the
 * scale of minutes; a teach re-reads its host at once.
 * @internal
 */
export const COLLEGE_WATCH_MS = 5 * 60_000;
/** Reads run at most this many at a time; each starts a process on a host. */
const READS_AT_ONCE = 2;

/** A connection as a publication carries it, as far as this reads it. */
type PublishedConnection = {
  connection_id: string;
  generation: number;
  stale?: boolean;
  snapshot: { panes?: Record<string, unknown>[] } | null;
};

/** One host whose colleges World reads, on its own connection. */
export type CollegeTarget = {
  connection_id: string;
  generation: number;
  /**
   * The terminals this connection lists, so the read sweeps its own
   * per-launch files; absent while the connection is stale.
   */
  terminals?: string[];
};

type Entry = {
  generation: number;
  colleges: College[] | null;
  readAt: number;
  stale?: string;
};

/**
 * Each connection's colleges (agent-university D5): World reads every
 * supported harness's skills and MCP servers on each published connection's
 * own host, once when its generation first appears (with or without a
 * browser, so the per-launch files are swept on each connection) and then
 * every five minutes while a browser is connected, and publishes them as
 * `colleges`. A failed read keeps the last colleges, marked stale; only a
 * changed college advances the revision.
 */
/** How long a claimed terminal may go unlisted while it starts (D7). */
const CLAIM_GRACE_MS = 60_000;

export class CollegeWatch {
  private targets = new Map<string, CollegeTarget>();
  private readonly entries = new Map<string, Entry>();
  private readonly due = new Set<string>();
  /**
   * Terminals given a per-launch file on each connection, when, and whether
   * a listing has shown them yet; one that was shown and is no longer listed
   * has ended, and its file is swept at once. One never listed a minute
   * after its claim ended too (the host keeps it while it is listed).
   */
  private readonly claims = new Map<
    string,
    Map<string, { seen: boolean; at: number }>
  >();
  private readonly ended = new Map<string, Set<string>>();
  private sweeping = false;
  /** Each connection's terminals as last listed, for a sweep. */
  private readonly live = new Map<
    string,
    CollegeTarget & { terminals: string[] }
  >();
  private checking = false;
  private checkAgain = false;
  /** One per claim until its grace ends; bounded like the claims. */
  private readonly graceTimers = new Set<{ cancel(): void }>();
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
       * Read one host's colleges on its own connection and generation; null
       * when that generation is no longer current.
       */
      read(target: CollegeTarget): Promise<College[] | null>;
      /** A published college changed: advance World's revision. */
      publish(): void;
      /**
       * Sweep one connection's per-launch files whose terminals ended, on
       * its own host and generation (D7); with or without a browser.
       */
      sweep?(target: CollegeTarget & { gone: string[] }): Promise<void>;
      /** World's connections now, read when no browser derives them. */
      connections?(): Promise<readonly PublishedConnection[]>;
    },
  ) {}

  /** Every connection's colleges as World last read them. */
  published(connections: readonly PublishedConnection[]): WorldHostColleges[] {
    const targets = new Map<string, CollegeTarget>();
    let fresh = false;
    for (const connection of connections) {
      if (!connection.snapshot) continue;
      const id = connection.connection_id;
      const terminals = connection.stale
        ? undefined
        : (connection.snapshot.panes ?? []).flatMap((pane) =>
            typeof pane.terminal_id === "string" ? [pane.terminal_id] : [],
          );
      targets.set(id, {
        connection_id: id,
        generation: connection.generation,
        ...(terminals ? { terminals } : {}),
      });
      if (this.entries.get(id)?.generation !== connection.generation)
        fresh = true;
      if (terminals) {
        this.live.set(id, {
          connection_id: id,
          generation: connection.generation,
          terminals,
        });
        this.observeClaims(id, terminals);
      }
    }
    for (const id of this.claims.keys())
      if (!targets.has(id)) this.claims.delete(id);
    for (const id of this.live.keys())
      if (!targets.has(id)) this.live.delete(id);
    this.targets = targets;
    if (this.ended.size) this.sweepSoon();
    for (const id of this.entries.keys())
      if (!targets.has(id)) this.entries.delete(id);
    if (fresh) this.soon();
    const published: WorldHostColleges[] = [];
    for (const [id, target] of targets) {
      const entry = this.entries.get(id);
      if (!entry?.colleges || entry.generation !== target.generation) continue;
      const stale =
        entry.stale ??
        (connections.find((c) => c.connection_id === id)?.stale
          ? "Waiting for the connection to recover."
          : undefined);
      published.push({
        connection_id: id,
        generation: target.generation,
        read_at: entry.readAt,
        ...(stale ? { stale: { message: stale } } : {}),
        colleges: entry.colleges,
      });
    }
    return published;
  }

  /** One host's colleges as World last read them, at the generation read. */
  read(
    connectionId: string,
  ): { generation: number; colleges: College[] } | null {
    const entry = this.entries.get(connectionId);
    return entry?.colleges
      ? { generation: entry.generation, colleges: entry.colleges }
      : null;
  }

  /** Which claimed terminals a listing shows, and which have ended. */
  private observeClaims(id: string, terminals: readonly string[]) {
    const claims = this.claims.get(id);
    if (!claims) return;
    const listed = new Set(terminals);
    for (const [terminal, claim] of claims) {
      if (listed.has(terminal)) claim.seen = true;
      else if (claim.seen || this.deps.now() - claim.at >= CLAIM_GRACE_MS) {
        claims.delete(terminal);
        const ended = this.ended.get(id) ?? new Set<string>();
        ended.add(terminal);
        this.ended.set(id, ended);
      }
    }
  }

  /**
   * A connection's runtime changed. With no browser, nothing derives World
   * for it, so a connection with claimed per-launch files reads its
   * terminals here: a file goes with its terminal even when no one looks.
   */
  invalidated(connectionId: string): void {
    if (!this.claims.get(connectionId)?.size || this.deps.watching()) return;
    this.checkClaims();
  }

  /**
   * Read every connection's terminals now and sweep the files of claimed
   * terminals that ended. A check asked for while one runs runs again after
   * it, so a grace expiry is never lost to a check that started before it.
   */
  private checkClaims() {
    if (this.stopped || !this.deps.connections) return;
    if (this.checking) {
      this.checkAgain = true;
      return;
    }
    this.checking = true;
    const timer = this.deps.scheduler.schedule(
      (async () => {
        try {
          const connections = await this.deps.connections!();
          for (const connection of connections) {
            if (connection.stale || !connection.snapshot) continue;
            const id = connection.connection_id;
            const terminals = (connection.snapshot.panes ?? []).flatMap(
              (pane) =>
                typeof pane.terminal_id === "string" ? [pane.terminal_id] : [],
            );
            this.live.set(id, {
              connection_id: id,
              generation: connection.generation,
              terminals,
            });
            this.observeClaims(id, terminals);
          }
        } catch {
          // The next invalidation, read or grace expiry tries again.
        } finally {
          this.checking = false;
        }
        if (this.ended.size) this.sweepSoon();
        if (this.checkAgain) {
          this.checkAgain = false;
          this.checkClaims();
        }
      }) as () => void,
      0,
    );
    timer.unref?.();
  }

  /**
   * A claim's grace ended. Nothing else may look again (no browser, no
   * later runtime change, or a browser whose last derivation fell inside the
   * grace), so a claim still never listed is checked here (D7).
   */
  private graceEnded(connectionId: string, terminalId: string) {
    if (this.stopped) return;
    const claim = this.claims.get(connectionId)?.get(terminalId);
    if (!claim || claim.seen) return;
    this.checkClaims();
  }

  /** A launch tied a per-launch file to this terminal (D7). */
  claimed(connectionId: string, terminalId: string): void {
    const claims =
      this.claims.get(connectionId) ??
      new Map<string, { seen: boolean; at: number }>();
    if (!claims.has(terminalId)) {
      claims.set(terminalId, { seen: false, at: this.deps.now() });
      if (!this.stopped) {
        const timer = this.deps.scheduler.schedule(() => {
          this.graceTimers.delete(timer);
          this.graceEnded(connectionId, terminalId);
        }, CLAIM_GRACE_MS);
        timer.unref?.();
        this.graceTimers.add(timer);
      }
    }
    // Bounded: a connection's own launches, a few at a time.
    if (claims.size > 1_000) claims.delete(claims.keys().next().value!);
    this.claims.set(connectionId, claims);
  }

  /** Sweep the ended terminals' files, each on its own connection. */
  private sweepSoon() {
    if (this.stopped || this.sweeping || !this.deps.sweep) return;
    this.sweeping = true;
    const timer = this.deps.scheduler.schedule(
      (async () => {
        try {
          while (this.ended.size && !this.stopped) {
            const [id, gone] = this.ended.entries().next().value!;
            this.ended.delete(id);
            const target = this.live.get(id);
            if (!target) continue;
            await this.deps
              .sweep?.({ ...target, gone: [...gone] })
              .catch(() => undefined);
          }
        } finally {
          this.sweeping = false;
        }
      }) as () => void,
      0,
    );
    timer.unref?.();
  }

  /** Read one host again at once: a skill was taught there. */
  refresh(connectionId: string): void {
    this.due.add(connectionId);
    this.soon();
  }

  /** Start or stop with the browser count. */
  reconcile(): void {
    if (this.stopped || this.running) return;
    const delay = this.nextDelay();
    if (delay === null) {
      this.timer?.cancel();
      this.timer = undefined;
      return;
    }
    if (!this.timer) this.schedule(delay);
  }

  stop(): void {
    this.stopped = true;
    for (const timer of this.graceTimers) timer.cancel();
    this.graceTimers.clear();
    this.timer?.cancel();
    this.timer = undefined;
  }

  /** Whether a host is due now, without a browser too for a new generation. */
  private isDue(id: string, target: CollegeTarget, now: number) {
    const entry = this.entries.get(id);
    if (!entry || entry.generation !== target.generation || this.due.has(id))
      return true;
    return this.deps.watching() && now - entry.readAt >= COLLEGE_WATCH_MS;
  }

  /** Until the first host is due; null when nothing will be. */
  private nextDelay(): number | null {
    const now = this.deps.now();
    let delay: number | null = null;
    for (const [id, target] of this.targets) {
      if (this.isDue(id, target, now)) return 0;
      if (!this.deps.watching()) continue;
      const entry = this.entries.get(id)!;
      const wait = Math.max(0, entry.readAt + COLLEGE_WATCH_MS - now);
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
      const due = [...this.targets].filter(([id, target]) =>
        this.isDue(id, target, now),
      );
      for (const [id] of due) this.due.delete(id);
      const queue = due.values();
      const worker = async () => {
        for (const [id, target] of queue) {
          if (this.stopped) return;
          const previous = this.entries.get(id);
          const before =
            previous?.generation === target.generation ? previous : undefined;
          let colleges: College[] | null;
          let stale: string | undefined;
          try {
            // A generation that is no longer current answers nothing: the
            // host keeps what it had until the next publication drops it.
            colleges =
              (await this.deps.read(target)) ?? before?.colleges ?? null;
          } catch (error) {
            colleges = before?.colleges ?? null;
            const message =
              error instanceof Error ? error.message : String(error);
            stale = (
              message.startsWith("World ")
                ? message
                : `World could not read this host's harness files: ${message}`
            ).slice(0, 200);
          }
          if (this.targets.get(id)?.generation !== target.generation) continue;
          const shown = (entry?: Pick<Entry, "colleges" | "stale">) =>
            JSON.stringify([entry?.colleges ?? null, entry?.stale ?? ""]);
          const next = {
            generation: target.generation,
            colleges,
            readAt: this.deps.now(),
            ...(stale ? { stale } : {}),
          };
          if (shown(next) !== shown(before)) changed = true;
          this.entries.set(id, next);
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

type Lease<Runtime> = {
  generation: number;
  isCurrent(): boolean;
  runtime: Runtime;
};
type TuiHost = {
  sshHost(): string | undefined;
  remotePlatform?: string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
};

type CollegeHostPorts = {
  world?: string;
  tui: {
    has(id: string): boolean;
    readyRuntimeLease(id: string): Lease<TuiHost> | null;
  };
  core?: () =>
    | {
        manager: {
          has(id: string): boolean;
          readyRuntimeLease(id: string): Lease<unknown> | null;
        };
        host(connectionId: string): CoreHost | null;
      }
    | null
    | undefined;
};

/**
 * The college program's runner on one connection's own host, at the target's
 * generation and never another: the Herdr TUI connection's machine or the
 * herdr-core host. Null when that generation is not current.
 */
function hostCollegeRunner(
  hosts: CollegeHostPorts,
  target: { connection_id: string; generation: number },
) {
  const id = target.connection_id;
  const kinds = [...COLLEGE_HARNESSES];
  if (hosts.tui.has(id)) {
    const lease = hosts.tui.readyRuntimeLease(id);
    if (!lease?.isCurrent() || lease.generation !== target.generation)
      return null;
    const runtime = lease.runtime;
    const host = runtime.sshHost();
    const windows = host
      ? runtime.remotePlatform === "windows"
      : process.platform === "win32";
    const run = runtime.runProcessWithCodeTimeout;
    return {
      lease,
      runner: tuiCollegeRunner({ ...(host ? { host } : {}), windows, run }),
      readiness: () =>
        harnessReadiness({
          kinds,
          ...(host ? { host } : {}),
          windows,
          run,
          shQuote,
        }),
    };
  }
  const core = hosts.core?.();
  if (core?.manager.has(id)) {
    const lease = core.manager.readyRuntimeLease(id);
    const host = core.host(id);
    if (!host || !lease?.isCurrent() || lease.generation !== target.generation)
      return null;
    return {
      lease,
      runner: coreCollegeRunner(host),
      readiness: () => coreHarnessReadiness(host, kinds),
    };
  }
  return null;
}

/**
 * A host's colleges read on that connection's own host, at the target's
 * generation and never another (null when that generation is gone). The read
 * also sweeps this World connection's per-launch files (`world` names this
 * World).
 */
export function hostCollegeReader(hosts: CollegeHostPorts) {
  return async (target: CollegeTarget) => {
    const on = hostCollegeRunner(hosts, target);
    if (!on) return null;
    const colleges = await readHostColleges(
      on.runner,
      on.readiness,
      target.terminals
        ? {
            live: {
              owner: launchFileOwner(hosts.world, target.connection_id),
              terminals: target.terminals,
            },
          }
        : {},
    );
    return on.lease.isCurrent() ? colleges : null;
  };
}

/**
 * Sweep one World connection's per-launch files whose terminals ended, on
 * that connection's own host and generation (agent-university D7).
 */
export function hostLaunchSweeper(hosts: CollegeHostPorts) {
  return async (target: CollegeTarget & { gone: string[] }) => {
    const on = hostCollegeRunner(hosts, target);
    if (!on || !target.terminals) return;
    await runCollegeHost(on.runner, {
      mode: "sweep",
      live: {
        owner: launchFileOwner(hosts.world, target.connection_id),
        terminals: target.terminals,
        gone: target.gone,
      },
    });
  };
}

/**
 * Teach a skill on one connection's own host and generation (D12): the
 * college program's answer, or null when that generation is gone.
 */
export function hostSkillTeacher(hosts: CollegeHostPorts) {
  return async (
    target: { connection_id: string; generation: number },
    input: Extract<CollegeHostInput, { mode: "teach" }>,
  ) => {
    const on = hostCollegeRunner(hosts, target);
    if (!on) return null;
    return runCollegeHost(on.runner, input);
  };
}
