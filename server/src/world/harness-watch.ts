import { runtimeFolders } from "./harness-folders";
import { withAgentFolders } from "../agent/harness-folders";
import type {
  HostHarness,
  WorldHostHarnesses,
} from "../../../shared/hostHarnesses";
import { harnessReadiness } from "../agent/harness-readiness";
import { agentKinds } from "../agent/launch";
import type { HarnessHostInput } from "../agent/harness-host";
import {
  coreFiles,
  coreHarnessRunner,
  hostHarnessKinds,
  readHostHarnesses,
  runHarnessHost,
  sameHostCoreRunner,
  tuiHarnessRunner,
  withHerdrIntegrations,
} from "../agent/host-harnesses";
import { launchFileOwner } from "../agent/profile-attach";
import type { CoreHost } from "../herdr-core/host";
import { coreHarnessNames } from "../herdr-core/harness";
import { coreHarnessReadiness } from "../herdr-core/host";
import type { Scheduler } from "../service/ports";
import { shQuote } from "../utils/process-utils";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";

/**
 * How often World reads each host's harnesses again while a browser is
 * connected. Skills and MCP servers change when someone installs one, on the
 * scale of minutes; a teach re-reads its host at once.
 * @internal
 */
export const HARNESS_WATCH_MS = 5 * 60_000;
/** Reads run at most this many at a time; each starts a process on a host. */
const READS_AT_ONCE = 2;

/** A connection as a publication carries it, as far as this reads it. */
type PublishedConnection = {
  connection_id: string;
  generation: number;
  stale?: boolean;
  snapshot: { panes?: Record<string, unknown>[] } | null;
};

/** One host whose harnesses World reads, on its own connection. */
export type HarnessTarget = {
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
  harnesses: HostHarness[] | null;
  readAt: number;
  stale?: string;
};

/**
 * Each connection's harnesses (agent-university D5): World reads every
 * supported harness's skills and MCP servers on each published connection's
 * own host, once when its generation first appears (with or without a
 * browser, so the per-launch files are swept on each connection) and then
 * every five minutes while a browser is connected, and publishes them as
 * `harnesses`. A failed read keeps the last harnesses, marked stale; only a
 * changed harness advances the revision.
 */
/** How long a claimed terminal may go unlisted while it starts (D7). */
const CLAIM_GRACE_MS = 60_000;

export class HarnessWatch {
  private targets = new Map<string, HarnessTarget>();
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
    HarnessTarget & { terminals: string[] }
  >();
  private checking = false;
  private checkAgain = false;
  /** One per claim until its grace ends; bounded like the claims. */
  private readonly graceTimers = new Set<{ cancel(): void }>();
  private timer: { cancel(): void } | undefined;
  private running = false;
  /** fresh() callers, per host, answered after that host's next read. */
  private waiters = new Map<string, (() => void)[]>();
  private again = false;
  private stopped = false;

  constructor(
    private readonly deps: {
      scheduler: Scheduler;
      now(): number;
      /** True while at least one browser is connected. */
      watching(): boolean;
      /**
       * Read one host's harnesses on its own connection and generation; null
       * when that generation is no longer current.
       */
      read(target: HarnessTarget): Promise<HostHarness[] | null>;
      /** A published harness changed: advance World's revision. */
      publish(): void;
      /**
       * Sweep one connection's per-launch files whose terminals ended, on
       * its own host and generation (D7); with or without a browser.
       */
      sweep?(target: HarnessTarget & { gone: string[] }): Promise<void>;
      /** World's connections now, read when no browser derives them. */
      connections?(): Promise<readonly PublishedConnection[]>;
    },
  ) {}

