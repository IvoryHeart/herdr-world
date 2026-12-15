import type { Scheduler } from "../service/ports";
import {
  HarnessWatch,
  hostHarnessReader,
  hostLaunchSweeper,
  hostSkillTeacher,
} from "./harness-watch";
import { watchPublishedHosts } from "./host-watch";
import { memoryKey } from "../features/memory/register";
import { MemoryWatch, type MemoryShelves } from "./memory-watch";
import { PullRequestWatch, roomPullRequestReader } from "./pull-request-watch";
import { type ShareCoreServices, shareHosts } from "../share/hosts";
import { shareSource } from "../share/source";
import type { ShareWorldId } from "../share/world-id";
import type { Clock } from "../service/clock";

type HostWatchDeps<Runtime extends { operations: unknown }> = Parameters<
  typeof watchPublishedHosts<Runtime>
>[0];
type Lease = { generation: number; isCurrent(): boolean; runtime: unknown };
type RoomHosts<CoreLease extends Lease> = Parameters<
  typeof roomPullRequestReader<CoreLease>
>[0];
type HarnessHosts = Parameters<typeof hostHarnessReader>[0];

/**
 * What World watches while a browser is connected: every ready host, re-read
 * (server/src/world/host-watch.ts), and each room's pull request, looked up on
 * the room's own host (server/src/world/pull-request-watch.ts, 10.2), and each
 * host's harnesses (server/src/world/harness-watch.ts) and Library shelves
 * (server/src/world/memory-watch.ts), and each shared container's tasks file
 * and drivers file (server/src/share/tasks/watch.ts, share/drivers/watch.ts). They run only while
 * `watching()` holds and start or stop together; a new host generation's
 * harnesses are read at once.
 */
export function watchWorld<
  Runtime extends { operations: unknown },
  CoreLease extends Lease,
>(
  deps: Omit<HostWatchDeps<Runtime>, "hosts" | "announce"> & {
    scheduler: Scheduler;
    /** Wall time for timestamps; elapsed (monotonic) time for leases. */
    clock: Pick<Clock, "now" | "monotonic">;
    watching(): boolean;
    hosts: HostWatchDeps<Runtime>["hosts"] &
      RoomHosts<CoreLease>["tui"] &
      HarnessHosts["tui"];
    core: RoomHosts<CoreLease>["core"] &
      HarnessHosts["core"] &
      ShareCoreServices;
    /** This World instance, whose per-launch files a host sweep may delete. */
    world?: string;
    /** Who this World is in its shares; absent where nothing is shared. */
    shareWorld?: ShareWorldId;
    /** Tells every browser; a re-read that advanced the revision is announced. */
    broadcast(line: string, kind: "world-invalidation"): void;
    /** A published pull request changed: advance World's revision. */
    publish(): void;
    /** World's connections now, for a launch-file sweep with no browser. */
    connections?: ConstructorParameters<typeof HarnessWatch>[0]["connections"];
    /** World's features; its Library lists a host's memory files. */
    features?():
      | {
          get(key: typeof memoryKey): {
            call(
              action: "list",
              params: Record<string, unknown>,
            ): Promise<unknown>;
          };
        }
      | null
      | undefined;
  },
) {
  const now = () => deps.clock.now();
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
    now,
    watching: deps.watching,
    read: roomPullRequestReader({ tui: deps.hosts, core: deps.core }),
    publish: deps.publish,
  });
  const harnesses = new HarnessWatch({
    scheduler: deps.scheduler,
    now,
    watching: deps.watching,
    read: hostHarnessReader({
      ...(deps.world ? { world: deps.world } : {}),
      tui: deps.hosts,
      core: deps.core,
      watching: deps.watching,
    }),
    publish: deps.publish,
    ...(deps.connections ? { connections: deps.connections } : {}),
    sweep: hostLaunchSweeper({
      ...(deps.world ? { world: deps.world } : {}),
      tui: deps.hosts,
      core: deps.core,
    }),
  });
  const library = new MemoryWatch({
    scheduler: deps.scheduler,
    now,
    watching: deps.watching,
    async list(target) {
      const memory = deps.features?.()?.get(memoryKey);
      if (!memory) return null;
      return (await memory.call("list", {
        connection_id: target.connection_id,
        connection_generation: target.generation,
      })) as MemoryShelves;
    },
    publish: deps.publish,
  });
  const shareTasks = deps.shareWorld
    ? shareSource(
        {
          scheduler: deps.scheduler,
          now,
          elapsed: () => deps.clock.monotonic(),
          watching: deps.watching,
          publish: deps.publish,
        },
        shareHosts(deps.core),
        deps.shareWorld,
      )
    : null;
  return {
    pullRequests,
    harnesses,
    /** What World publishes from these watches (towns-per-host 2.7). */
    published: {
      pullRequests,
      harnesses,
      library,
      ...(shareTasks ? { shareTasks } : {}),
    },
    /** Teach a skill on a connection's own host (agent-university D12). */
    teach: hostSkillTeacher({ tui: deps.hosts, core: deps.core }),
    reconcile() {
      hosts.reconcile();
      pullRequests.reconcile();
      harnesses.reconcile();
      library.reconcile();
      shareTasks?.watch.reconcile();
      shareTasks?.drivers.reconcile();
    },
    stop() {
      hosts.stop();
      pullRequests.stop();
      harnesses.stop();
      library.stop();
      shareTasks?.watch.stop();
      shareTasks?.drivers.stop();
    },
  };
}
