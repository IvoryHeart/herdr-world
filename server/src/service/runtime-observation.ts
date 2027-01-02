import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import type { ConnectionProfileService } from "../connections/profile-service";
import { worldRuntimeRegistry } from "../world/runtime-registry";
import {
  createTmuxProvider,
  observationProviders,
  runtimeProcessReader,
} from "./tmux-provider";
import type { TmuxRuntime } from "../tmux/runtime";

/** Service-owned observation and identity readers for the registered providers. */
export function composeRuntimeObservation(
  args: Parameters<typeof createTmuxProvider>[0] & {
    tui: ConnectionManager<LegacyConnectionRuntime>;
    core: ConnectionManager<CoreConnectionRuntime>;
    profiles(): Pick<ConnectionProfileService, "hosts">;
  },
) {
  const tmux = createTmuxProvider(args);
  const observedConnections = worldRuntimeRegistry<
    LegacyConnectionRuntime | CoreConnectionRuntime | TmuxRuntime
  >(observationProviders(args.tui, args.core, tmux.manager), () =>
    args.profiles().hosts.list(),
  );
  return {
    tmux,
    observedConnections,
    identityReaders: {
      runtimeKind: (id: string) =>
        observedConnections.list().find((entry) => entry.id === id)?.runtime ??
        "herdr",
      processReader: (id: string, generation: number) =>
        runtimeProcessReader(observedConnections, id, generation),
      sameHost: (a: string, b: string) =>
        args
          .profiles()
          .hosts.list()
          .some(
            (host) =>
              host.connection_ids.includes(a) &&
              host.connection_ids.includes(b),
          ),
    },
  };
}