  /** Every connection's harnesses as World last read them. */
  published(connections: readonly PublishedConnection[]): WorldHostHarnesses[] {
    const targets = new Map<string, HarnessTarget>();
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
    const published: WorldHostHarnesses[] = [];
    for (const [id, target] of targets) {
      const entry = this.entries.get(id);
      if (!entry?.harnesses || entry.generation !== target.generation) continue;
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
        harnesses: entry.harnesses,
      });
    }
    return published;
  }

  /** One host's harnesses as World last read them, at the generation read. */
  read(
    connectionId: string,
  ): { generation: number; harnesses: HostHarness[] } | null {
    const entry = this.entries.get(connectionId);
    return entry?.harnesses
      ? { generation: entry.generation, harnesses: entry.harnesses }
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

  /**
   * Read one host again now and answer with that read, which is also what
   * World publishes: the launcher's Check again and the University see one
   * answer. A connection World does not watch answers what it has (null).
   */
  fresh(
    connectionId: string,
  ): Promise<{ generation: number; harnesses: HostHarness[] } | null> {
    if (this.stopped || !this.targets.has(connectionId))
      return Promise.resolve(this.read(connectionId));
    return new Promise((resolve) => {
      const waiting = this.waiters.get(connectionId) ?? [];
      waiting.push(() => resolve(this.read(connectionId)));
      this.waiters.set(connectionId, waiting);
      this.refresh(connectionId);
    });
  }

  /** Answer every fresh() waiting on these hosts. */
  private answer(ids: Iterable<string>) {
    for (const id of ids) {
      const waiting = this.waiters.get(id);
      this.waiters.delete(id);
      for (const resolve of waiting ?? []) resolve();
    }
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
    this.answer([...this.waiters.keys()]);
    for (const timer of this.graceTimers) timer.cancel();
    this.graceTimers.clear();
    this.timer?.cancel();
    this.timer = undefined;
  }

  /** Whether a host is due now, without a browser too for a new generation. */
  private isDue(id: string, target: HarnessTarget, now: number) {
    const entry = this.entries.get(id);
    if (!entry || entry.generation !== target.generation || this.due.has(id))
      return true;
    return this.deps.watching() && now - entry.readAt >= HARNESS_WATCH_MS;
  }

  /** Until the first host is due; null when nothing will be. */
  private nextDelay(): number | null {
    const now = this.deps.now();
    let delay: number | null = null;
    for (const [id, target] of this.targets) {
      if (this.isDue(id, target, now)) return 0;
      if (!this.deps.watching()) continue;
      const entry = this.entries.get(id)!;
      const wait = Math.max(0, entry.readAt + HARNESS_WATCH_MS - now);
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
    let read: string[] = [];
    try {
      const now = this.deps.now();
      const due = [...this.targets].filter(([id, target]) =>
        this.isDue(id, target, now),
      );
      for (const [id] of due) this.due.delete(id);
      read = due.map(([id]) => id);
      const queue = due.values();
      const worker = async () => {
        for (const [id, target] of queue) {
          if (this.stopped) return;
          const previous = this.entries.get(id);
          const before =
            previous?.generation === target.generation ? previous : undefined;
          let harnesses: HostHarness[] | null;
          let stale: string | undefined;
          try {
            // A generation that is no longer current answers nothing: the
            // host keeps what it had until the next publication drops it.
            harnesses =
              (await this.deps.read(target)) ?? before?.harnesses ?? null;
          } catch (error) {
            harnesses = before?.harnesses ?? null;
            const message =
              error instanceof Error ? error.message : String(error);
            stale = (
              message.startsWith("World ")
                ? message
                : `World could not read this host's harness files: ${message}`
            ).slice(0, 200);
          }
          if (this.targets.get(id)?.generation !== target.generation) continue;
          const shown = (entry?: Pick<Entry, "harnesses" | "stale">) =>
            JSON.stringify([entry?.harnesses ?? null, entry?.stale ?? ""]);
          const next = {
            generation: target.generation,
            harnesses,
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
      // Published first, so an answer is never ahead of what views show.
      if (changed && !this.stopped) this.deps.publish();
      this.answer(read);
      // A waiter whose host left the watch meanwhile gets what World has.
      this.answer(
        [...this.waiters.keys()].filter((id) => !this.targets.has(id)),
      );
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
  /** Herdr's own RPC: `integration.list` answers which harnesses are installed. */
  tui?: {
    call(
      method: string,
      params: Record<string, unknown>,
      timeoutMs?: number,
    ): Promise<unknown>;
  };
};

type HarnessHostPorts = {
  world?: string;
  /**
   * True while a browser is connected. Without one, World calls no runtime
   * (a new generation's read only sweeps and probes over SSH): Herdr's
   * `integration.list` waits for a browser and the probe answers meanwhile.
   */
  watching?: () => boolean;
  tui: {
    has(id: string): boolean;
    readyRuntimeLease(id: string): Lease<TuiHost> | null;
  };
  core?: () =>
    | {
        manager: {
          has(id: string): boolean;
          list(): { id: string }[];
          readyRuntimeLease(id: string): Lease<unknown> | null;
        };
        host(connectionId: string): CoreHost | null;
      }
    | null
    | undefined;
};

/**
 * The harness program's runner on one connection's own host, at the target's
 * generation and never another: the Herdr TUI connection's machine or the
 * herdr-core host. Null when that generation is not current.
 */
function hostHarnessRunner(
  hosts: HarnessHostPorts,
  target: { connection_id: string; generation: number },
) {
  const id = target.connection_id;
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
    const probe = (kinds: string[]) => () =>
      harnessReadiness({
        kinds,
        ...(host ? { host } : {}),
        windows,
        run,
        shQuote,
      });
    const tui = runtime.tui;
    return {
      lease,
      // herdr-core's file API where World has core on the same host, else
      // plain commands over this connection's SSH (agent-university D5).
      runner:
        sameHostCoreRunner(hosts.core?.(), host, windows) ??
        tuiHarnessRunner({ ...(host ? { host } : {}), windows, run }),
      // The registry's harnesses and every one Herdr reports there.
      kinds: async () =>
        hostHarnessKinds(
          tui && (hosts.watching?.() ?? true)
            ? await agentKinds((method, params) =>
                tui.call(method, params, 10_000),
              ).catch(() => [])
            : [],
        ),
      readiness: (kinds: string[]) =>
        tui && (hosts.watching?.() ?? true)
          ? withHerdrIntegrations(
              (method, params) => tui.call(method, params, 10_000),
              probe(kinds),
            )
          : probe(kinds)(),
    };
  }
  const core = hosts.core?.();
  if (core?.manager.has(id)) {
    const lease = core.manager.readyRuntimeLease(id);
    const host = core.host(id);
    const files = coreFiles(lease?.runtime);
    if (
      !host ||
      !files ||
      !lease?.isCurrent() ||
      lease.generation !== target.generation
    )
      return null;
    return {
      lease,
      runner: coreHarnessRunner(files, host.windows),
      // The registry's harnesses and every one core recognises.
      kinds: async () => hostHarnessKinds(coreHarnessNames()),
      readiness: (kinds: string[]) => coreHarnessReadiness(host, kinds),
    };
  }
  return null;
}

/**
 * A host's harnesses read on that connection's own host, at the target's
 * generation and never another (null when that generation is gone). The read
 * also sweeps this World connection's per-launch files (`world` names this
 * World).
 */
export function hostHarnessReader(hosts: HarnessHostPorts) {
  return async (target: HarnessTarget) => {
    const on = hostHarnessRunner(hosts, target);
    if (!on) return null;
    const kinds = await on.kinds();
    const cache =
      on.lease.runtime && typeof on.lease.runtime === "object"
        ? runtimeFolders(on.lease.runtime)
        : undefined;
    const harnesses = await withAgentFolders(cache, undefined, () =>
      readHostHarnesses(on.runner, () => on.readiness(kinds), {
        kinds,
        hostId: target.connection_id,
        ...(target.terminals
          ? {
              live: {
                owner: launchFileOwner(hosts.world, target.connection_id),
                terminals: target.terminals,
              },
            }
          : {}),
      }),
    );
    return on.lease.isCurrent() ? harnesses : null;
  };
}

/**
 * Sweep one World connection's per-launch files whose terminals ended, on
 * that connection's own host and generation (agent-university D7).
 */
export function hostLaunchSweeper(hosts: HarnessHostPorts) {
  return async (target: HarnessTarget & { gone: string[] }) => {
    const on = hostHarnessRunner(hosts, target);
    if (!on || !target.terminals) return;
    await runHarnessHost(on.runner, {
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
 * harness program's answer, or null when that generation is gone.
 */
export function hostSkillTeacher(hosts: HarnessHostPorts) {
  return async (
    target: { connection_id: string; generation: number },
    input: Extract<HarnessHostInput, { mode: "teach" }>,
  ) => {
    const on = hostHarnessRunner(hosts, target);
    if (!on) return null;
    return runHarnessHost(on.runner, input);
  };
}
