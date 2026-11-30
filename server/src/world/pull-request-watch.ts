import type { PullRequestSummary } from "../../../shared/pullRequest";
import {
  nextPullRequest,
  type WorldPullRequest,
} from "../../../shared/worldPullRequests";
import type { Scheduler } from "../service/ports";

/**
 * How often World looks up each room's pull request again while a browser is
 * connected. A pull request's state changes on the scale of minutes.
 * @internal
 */
export const PULL_REQUEST_WATCH_MS = 60_000;
/** Lookups run at most this many at a time; they call `gh` or `glab`. */
const READS_AT_ONCE = 4;

/** A room as a publication carries it, as far as this reads it. */
type PublishedConnection = {
  connection_id: string;
  generation: number;
  stale?: boolean;
  snapshot: { workspaces: Record<string, unknown>[] } | null;
};

/** One room's branch whose pull request World looks up. */
export type PullRequestTarget = {
  connection_id: string;
  generation: number;
  workspace_id: string;
  branch: string;
};

type Entry = {
  branch: string;
  summary: WorldPullRequest["summary"] | null;
  readAt: number;
};

const keyOf = (target: Omit<PullRequestTarget, "branch">) =>
  JSON.stringify([
    target.connection_id,
    target.generation,
    target.workspace_id,
  ]);

/** What a badge shows; the refresh time alone is no change. */
const shown = (summary: WorldPullRequest["summary"] | null) =>
  summary ? JSON.stringify({ ...summary, refreshedAt: undefined }) : "";

/**
 * Each published room's pull request (world-one-object 10.2): World looks up
 * the open pull or merge request of every room's branch on the room's own
 * connection and generation, once when the branch first appears or changes
 * and then every minute while a browser is connected, and publishes the ones
 * found as `pull_requests`. A failed lookup keeps the last one found, marked
 * stale; only a changed pull request advances the revision. With no browser
 * connected nothing is looked up.
 */
