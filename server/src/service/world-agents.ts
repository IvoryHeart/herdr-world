/** The service's agent compositions: World's agent records. */

import type { Clock } from "./ports";
import type { AgentsPort } from "../storage/agent-store";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import { createAgentRecords } from "../world/agent-records";
import {
  createProcessConversations,
  publishedConversation,
  readTuiProcessClaim,
  withProcessSessions,
} from "../world/process-conversations";
import { createAgentCopies } from "../world/agent-copies";
import type { BoardDocument } from "../world/board-types";
import { createPlaceRecords } from "../world/place-records";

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
 * terminal values onto its record (7.3). A Herdr TUI agent Herdr reports no
 * conversation for gets the one its own process names (2.2–2.3).
 */
export function composeAgentRecords(deps: {
  storage: {
    agents?: AgentsPort;
    board(): { get(): BoardDocument };
  };
  connectionManager: {
    has(id: string): boolean;
    /** A TUI connection's lease: its process reads run on it. */
    readyRuntimeLease(id: string): {
      generation: number;
      isCurrent(): boolean;
      runtime: {
        herdr: {
          call(
            method: string,
            params: Record<string, unknown>,
            timeoutMs?: number,
          ): Promise<unknown>;
        };
        agentSessionFiles?: AgentSessionFileAccess;
      };
    } | null;
  };
  observedConnections: {
    has(id: string): boolean;
    readyRuntimeLease(id: string): Lease | null;
  };
  publication: () => {
    publishWorld(): void;
    runtimeRenamed(change: RuntimeRename): void;
  };
  log(message: string): void;
  clock: Pick<Clock, "now">;
  /** Agent records changed (Apartments names away agents). */
  agentsChanged?(): void;
}) {
  const adapter = (id: string) =>
    deps.connectionManager.has(id) ? "herdr" : "herdr-core";
  // An observation can outlive its connection; a removed one is not current.
  const isCurrent = (id: string, generation: number) => {
    if (!deps.observedConnections.has(id)) return false;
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
      deps.agentsChanged?.();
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
  type Args = Parameters<typeof records.observeComplete>;
  /** Each TUI connection's newest listing, re-observed when a read lands. */
  const listings = new Map<string, Args>();
  const observe = (...[id, generation, panes, tabs, readAt]: Args) =>
    records.observeComplete(
      id,
      generation,
      withProcessSessions(panes, processes.claims(id, generation, panes)),
      tabs,
      readAt,
    );
  const processes = createProcessConversations({
    now: () => deps.clock.now(),
    reader(id, generation) {
      const lease = deps.connectionManager.has(id)
        ? deps.connectionManager.readyRuntimeLease(id)
        : null;
      if (!lease || lease.generation !== generation || !lease.isCurrent())
        return null;
      const { herdr, agentSessionFiles } = lease.runtime;
      return (paneId, harness) =>
        readTuiProcessClaim(
          (method, params) => herdr.call(method, params, 5000),
          agentSessionFiles,
          paneId,
          harness,
        );
    },
    isCurrent,
    changed(id, generation) {
      const listing = listings.get(id);
      if (listing?.[1] === generation) observe(...listing);
      deps.publication().publishWorld();
    },
  });
  return {
    ...records,
    observeComplete(...args: Args) {
      void places.observeComplete(args[0], args[1], args[2], args[3]);
      void copies.observeComplete(args[0], args[1], args[2], args[3]);
      if (deps.connectionManager.has(args[0])) listings.set(args[0], args);
      else listings.delete(args[0]);
      return observe(...args);
    },
    publish(...args: Parameters<typeof records.publish>) {
      const published = records.publish(...args);
      return {
        ...published,
        agents: published.agents.map((agent) =>
          publishedConversation(agent, published.connections, (seat) =>
            processes.claim(seat.connection_id, seat.terminal_id),
          ),
        ),
      };
    },
    placeClosed: places.closed,
    /** The process reads started so far have landed (tests). */
    processesRead: processes.settled,
  };
}
