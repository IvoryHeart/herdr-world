/**
 * Driving a share's terminals composed over the service (openspec
 * share-world, task 5.1): the watch that reads and renews each shared
 * container's drivers file (`watch.ts`, made by `world/world-watches.ts`),
 * the driver commands, and the check every input into a shared container
 * passes (`gate.ts`). `world.snapshot` publishes `published()` as
 * `share_drivers`; `world.command` sends `commands`.
 */

import type { Person } from "../../../../shared/shareTasks";
import type { ShareChangePorts } from "../change";
import { randomName } from "../random-name";
import { createShareDriverCommands } from "./commands";
import { type SharedInputGate, shareInputCheck } from "./gate";
import type { ShareDriverWatch } from "./watch";

/** See the module note. */
export function composeShareDrivers(
  ports: ShareChangePorts & {
    watch: ShareDriverWatch;
    /** This World's person, as last known. */
    me(): Person;
    /** The check the runtimes ask before any input; none in test doubles. */
    gate: SharedInputGate | null;
  },
) {
  ports.gate?.open(shareInputCheck(ports));
  return {
    commands: createShareDriverCommands({
      ...ports,
      newLease: () => randomName(16),
    }),
    /** Who drives in every shared container. */
    published: (connections: Parameters<ShareDriverWatch["published"]>[0]) =>
      ports.watch.published(connections),
  };
}

export type ShareDriversService = ReturnType<typeof composeShareDrivers>;
