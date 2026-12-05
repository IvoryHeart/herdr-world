import type { ServerWebSocket } from "bun";
import type { FeatureKernel } from "../contract";
import { createWorldDeskService } from "../../world/desk-service";
import { DeskWatches } from "../../world/desk-watches";
import { readDeskWatch } from "../../world/desk-watch-read";
import { WorldFinishes, type TurnStore } from "../../world/world-finishes";
import type { DeskIdentity } from "../../../../shared/deskState";

export function createDesk(
  kernel: Pick<
    FeatureKernel,
    "clients" | "scheduler" | "send" | "connections"
  > &
    Partial<Pick<FeatureKernel, "core">> & {
      /** Desk's records changed; every browser has been told. */
      changed?: () => void;
      /** Where herdr-core agents' turns outlive a World restart (#1756). */
      turns?: TurnStore;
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
  // their review where Desk has no stop, and waiting starts (#1694);
  // herdr-core agents' turns are saved across a restart (#1756).
  const finishes = new WorldFinishes(undefined, kernel.turns);
  // A review is admitted only while its host is ready at the identity's
  // generation now, on the manager that owns the connection: an offline or
  // stale host, or one reconnected since World's last read, refuses it
  // before the mark, whatever that read saw.
  const hostCurrent = ({
    connection_id,
    connection_generation,
  }: DeskIdentity) => {
    const tui = kernel.connections();
    const core = kernel.core?.();
    const lease = tui?.has(connection_id)
      ? tui.readyRuntimeLease(connection_id)
      : core?.has(connection_id)
        ? core.readyRuntimeLease(connection_id)
        : null;
    return (
      !!lease && lease.generation === connection_generation && lease.isCurrent()
    );
  };
  return {
    service,
    watches,
    finishes,
    /** A review mark of a finish only the service's reads saw. */
    reviewFinish(identity: DeskIdentity, stop: string, reviewed: boolean) {
      if (!hostCurrent(identity) || !finishes.review(identity, stop, reviewed))
        return false;
      kernel.changed?.();
      return true;
    },
  };
}
