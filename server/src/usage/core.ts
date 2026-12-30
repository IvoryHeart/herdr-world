import { runtimeFolders } from "../world/harness-folders";
import type { ReadyRuntimeLease } from "../connections/manager";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import {
  withPublishedSession,
  type PublishedConversations,
} from "../agent/published-conversation";
import { createRuntimeUsage } from "./host";
import type { readHostUsage } from "./host";
import { coreUsageHost } from "./host-fs";

/**
 * Same numeric reader for the core's exact host, bound to World's
 * conversation. A remote core's files are read through that core's own
 * `machine.exec` and `file.read` on this lease's connection (#1734).
 */
export function createCoreUsageRuntime(
  lease: ReadyRuntimeLease<CoreConnectionRuntime>,
  conversations: PublishedConversations,
  remote = false,
  collect?: typeof readHostUsage,
) {
  const collector = createRuntimeUsage({
    // Keyed by this connection from the first read, as its harness folders
    // are, so one login never shows under two folder keys (#1919).
    folderOptions: () =>
      runtimeFolders(lease.runtime)?.options() ?? {
        hostId: lease.connectionId,
      },
    host: remote ? coreUsageHost(lease.runtime) : undefined,
    collect,
  });
  lease.runtime.signal.addEventListener(
    "abort",
    () => {
      void collector.close();
    },
    { once: true },
  );
  const listAgents = async () => {
    const [listed, terminals] = await Promise.all([
      lease.runtime.operations.listAgents(),
      lease.runtime.operations.listTerminals(),
    ]);
    if (!lease.isCurrent()) throw new Error("Usage lease retired");
    const panes = terminals.panes ?? [];
    return {
      agents: (listed.agents ?? []).map((agent) => {
        const pane = panes.find((p) => p.pane_id === agent.pane_id) ?? {};
        return withPublishedSession(
          {
            ...pane,
            ...agent,
          },
          lease.connectionId,
          lease.generation,
          conversations,
        );
      }),
    };
  };
  return {
    operations: { ...lease.runtime.operations, listAgents },
    usage: collector,
  };
}
