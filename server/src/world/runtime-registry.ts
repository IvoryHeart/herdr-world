import type { RuntimeObservationReader } from "../adapters/runtime-ports";
import type {
  ConnectionRuntime,
  ReadyRuntimeLease,
} from "../connections/manager";
import type { ConnectionId, ConnectionStatus } from "../connections/types";
import type { WorldHost } from "../../../shared/hosts";
import type { RuntimeDescriptor } from "../../../shared/runtimeAbilities";
import {
  runtimeDescriptor,
  registerRuntimeDescriptor,
  registeredRuntime,
} from "../../../shared/runtimeAbilities";

export type WorldRuntimeStatus = ConnectionStatus & {
  runtime?: string;
  support?: RuntimeDescriptor;
};

type Manager<Runtime extends ConnectionRuntime> = {
  list(): ConnectionStatus[];
  has(connectionId: ConnectionId): boolean;
  status(connectionId: ConnectionId): ConnectionStatus;
  readyRuntimeLease(
    connectionId: ConnectionId,
  ): ReadyRuntimeLease<Runtime> | null;
};

type Observed = ConnectionRuntime & { operations: RuntimeObservationReader };

/**
 * Every observed connection for World's aggregate read model: Herdr's (TUI)
 * and herdr-core's, side by side. Each keeps its own manager, generation and
 * identity; a lease is only ever taken from the manager that owns the ID, so
 * a core observation can never be answered by a TUI runtime or the reverse.
 * Only reads go through here: every control still resolves its runtime from
 * its own manager.
 */
export type WorldRuntimeProvider<Runtime extends Observed = Observed> = {
  descriptor: RuntimeDescriptor;
  manager: Manager<Runtime>;
};
export function worldRuntimeRegistry<Runtime extends Observed>(
  providers: readonly WorldRuntimeProvider<Runtime>[],
  hosts?: () => WorldHost[],
): ReturnType<typeof buildRegistry<Runtime>>;
/** Legacy caller compatibility; production registers the provider list. */
export function worldRuntimeRegistry<
  Tui extends Observed,
  Core extends Observed,
>(
  tui: Manager<Tui>,
  core: Manager<Core>,
  hosts?: () => WorldHost[],
): ReturnType<typeof buildRegistry<Tui | Core>>;
export function worldRuntimeRegistry(
  providers: readonly WorldRuntimeProvider[] | Manager<Observed>,
  hostsOrCore?: (() => WorldHost[]) | Manager<Observed>,
  hosts?: () => WorldHost[],
) {
  return Array.isArray(providers)
    ? buildRegistry(providers, hostsOrCore as (() => WorldHost[]) | undefined)
    : buildRegistry(
        [
          {
            descriptor: runtimeDescriptor("herdr")!,
            manager: providers as Manager<Observed>,
          },
          {
            descriptor: runtimeDescriptor("herdr-core")!,
            manager: hostsOrCore as Manager<Observed>,
          },
        ],
        hosts,
      );
}
function buildRegistry<Runtime extends Observed>(
  providers: readonly WorldRuntimeProvider<Runtime>[],
  hosts?: () => WorldHost[],
) {
  for (const provider of providers)
    if (!registeredRuntime(provider.descriptor.kind))
      registerRuntimeDescriptor(provider.descriptor);
  const owner = (id: ConnectionId) => {
    const owners = providers.filter((provider) => provider.manager.has(id));
    if (owners.length > 1) throw new Error(`ambiguous connection: ${id}`);
    return owners[0]?.manager ?? null;
  };
  return {
    ...(hosts ? { hosts } : {}),
    list(): WorldRuntimeStatus[] {
      return providers.flatMap(({ descriptor, manager }) =>
        manager.list().map((status) => {
          owner(status.id);
          return {
            ...status,
            ...(descriptor.kind === "herdr"
              ? {}
              : { runtime: descriptor.kind }),
            support: descriptor,
          };
        }),
      );
    },
    has: (id: ConnectionId) => owner(id) !== null,
    status(id: ConnectionId): ConnectionStatus {
      const manager = owner(id);
      if (!manager) throw new Error(`unknown connection: ${id}`);
      return manager.status(id);
    },
    readyRuntimeLease(id: ConnectionId): ReadyRuntimeLease<Runtime> | null {
      const manager = owner(id);
      if (!manager) throw new Error(`unknown connection: ${id}`);
      return manager.readyRuntimeLease(id);
    },
  };
}

/** An observer called only for connections `manager` owns. */
export function ownedBy<Rest extends unknown[]>(
  manager: { has(connectionId: ConnectionId): boolean },
  observe: (connectionId: string, ...rest: Rest) => unknown,
) {
  return (connectionId: string, ...rest: Rest): void => {
    if (manager.has(connectionId)) void observe(connectionId, ...rest);
  };
}
