/**
 * The share's task list as World last read it (openspec share-world, D2;
 * task 2.5), published as `share_tasks` from the bounded watch of each shared
 * container's tasks file (`../state-watch.ts`).
 *
 * A run is over when its terminal has ended (task 2.6): on each read World
 * clears a bound run whose terminal is no longer live in the container's
 * core, as the newest published, current snapshot of that connection shows
 * it. Both Worlds observe the same core, so either may clear it; the write is
 * compare-and-swap like any other. A run is cleared only after this World
 * itself has seen it for `SHARE_RUN_GRACE_MS` on its own clock (task 3.4):
 * the start another World recorded is on that World's clock and is never
 * compared.
 *
 * A claim that names no terminal is never cleared here, however long it
 * waits: its launch was dispatched, and a snapshot that does not show its
 * terminal yet is no evidence that none will start. Only its launcher gives
 * it back, on evidence that nothing started (`runs.ts`), or binds the
 * terminal it started; a started run whose terminal could not be written
 * down stays with that World (`bindLater`), which writes it on its next read.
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
  type ShareTasksFile,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";
import { factKey, FirstSeen } from "../first-seen";
import type { ShareHost } from "../state-file";
import {
  type LiveTerminals,
  type PublishedConnection,
  ShareFileWatch,
  type ShareWatchPorts,
} from "../state-watch";
import { type ShareTarget, targetKey } from "../target";
import { shareTasksFile, type ShareTasksVersion } from "./file";

/**
 * How long this World must have seen a bound run before it may call it over:
 * its terminal may not be in the core's snapshot yet.
 * @internal exported for its tests
 */
export const SHARE_RUN_GRACE_MS = 60_000;

/** A started run's terminal that its tasks file does not name yet. */
type UnboundRun = {
  taskId: string;
  by: Person;
  startedAt: number;
  /** The claim's own id; absent for a run an older World claimed. */
  claim: string | undefined;
  terminal: string;
};

/** One run as World saw it: naming its terminal makes it a new sight. */
const runKey = (target: ShareTarget, id: string, run: ShareTaskRun) =>
  targetKey(target) +
  factKey(id, run.by.world, run.startedAt, run.claim ?? "", run.terminal ?? "");

/**
 * Whether the container's core shows a run over: only a bound run's
 * terminal that is not live. A claim with no terminal is never over here.
 */
const runOver = (live: LiveTerminals, run: ShareTaskRun) =>
  !!run.terminal && !live.has(run.terminal);

/** The task after a change its rules allow, else unchanged. */
function settled(task: ShareTask, action: ShareTaskAction): ShareTask {
  if (!task.run) return task;
  const outcome = applyShareTaskAction(task, task.run.by, action);
  return "task" in outcome && outcome.task ? outcome.task : task;
}

/** See the module note. */
export class ShareTaskWatch {
  private readonly watch: ShareFileWatch<ShareTasksFile>;
  private readonly runsSeen = new FirstSeen();
  private unbound: (ShareTarget & UnboundRun)[] = [];
  /** Settles this World's own task attempts a read shows (`attempts.ts`). */
  private attempts:
    | ((
        target: ShareTarget,
        host: ShareHost,
        read: ShareTasksVersion,
      ) => Promise<ShareTasksVersion>)
    | null = null;

  constructor(private readonly ports: ShareWatchPorts) {
    this.watch = new ShareFileWatch(ports, {
      what: "the share's tasks",
      read: async (target, host) => {
        const read = await shareTasksFile.read(host);
        const settled = this.attempts
          ? await this.attempts(target, host, read)
          : read;
        return this.settleRuns(target, host, settled);
      },
      shown: (_target, version) => String(version.digest),
    });
  }

  /** The task list of every published shared container, as last read. */
  published(
    connections: readonly PublishedConnection[],
    me: Person,
  ): WorldShareTasks {
    return {
      me,
      hosts: this.watch
        .observe(connections)
        .map(({ target, version, read }) => ({
          ...target,
          state: read.state,
          as_of: read.as_of,
          revision: version?.file.revision ?? null,
          tasks: version?.file.tasks ?? [],
          ...(read.reason ? { reason: read.reason } : {}),
        })),
    };
  }

  /** The newest version for a target, if read on its generation. */
  current(target: ShareTarget): ShareTasksVersion | null {
    return this.watch.current(target);
  }

  /** A command wrote this version: World has seen its runs from now on. */
  remember(target: ShareTarget, version: ShareTasksVersion): void {
    this.watch.remember(target, version);
    this.runsOver(target, version.file.tasks);
  }

  reconcile(): void {
    this.watch.reconcile();
  }

  stop(): void {
    this.watch.stop();
  }

  /** From now on each read first settles this World's own task attempts. */
  settleAttemptsWith(attempts: NonNullable<ShareTaskWatch["attempts"]>): void {
    this.attempts = attempts;
  }

  /**
   * A run this World started whose terminal the file does not name yet (its
   * write met conflicts or got no answer): the next read writes it.
   */
  bindLater(target: ShareTarget, run: UnboundRun): void {
    this.unbound.push({ ...target, ...run });
  }

  /**
   * Name the terminals of this World's own started runs and clear the runs
   * that are over; returns the version World now holds.
   */
  private async settleRuns(
    target: ShareTarget,
    host: ShareHost,
    read: ShareTasksVersion,
  ): Promise<ShareTasksVersion> {
    const waiting = this.unbound.filter(
      (run) => targetKey(run) === targetKey(target),
    );
    const over = this.runsOver(target, read.file.tasks);
    if (!waiting.length && !over.size) return read;
    const update = await shareTasksFile.update(host, (file) => ({
      file: {
        ...file,
        tasks: file.tasks.map((task) => {
          const { run } = task;
          if (!run) return task;
          const started = waiting.find(
            (each) =>
              each.taskId === task.id &&
              each.startedAt === run.startedAt &&
              each.claim === run.claim &&
              samePerson(each.by, run.by),
          );
          if (started)
            return settled(task, {
              kind: "bind_run",
              startedAt: run.startedAt,
              claim: run.claim,
              terminal: started.terminal,
            });
          // Only the very run this World has watched is cleared, not one
          // claimed or bound since the read.
          return over.has(runKey(target, task.id, run))
            ? settled(task, {
                kind: "end_run",
                startedAt: run.startedAt,
                claim: run.claim,
              })
            : task;
        }),
      },
      result: null,
    }));
    // Another World kept writing: the next read tries again.
    if (update.status === "conflict") return shareTasksFile.read(host);
    this.unbound = this.unbound.filter((run) => !waiting.includes(run));
    return update.version;
  }

  /** The runs this World may call over now, by `runKey`. */
  private runsOver(
    target: ShareTarget,
    tasks: readonly ShareTask[],
  ): ReadonlySet<string> {
    const now = this.ports.now();
    const live = this.watch.live(target);
    const seen = new Set<string>();
    const over = new Set<string>();
    for (const task of tasks) {
      if (!task.run) continue;
      const key = runKey(target, task.id, task.run);
      seen.add(key);
      const age = this.runsSeen.age(key, now);
      if (live && age >= SHARE_RUN_GRACE_MS && runOver(live, task.run))
        over.add(key);
    }
    this.runsSeen.retain(targetKey(target), seen);
    return over;
  }
}
