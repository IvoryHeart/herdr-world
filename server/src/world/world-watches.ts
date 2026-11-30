import type { Scheduler } from "../service/ports";
import { watchPublishedHosts } from "./host-watch";
import { PullRequestWatch, roomPullRequestReader } from "./pull-request-watch";

type HostWatchDeps<Runtime extends { operations: unknown }> = Parameters<
  typeof watchPublishedHosts<Runtime>
>[0];
type Lease = { generation: number; isCurrent(): boolean; runtime: unknown };
type RoomHosts<CoreLease extends Lease> = Parameters<
  typeof roomPullRequestReader<CoreLease>
>[0];

/**
 * What World watches while a browser is connected: every ready host, re-read
 * (server/src/world/host-watch.ts), and each room's pull request, looked up on
 * the room's own host (server/src/world/pull-request-watch.ts, 10.2). Both run
 * only while `watching()` holds and start or stop together.
 */
export function watchWorld<
  Runtime extends { operations: unknown },
  CoreLease extends Lease,
>(
  deps: Omit<HostWatchDeps<Runtime>, "hosts" | "announce"> & {
    scheduler: Scheduler;
    now(): number;
    watching(): boolean;
    hosts: HostWatchDeps<Runtime>["hosts"] & RoomHosts<CoreLease>["tui"];
    core: RoomHosts<CoreLease>["core"];
    /** Tells every browser; a re-read that advanced the revision is announced. */
    broadcast(line: string, kind: "world-invalidation"): void;
    /** A published pull request changed: advance World's revision. */
    publish(): void;
  },
) {
  const hosts = watchPublishedHosts<Runtime>({
    ...deps,
    announce: (revision) =>
      deps.broadcast(
        JSON.stringify({ control: { type: "world_invalidated", revision } }),
        "world-invalidation",
      ),
  });
  const pullRequests = new PullRequestWatch({
    scheduler: deps.scheduler,
    now: deps.now,
    watching: deps.watching,
    read: roomPullRequestReader({ tui: deps.hosts, core: deps.core }),
    publish: deps.publish,
  });
  return {
    pullRequests,
    reconcile() {
      hosts.reconcile();
      pullRequests.reconcile();
    },
    stop() {
      hosts.stop();
      pullRequests.stop();
    },
  };
}
