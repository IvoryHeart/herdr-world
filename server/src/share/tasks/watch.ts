/**
 * The share's task list as World last read it (openspec share-world, D2;
 * task 2.5): a bounded, read-only observation of each shared container's
 * tasks file, published as `share_tasks`. World reads a container's file when
 * its connection's generation first appears, then every
 * `SHARE_TASKS_WATCH_MS` while a browser is connected, at most two at a time;
 * a snapshot never waits for a read. A failed read keeps the last tasks,
 * marked `unavailable` (stale and non-actionable); a command's own write is
 * its observation (`remember`).
 *
 * A run is over when its terminal has ended (task 2.6): on each read World
 * clears a run whose terminal is no longer live in the container's core, as
 * the newest published, current snapshot of that connection shows it, and a
 * claim that never got a terminal. Both Worlds observe the same core, so
 * either may clear it; the write is compare-and-swap like any other. A run
 * is cleared only after this World itself has seen it for
 * `SHARE_RUN_GRACE_MS` on its own clock (task 3.4): the start another World
 * recorded is on that World's clock and is never compared.
 *
 * A started run whose terminal could not be written down stays with the
 * World that started it (`bindLater`), which writes it on its next read. Until
 * then the claim names no terminal, so every World keeps it while an agent is
 * live in the task's own worktree.
 */

