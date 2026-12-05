import type { ReadyRuntimeLease } from "../connections/manager";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import {
  withPublishedSession,
  type PublishedConversations,
} from "../agent/published-conversation";
import { createRuntimeUsage } from "./host";
import type { readHostUsage } from "./host";

/** Same numeric reader on the core's exact host, bound to World's conversation. */
export function createCoreUsageRuntime(
  lease: ReadyRuntimeLease<CoreConnectionRuntime>,
  conversations: PublishedConversations,
  sshHost?: string,
  collect?: typeof readHostUsage,
) {
  const collector = createRuntimeUsage({ sshHost, collect });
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
