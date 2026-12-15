/**
 * The watches of every shared container's files (openspec share-world, D2;
 * tasks 2.5 and 5.1), made once over the containers' own hosts: World's
 * watches run them (`world/world-watches.ts`) and the service publishes and
 * changes them (`tasks/compose.ts`, `drivers/compose.ts`).
 */

import { ShareDriverWatch } from "./drivers/watch";
import type { ShareHosts } from "./hosts";
import type { ShareWatchPorts } from "./state-watch";
import { ShareTaskWatch } from "./tasks/watch";
import type { ShareWorldId } from "./world-id";

/** What World's watches provide: each file's watch and their hosts. */
export type ShareSource = {
  watch: ShareTaskWatch;
  /** Who drives each shared container's terminals (`drivers/watch.ts`). */
  drivers: ShareDriverWatch;
  hosts: ShareHosts;
  /** Who this World is in its shares. */
  identity: ShareWorldId;
};

/** The watches of every shared container's files, over its own host. */
export function shareSource(
  ports: Pick<
    ShareWatchPorts,
    "scheduler" | "now" | "elapsed" | "watching" | "publish"
  >,
  hosts: ShareHosts,
  identity: ShareWorldId,
): ShareSource {
  const shared = {
    ...ports,
    shared: hosts.shared,
    host: hosts.host,
    generation: hosts.generation,
  };
  const watch = new ShareTaskWatch(shared);
  return {
    watch,
    drivers: new ShareDriverWatch(shared, watch, identity.world),
    hosts,
    identity,
  };
}