import {
  applyShareTaskAction,
  type ShareTaskAction,
} from "../../../../shared/shareTaskRules";
import {
  type Person,
  samePerson,
  type ShareTask,
  type ShareTaskRun,
  type ShareTasksAt,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";
import type { Scheduler } from "../../service/clock";
import { factKey, FirstSeen } from "../first-seen";
import type { ShareTasksHost, ShareTasksVersion } from "./file";
import { readShareTasks } from "./file";
import { updateShareTasks } from "./update";

/**
 * How often World re-reads each tasks file while a browser is connected.
 * @internal exported for its tests
 */
export const SHARE_TASKS_WATCH_MS = 20_000;
/**
 * How long this World must have seen a run before it may call it over: a
 * start the core has not yet reported, or a claim whose start never answered.
 * @internal exported for its tests
 */
export const SHARE_RUN_GRACE_MS = 60_000;
const READS_AT_ONCE = 2;
const REASON_LIMIT = 200;

/** One shared container's connection, on its own generation. */
export type ShareTasksTarget = { connection_id: string; generation: number };

/** A published connection, as `world.snapshot` derives it. */
type PublishedConnection = {
  connection_id: string;
  generation: number;
  stale?: boolean;
  snapshot?: { panes?: readonly Record<string, unknown>[] } | null;
};

type Entry = {
  generation: number;
  version: ShareTasksVersion | null;
  readAt: number;
  observedAt: number | null;
  unavailable: string | null;
};

export type ShareTaskWatchPorts = {
  scheduler: Scheduler;
  now(): number;
  /** True while at least one browser is connected. */
  watching(): boolean;
  /** Whether a connection is a shared container. */
  shared(connectionId: string): boolean;
  /** The container's core host, or null when World cannot reach it. */
  host(connectionId: string): ShareTasksHost | null;
  /** A published task list changed: advance World's revision. */
  publish(): void;
};

/** What a container's core shows live now. */
type LiveTerminals = {
  terminals: ReadonlySet<string>;
  /** The folders its agents were started in. */
  agentFolders: ReadonlySet<string>;
};

/** The terminals a published connection shows live; null when it is stale. */
function liveTerminals(connection: PublishedConnection): LiveTerminals | null {
  if (connection.stale || !connection.snapshot) return null;
  const terminals = new Set<string>();
  const agentFolders = new Set<string>();
  for (const pane of connection.snapshot.panes ?? []) {
    if (typeof pane.terminal_id !== "string") continue;
    terminals.add(pane.terminal_id);
    if (pane.agent && typeof pane.cwd === "string") agentFolders.add(pane.cwd);
  }
  return { terminals, agentFolders };
}

/** A started run's terminal that its tasks file does not name yet. */
type UnboundRun = {
  taskId: string;
  by: Person;
  startedAt: number;
  terminal: string;
};

const targetKey = (target: ShareTasksTarget) =>
  factKey(target.connection_id, target.generation);

/** One run as World saw it: naming its terminal makes it a new sight. */
const runKey = (target: ShareTasksTarget, id: string, run: ShareTaskRun) =>
  targetKey(target) +
  factKey(id, run.by.world, run.startedAt, run.terminal ?? "");

/** Whether a run still goes on, as the container's core shows it. */
const runLive = (live: LiveTerminals, task: ShareTask, run: ShareTaskRun) =>
  run.terminal
    ? live.terminals.has(run.terminal)
    : live.agentFolders.has(task.worktree);

/** The task after a change its rules allow, else unchanged. */
function settled(task: ShareTask, action: ShareTaskAction): ShareTask {
  if (!task.run) return task;
  const outcome = applyShareTaskAction(task, task.run.by, action);
  return "task" in outcome && outcome.task ? outcome.task : task;
}

/** The wait until an entry is read again; a clock set back never extends it. */
const untilNextRead = (entry: Entry, now: number) =>
  now < entry.readAt
    ? 0
    : Math.max(0, entry.readAt + SHARE_TASKS_WATCH_MS - now);

/** See the module note. */
export class ShareTaskWatch {
  private targets = new Map<string, ShareTasksTarget>();
  private live = new Map<string, LiveTerminals>();
  private readonly runsSeen = new FirstSeen();
  private unbound: (ShareTasksTarget & UnboundRun)[] = [];
  private readonly entries = new Map<string, Entry>();
  private timer: { cancel(): void } | undefined;
  private running = false;
  private again = false;
  private stopped = false;

  constructor(private readonly ports: ShareTaskWatchPorts) {}

  /**
   * The task list of every published shared container, as last read; a new
   * generation's first read is asked for here and runs in the background.
   */
  published(
    connections: readonly PublishedConnection[],
    me: Person,
  ): WorldShareTasks {
    const targets = new Map<string, ShareTasksTarget>();
    this.live = new Map();
    let fresh = false;
    for (const connection of connections) {
      const id = connection.connection_id;
      if (!connection.snapshot || !this.ports.shared(id)) continue;
      targets.set(id, { connection_id: id, generation: connection.generation });
      const live = liveTerminals(connection);
      if (live) this.live.set(id, live);
      if (this.entries.get(id)?.generation !== connection.generation)
        fresh = true;
    }
    this.targets = targets;
    for (const id of this.entries.keys())
      if (!targets.has(id)) this.entries.delete(id);
    if (fresh) this.soon();
    return {
      me,
      hosts: [...targets.values()].map((target) => this.listOf(target)),
    };
  }

  /** The newest version for a target, if read on its generation. */
  current(target: ShareTasksTarget): ShareTasksVersion | null {
    const entry = this.entries.get(target.connection_id);
    return entry?.generation === target.generation && !entry.unavailable
      ? entry.version
      : null;
  }

  /** A command wrote this version: it is World's observation of the file. */
  remember(target: ShareTasksTarget, version: ShareTasksVersion): void {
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
    });
    // This World has seen these runs from now on.
    this.runsOver(target, version.file.tasks);
  }

  /**
   * A run this World started whose terminal the file does not name yet (its
   * write met conflicts or got no answer): the next read writes it.
   */
  bindLater(target: ShareTasksTarget, run: UnboundRun): void {
    this.unbound.push({ ...target, ...run });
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

  private listOf(target: ShareTasksTarget): ShareTasksAt {
    const entry = this.entries.get(target.connection_id);
    if (!entry || entry.generation !== target.generation)
      return {
        ...target,
        state: "reading",
        as_of: null,
        revision: null,
        tasks: [],
      };
    return {
      ...target,
      state: entry.unavailable ? "unavailable" : "ready",
      as_of: entry.observedAt,
      revision: entry.version?.file.revision ?? null,
      tasks: entry.version?.file.tasks ?? [],
      ...(entry.unavailable ? { reason: entry.unavailable } : {}),
    };
  }

  private isDue(target: ShareTasksTarget, now: number) {
    const entry = this.entries.get(target.connection_id);
    if (!entry || entry.generation !== target.generation) return true;
    return this.ports.watching() && untilNextRead(entry, now) === 0;
  }

  private nextDelay(): number | null {
    const now = this.ports.now();
    let delay: number | null = null;
    for (const target of this.targets.values()) {
      if (this.isDue(target, now)) return 0;
      const entry = this.entries.get(target.connection_id)!;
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
    const timer = this.ports.scheduler.schedule(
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

  /** Read one target (and settle its runs); true when it changed. */
  private async read(target: ShareTasksTarget): Promise<boolean> {
    const before = this.entries.get(target.connection_id);
    const previous = before?.generation === target.generation ? before : null;
    const host = this.ports.host(target.connection_id);
    let version: ShareTasksVersion | null = previous?.version ?? null;
    let unavailable: string | null = null;
    try {
      if (!host) throw new Error("World cannot reach the shared container.");
      version = await this.settleRuns(target, host, await readShareTasks(host));
    } catch (error) {
      unavailable = `World could not read the share's tasks: ${
        error instanceof Error ? error.message : String(error)
      }`.slice(0, REASON_LIMIT);
    }
    if (
      this.targets.get(target.connection_id)?.generation !== target.generation
    )
      return false;
    const at = this.ports.now();
    this.entries.set(target.connection_id, {
      generation: target.generation,
      version,
      readAt: at,
      // A failed read keeps the last tasks and the time they were read.
      observedAt: unavailable ? (previous?.observedAt ?? null) : at,
      unavailable,
    });
    return (
      !previous ||
      previous.unavailable !== unavailable ||
      previous.version?.digest !== version?.digest
    );
  }

  /**
   * Name the terminals of this World's own started runs and clear the runs
   * that are over; returns the version World now holds.
   */
  private async settleRuns(
    target: ShareTasksTarget,
    host: ShareTasksHost,
    read: ShareTasksVersion,
  ): Promise<ShareTasksVersion> {
    const waiting = this.unbound.filter(
      (run) => targetKey(run) === targetKey(target),
    );
    const over = this.runsOver(target, read.file.tasks);
    if (!waiting.length && !over.size) return read;
    const update = await updateShareTasks(host, (file) => ({
      file: {
        ...file,
        tasks: file.tasks.map((task) => {
          const { run } = task;
          if (!run) return task;
          const started = waiting.find(
            (each) =>
              each.taskId === task.id &&
              each.startedAt === run.startedAt &&
              samePerson(each.by, run.by),
          );
          if (started)
            return settled(task, {
              kind: "bind_run",
              startedAt: run.startedAt,
              terminal: started.terminal,
            });
          // Only the very run this World has watched is cleared, not one
          // claimed or bound since the read.
          return over.has(runKey(target, task.id, run))
            ? settled(task, { kind: "end_run", startedAt: run.startedAt })
            : task;
        }),
      },
      result: null,
    }));
    // Another World kept writing: the next read tries again.
    if (update.status === "conflict") return readShareTasks(host);
    this.unbound = this.unbound.filter((run) => !waiting.includes(run));
    return update.version;
  }

  /** The runs this World may call over now, by `runKey`. */
  private runsOver(
    target: ShareTasksTarget,
    tasks: readonly ShareTask[],
  ): ReadonlySet<string> {
    const now = this.ports.now();
    const live = this.live.get(target.connection_id);
    const seen = new Set<string>();
    const over = new Set<string>();
    for (const task of tasks) {
      if (!task.run) continue;
      const key = runKey(target, task.id, task.run);
      seen.add(key);
      const age = this.runsSeen.age(key, now);
      if (live && age >= SHARE_RUN_GRACE_MS && !runLive(live, task, task.run))
        over.add(key);
    }
    this.runsSeen.retain(targetKey(target), seen);
    return over;
  }
}
