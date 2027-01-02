import type { Scheduler } from "../service/ports";
import type { AgentActivityCache } from "./agent-activity-cache";
import { hostReader } from "./host-read";
import type { HostReader } from "./snapshot-types";

/**
 * How often World re-reads its hosts while a browser shows them.
 * @internal
 */
export const HOST_WATCH_MS = 5_000;

/**
 * Some host facts change without a runtime event: session activity, Git
 * status and endpoint availability. While a browser is connected, World
 * re-reads its Herdr TUI hosts every five seconds, one read at a time, and
 * announces a new revision only when a published fact changed. With no
 * browser connected nothing is read.
 */
export class HostWatch {
  private timer: { cancel(): void } | undefined;
  private running = false;
  private stopped = false;

  constructor(
    private readonly deps: {
      scheduler: Scheduler;
      /** True while at least one browser is connected. */
      watching(): boolean;
      /** Re-read the hosts; true when the published revision advanced. */
      reread(): Promise<boolean>;
      /** Tell every browser World has a new revision. */
      announce(): void;
    },
  ) {}

  /** Start or stop with the browser count. */
  reconcile(): void {
    if (this.stopped || this.running) return;
    if (!this.deps.watching()) {
      this.timer?.cancel();
      this.timer = undefined;
      return;
    }
    if (this.timer) return;
    // The callback returns the read, so a test scheduler can await it.
    const timer = this.deps.scheduler.schedule(
      (() => {
        if (this.timer === timer) this.timer = undefined;
        return this.tick();
      }) as () => void,
      HOST_WATCH_MS,
    );
    timer.unref?.();
    this.timer = timer;
  }

  stop(): void {
    this.stopped = true;
    this.timer?.cancel();
    this.timer = undefined;
  }

  private async tick(): Promise<void> {
    if (this.stopped || !this.deps.watching()) return;
    this.running = true;
    try {
      if ((await this.deps.reread()) && !this.stopped) this.deps.announce();
    } catch {
      // A failed host read is published as that host's error; retry next time.
    } finally {
      this.running = false;
      this.reconcile();
    }
  }
}

/**
 * World's host reads: Herdr TUI hosts are read with their enriched lists and
 * geometry, and while a browser is connected every ready host is re-read each
 * tick; the revision is announced only when it advanced.
 */
export function watchPublishedHosts<
  Runtime extends { operations: unknown },
>(deps: {
  scheduler: Scheduler;
  watching(): boolean;
  /** The Herdr TUI connections. */
  hosts: {
    has(connectionId: string): boolean;
    list(): readonly { id: string; state: string }[];
  };
  activity: AgentActivityCache;
  snapshots: {
    readWith(reader: HostReader<Runtime>): void;
    currentRevision(): number;
    expire(connectionId: string): void;
    reread(): Promise<unknown>;
  };
  announce(revision: number): void;
}): HostWatch {
  const { snapshots, hosts } = deps;
  snapshots.readWith(
    hostReader<Runtime>({
      tui: (id) => hosts.has(id),
      activity: deps.activity,
      scheduler: deps.scheduler,
      // Agents' turn times that came after their host's read.
      late(id) {
        snapshots.expire(id);
        if (deps.watching()) void reread().catch(() => {});
      },
    }),
  );
  /** Reads what is due; announces a revision only when it advanced. */
  const reread = async () => {
    const before = snapshots.currentRevision();
    await snapshots.reread();
    if (snapshots.currentRevision() !== before)
      deps.announce(snapshots.currentRevision());
  };
  const watch = new HostWatch({
    scheduler: deps.scheduler,
    watching: deps.watching,
    async reread() {
      const before = snapshots.currentRevision();
      for (const host of hosts.list())
        if (host.state === "ready") snapshots.expire(host.id);
      await snapshots.reread();
      return snapshots.currentRevision() !== before;
    },
    announce: () => deps.announce(snapshots.currentRevision()),
  });
  watch.reconcile();
  return watch;
}
