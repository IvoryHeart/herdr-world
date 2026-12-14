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
import type { DriveLimits } from "../grants/drive-limits";
import {
  createShareDriverCommands,
  type ShareDriverCommand,
  type ShareDriverResult,
} from "./commands";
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
    /** What a grant limits the recipient of a share to; null without shares. */
    limits?(): DriveLimits | null;
  },
) {
  const { watch } = ports;
  const limits = () => ports.limits?.() ?? null;
  const check = shareInputCheck(ports);
  ports.gate?.open((input) => {
    const refusal = check(input);
    if (refusal) return refusal;
    // The grant may have been lowered since this World took the terminal.
    const hold = watch.holds.current(input, input.terminal, ports.now());
    return limits()?.scopes(input.connection_id, hold?.scopes ?? []) ?? null;
  });
  const commands = createShareDriverCommands({
    ...ports,
    newLease: () => randomName(16),
  });
  return {
    commands: {
      /** The command, once the share's grant allows it. */
      async submit(command: ShareDriverCommand): Promise<ShareDriverResult> {
        const detail = limits()?.command(command) ?? null;
        return detail
          ? { id: command.id, state: "refused", detail }
          : commands.submit(command);
      },
    },
    /** Who drives in every shared container. */
    published: (connections: Parameters<ShareDriverWatch["published"]>[0]) =>
      watch.published(connections),
  };
}

export type ShareDriversService = ReturnType<typeof composeShareDrivers>;
