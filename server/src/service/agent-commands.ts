import type { Scheduler } from "./clock";
import { createWorldCliService } from "../world/world-cli-service";
import { coreAgentWrites } from "../herdr-core/agent-writes";
import { resolveCoreExecutable } from "../herdr-core/host";
import { productionAdapterDescriptors } from "../adapters/registry";
import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { CORE_AGENT_CAPABILITIES } from "../herdr-core/host-runtime";
import type { CoreRpcServices } from "../rpc/core";
import { createAgentCommands } from "../world/agent-commands";
import type { WorldSnapshotResult } from "../world/snapshot";

/** Adapt each exact runtime lease once; World owns targeting and publication. */
function composeAgentCommands(deps: {
  connections(): Pick<
    ConnectionManager<LegacyConnectionRuntime>,
    "has" | "readyRuntimeLease"
  >;
  core(): CoreRpcServices;
  scheduler?: Scheduler;
  snapshots(): {
    snapshot(params: Record<string, never>): Promise<WorldSnapshotResult>;
  } | null;
}) {
  return createAgentCommands({
    snapshot: async () => {
      const snapshots = deps.snapshots();
      if (!snapshots) throw new Error("World snapshot service is unavailable");
      return snapshots.snapshot({});
    },
    capabilities: (kind) =>
      kind === "herdr-core"
        ? CORE_AGENT_CAPABILITIES
        : productionAdapterDescriptors().find(
            (descriptor) => descriptor.kind === kind,
          )?.agentCommands,
    lease: (id) => {
      const core = deps.core();
      if (core.manager.has(id)) {
        const lease = core.manager.readyRuntimeLease(id);
        return (
          lease && {
            ...lease,
            get operations() {
              return {
                ...core.hostRuntime(lease).operations,
                ...coreAgentWrites(
                  lease,
                  {
                    topology: core.topology,
                    resolveExecutable: (kind) => {
                      const host = core.host(id);
                      if (!host)
                        throw new Error("World cannot reach that host");
                      return resolveCoreExecutable(host, kind);
                    },
                  },
                  deps.scheduler,
                ),
              };
            },
            version: lease.runtime.core.version,
          }
        );
      }
      const connections = deps.connections();
      if (!connections.has(id)) return null;
      const lease = connections.readyRuntimeLease(id);
      return lease && { ...lease, operations: lease.runtime.operations };
    },
  });
}

/** Keep runtime agent composition at the service boundary, beside its adapters. */
export function composeAgentWorldCli(
  core: () => CoreRpcServices,
  deps: Omit<
    Parameters<typeof createWorldCliService>[0],
    "agents" | "connections"
  > & {
    connections(): ConnectionManager<LegacyConnectionRuntime>;
  },
) {
  return createWorldCliService({
    ...deps,
    agents: composeAgentCommands({
      connections: deps.connections,
      core,
      scheduler: deps.scheduler,
      snapshots: deps.snapshots,
    }),
  });
}
