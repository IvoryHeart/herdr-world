/**
 * The service's agent compositions: World's agent records, and the focused
 * agent activity that Spaces and Inspector hold for the owners they show.
 */

import type { ServerWebSocket } from "bun";
import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { Clock, Scheduler } from "./ports";
import type { AgentsPort } from "../storage/agent-store";
import { AgentActivityCache } from "../world/agent-activity-cache";
import { createAgentRecords } from "../world/agent-records";
import { createAgentCopies } from "../world/agent-copies";
import type { BoardDocument } from "../world/board-types";
import { createPlaceRecords } from "../world/place-records";
import { FocusedAcquisition } from "../world/focused-acquisition";
import { readFocusedLists } from "../world/focused-lists";

type Lease = { generation: number; isCurrent(): boolean };
type RuntimeRename = Parameters<
  NonNullable<Parameters<typeof createAgentRecords>[0]["renamed"]>
>[0];

/**
 * World's agent records, resolved from each complete listing of either
 * runtime and published beside topology (world-agent-identity). A name a
 * runtime changed on its own becomes a history entry (world-one-object 5.2).
 * The same listing copies the Board's host, room and tab values onto World's
 * place records (world-agent-identity 7.2), and each agent's own tab and
 * terminal values onto its record (7.3).
 */
export function composeAgentRecords(deps: {
  storage: {
    agents?: AgentsPort;
    board(): { get(): BoardDocument };
  };
  connectionManager: { has(id: string): boolean };
  observedConnections: { readyRuntimeLease(id: string): Lease | null };
  publication: () => {
    publishWorld(): void;
    runtimeRenamed(change: RuntimeRename): void;
  };
  log(message: string): void;
}) {
  const adapter = (id: string) =>
    deps.connectionManager.has(id) ? "herdr" : "herdr-core";
  const isCurrent = (id: string, generation: number) => {
    const lease = deps.observedConnections.readyRuntimeLease(id);
    return !!lease && lease.generation === generation && lease.isCurrent();
  };
  const copies = createAgentCopies({
    port: () => deps.storage.agents,
    isCurrent,
    board: () => deps.storage.board().get(),
    log: deps.log,
  });
  const records = createAgentRecords({
    port: () => deps.storage.agents,
    adapter,
    isCurrent,
    publish: () => {
      deps.publication().publishWorld();
      void copies.agentsChanged();
    },
    log: deps.log,
    renamed: (change) => deps.publication().runtimeRenamed(change),
  });
  const places = createPlaceRecords({
    port: () => deps.storage.agents,
    adapter,
    isCurrent,
    layout: () => deps.storage.board().get().layout,
    log: deps.log,
  });
  return {
    ...records,
    observeComplete(...args: Parameters<typeof records.observeComplete>) {
      void places.observeComplete(args[0], args[1], args[2], args[3]);
      void copies.observeComplete(args[0], args[1], args[2], args[3]);
      return records.observeComplete(...args);
    },
    placeClosed: places.closed,
  };
}

/** Focused agent activity: read for the owners a browser holds, sent to it. */
export function composeFocusedActivity(deps: {
  clock: Clock;
  scheduler: Scheduler;
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  safeSend(
    socket: ServerWebSocket<unknown>,
    line: string,
    context: string,
  ): boolean;
}) {
  const { connectionManager, safeSend } = deps;
  const agentActivity = new AgentActivityCache({
    clock: deps.clock,
    active: (owner) => focusedAcquisition.holdersFor(owner).size > 0,
    changed(owner, agents) {
      for (const socket of [...focusedAcquisition.holdersFor(owner)])
        safeSend(
          socket,
          JSON.stringify({
            control: { type: "world_agent_activity", ...owner, agents },
          }),
          "world-agent-activity",
        );
    },
  });
  const focusedAcquisition = new FocusedAcquisition<ServerWebSocket<unknown>>({
    scheduler: deps.scheduler,
    released: (owner) => agentActivity.clear(owner),
    lease(owner) {
      const lease = connectionManager.readyRuntimeLease(owner.connection_id);
      if (
        !lease ||
        lease.generation !== owner.connection_generation ||
        !lease.isCurrent()
      )
        return null;
      return {
        isCurrent: lease.isCurrent,
        read: () =>
          readFocusedLists(lease.runtime, {
            cache: agentActivity,
            owner,
            isCurrent: lease.isCurrent,
            force: true,
          }),
      };
    },
    send: (socket, control) =>
      safeSend(socket, JSON.stringify({ control }), "world-focused-changed"),
  });
  return { agentActivity, focusedAcquisition };
}
