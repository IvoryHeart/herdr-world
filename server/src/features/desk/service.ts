import type { ServerWebSocket } from "bun";
import type { FeatureKernel } from "../contract";
import { createWorldDeskService } from "../../world/desk-service";
import { DeskWatches } from "../../world/desk-watches";
import { readDeskWatch } from "../../world/desk-watch-read";
import { WorldFinishes } from "../../world/world-finishes";
import type { DeskIdentity } from "../../../../shared/deskState";

export function createDesk(
  kernel: Pick<
    FeatureKernel,
    "clients" | "scheduler" | "send" | "connections"
  > & {
    /** Desk's records changed; every browser has been told. */
    changed?: () => void;
  },
) {
  const service = createWorldDeskService((line) => {
    for (const socket of kernel.clients)
      kernel.send(socket, line, "world-desk");
    kernel.changed?.();
  });
  const watches = new DeskWatches<ServerWebSocket<unknown>>({
    scheduler: kernel.scheduler,
    lease(target) {
      const lease = kernel
        .connections()
        .readyRuntimeLease(target.connection_id);
      if (
        !lease ||
        lease.generation !== target.connection_generation ||
        !lease.isCurrent()
      )
        return null;
      return {
        isCurrent: lease.isCurrent,
        read: (kind, target) =>
          readDeskWatch(lease.runtime, kind, target, lease.isCurrent),
      };
    },
    send: (socket, control) =>
      kernel.send(socket, JSON.stringify({ control }), "world-desk-reads"),
  });
  // What the service's reads saw of each agent, on both runtimes: finishes,
  // their review where Desk has no stop, and waiting starts (#1694).
  const finishes = new WorldFinishes();
  return {
    service,
    watches,
    finishes,
    /** A review mark of a finish only the service's reads saw. */
    reviewFinish(identity: DeskIdentity, stop: string, reviewed: boolean) {
      if (!finishes.review(identity, stop, reviewed)) return false;
      kernel.changed?.();
      return true;
    },
  };
}