export class PullRequestWatch {
  private targets = new Map<string, PullRequestTarget>();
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
       * Look up one room's pull request on its own connection and
       * generation; null when that generation is no longer current.
       */
      read(target: PullRequestTarget): Promise<PullRequestSummary | null>;
      /** A published pull request changed: advance World's revision. */
      publish(): void;
    },
  ) {}

  /**
   * The rooms a publication carries, with each one's pull request as World
   * last found it. A new room or branch is looked up at once.
   */
  published(connections: readonly PublishedConnection[]): WorldPullRequest[] {
    const targets = new Map<string, PullRequestTarget>();
    // Rooms shown with their last pull request, and why it is not current.
    const shownRooms = new Map<
      string,
      { target: PullRequestTarget; stale?: string }
    >();
    let fresh = false;
    for (const connection of connections) {
      for (const workspace of connection.snapshot?.workspaces ?? []) {
        const worktree = workspace.worktree as
          | { git_status?: { branch?: unknown; error?: unknown } | null }
          | null
          | undefined;
        if (!worktree) continue;
        const room = {
          connection_id: connection.connection_id,
          generation: connection.generation,
          workspace_id: String(workspace.workspace_id),
        };
        const key = keyOf(room);
        const status = worktree.git_status;
        const branch = status?.branch;
        if (typeof branch !== "string" || !branch || status?.error) {
          // Git status is unavailable for now: the branch is unknown, so
          // nothing is looked up, and the last pull request found for the
          // room's last known branch stays, marked stale.
          const last = this.entries.get(key);
          if (last)
            shownRooms.set(key, {
              target: { ...room, branch: last.branch },
              stale: "Git branch status is temporarily unavailable.",
            });
          continue;
        }
        const target = { ...room, branch };
        targets.set(key, target);
        shownRooms.set(key, {
          target,
          ...(connection.stale
            ? { stale: "Waiting for the connection to recover." }
            : {}),
        });
        if (this.entries.get(key)?.branch !== branch) fresh = true;
      }
    }
    this.targets = targets;
    for (const key of this.entries.keys())
      if (!shownRooms.has(key)) this.entries.delete(key);
    if (fresh) this.soon();
    const published: WorldPullRequest[] = [];
    for (const [key, { target, stale }] of shownRooms) {
      const entry = this.entries.get(key);
      if (!entry?.summary || entry.branch !== target.branch) continue;
      published.push({
        ...target,
        summary:
          stale && !entry.summary.stale
            ? { ...entry.summary, stale: { message: stale } }
            : entry.summary,
      });
    }
    return published;
  }

  /** Start or stop with the browser count. */
  reconcile(): void {
    if (this.stopped || this.running) return;
    if (!this.deps.watching() || this.targets.size === 0) {
      this.timer?.cancel();
      this.timer = undefined;
      return;
    }
    if (!this.timer) this.schedule(this.nextDelay());
  }

  /**
   * Until the first room is due again: each room keeps its own minute, so a
   * room looked up early (a new branch) never postpones the others.
   */
  private nextDelay() {
    const now = this.deps.now();
    let delay = PULL_REQUEST_WATCH_MS;
    for (const [key, target] of this.targets) {
      const entry = this.entries.get(key);
      if (entry?.branch !== target.branch) return 0;
      delay = Math.min(
        delay,
        Math.max(0, entry.readAt + PULL_REQUEST_WATCH_MS - now),
      );
    }
    return delay;
  }

  stop(): void {
    this.stopped = true;
    this.timer?.cancel();
    this.timer = undefined;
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
    // The callback returns the lookups, so a test scheduler can await them.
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
    if (this.stopped || !this.deps.watching()) return;
    this.running = true;
    let changed = false;
    try {
      const now = this.deps.now();
      const due = [...this.targets].filter(([key, target]) => {
        const entry = this.entries.get(key);
        return (
          !entry ||
          entry.branch !== target.branch ||
          now - entry.readAt >= PULL_REQUEST_WATCH_MS
        );
      });
      const queue = due.values();
      const worker = async () => {
        for (const [key, target] of queue) {
          if (this.stopped) return;
          let status: PullRequestSummary | null;
          try {
            status = await this.deps.read(target);
          } catch {
            status = {
              state: "error",
              message: "PR/MR status request failed. Check the connection.",
              retryable: true,
              refreshedAt: new Date(this.deps.now()).toISOString(),
            };
          }
          // A room that left or changed branch meanwhile keeps nothing from
          // this lookup; its new branch is looked up on its own.
          if (this.targets.get(key)?.branch !== target.branch) continue;
          const previous = this.entries.get(key);
          const before =
            previous?.branch === target.branch ? previous.summary : null;
          // A generation that is no longer current answers nothing: the room
          // keeps what it had until the next publication drops it.
          const summary =
            status === null ? before : nextPullRequest(before, status);
          if (shown(summary) !== shown(before)) changed = true;
          this.entries.set(key, {
            branch: target.branch,
            summary,
            readAt: this.deps.now(),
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

type PullRequestReader = {
  readWorkspacePullRequest(
    params: Record<string, unknown>,
  ): Promise<PullRequestSummary>;
};
type Lease<Runtime> = {
  generation: number;
  isCurrent(): boolean;
  runtime: Runtime;
};

/**
 * A room's pull request looked up on that room's own runtime: the Herdr TUI
 * connection's or the herdr-core host's, at the target's generation and
 * never another (null when that generation is gone).
 */
export function roomPullRequestReader<CoreLease extends Lease<unknown>>(hosts: {
  tui: {
    has(id: string): boolean;
    readyRuntimeLease(id: string): Lease<{ files: PullRequestReader }> | null;
  };
  core?: () =>
    | {
        manager: {
          has(id: string): boolean;
          readyRuntimeLease(id: string): CoreLease | null;
        };
        hostRuntime(lease: CoreLease): { files: PullRequestReader };
      }
    | null
    | undefined;
}) {
  return async (target: PullRequestTarget) => {
    const params = {
      workspace_id: target.workspace_id,
      branch: target.branch,
      latest: true,
      summary: true,
    };
    const core = hosts.core?.();
    let files: PullRequestReader;
    let current: () => boolean;
    if (hosts.tui.has(target.connection_id)) {
      const lease = hosts.tui.readyRuntimeLease(target.connection_id);
      if (!lease?.isCurrent() || lease.generation !== target.generation)
        return null;
      files = lease.runtime.files;
      current = () => lease.isCurrent();
    } else if (core?.manager.has(target.connection_id)) {
      const lease = core.manager.readyRuntimeLease(target.connection_id);
      if (!lease?.isCurrent() || lease.generation !== target.generation)
        return null;
      files = core.hostRuntime(lease).files;
      current = () => lease.isCurrent();
    } else return null;
    const status = await files.readWorkspacePullRequest(params);
    return current() ? status : null;
  };
}
