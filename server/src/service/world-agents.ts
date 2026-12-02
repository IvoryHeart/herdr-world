/** The service's agent compositions: World's agent records. */

import type { Clock } from "./ports";
import type { AgentsPort } from "../storage/agent-store";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import { createAgentRecords } from "../world/agent-records";
import {
  createProcessConversations,
  publishedConversation,
  readCoreProcessClaim,
  readTuiProcessClaim,
  withProcessSessions,
} from "../world/process-conversations";
import { createAgentCopies } from "../world/agent-copies";
import type { BoardDocument } from "../world/board-types";
import { createPlaceRecords } from "../world/place-records";

type Lease = { generation: number; isCurrent(): boolean };
/** A herdr-core connection's lease: its listing names each foreground. */
type CoreLease = Lease & {
  runtime: {
    core: {
      terminal(address: string): object | undefined;
      occupancy(address: string): number | null;
    };
  };
};
type RuntimeRename = Parameters<
  NonNullable<Parameters<typeof createAgentRecords>[0]["renamed"]>
>[0];

/**
 * World's agent records, resolved from each complete listing of either
 * runtime and published beside topology (world-agent-identity). A name a
 * runtime changed on its own becomes a history entry (world-one-object 5.2).
 * The same listing copies the Board's host, room and tab values onto World's
 * place records (world-agent-identity 7.2), and each agent's own tab and
 * terminal values onto its record (7.3). An agent its runtime reports no
 * conversation for gets the one its own process names (2.2–2.3), read on
 * its own connection and generation: a Herdr TUI pane's foreground process,
 * or a herdr-core terminal's foreground leader as core lists it.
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
  /** herdr-core connections: their process reads run on the core's host. */
  core?: () =>
    | {
        manager: {
          has(id: string): boolean;
          readyRuntimeLease(id: string): CoreLease | null;
        };
        hostRuntime(lease: CoreLease): {
          agentSessionFiles?: AgentSessionFileAccess;
        };
      }
    | null
    | undefined;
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
  /** Each connection's newest listing, re-observed when a read lands. */
  const listings = new Map<string, Args>();
  const observe = (...[id, generation, panes, tabs, readAt]: Args) =>
    records.observeComplete(
      id,
      generation,
      withProcessSessions(panes, processes.claims(id, generation, panes)),
      tabs,
      readAt,
    );
  /** A current herdr-core connection's read: its host's files, its listing. */
  const coreReader = (id: string, generation: number) => {
    const core = deps.core?.();
    const lease = core?.manager.has(id)
      ? core.manager.readyRuntimeLease(id)
      : null;
    if (
      !core ||
      !lease ||
      lease.generation !== generation ||
      !lease.isCurrent()
    )
      return null;
    let files: AgentSessionFileAccess | undefined;
    try {
      files = core.hostRuntime(lease).agentSessionFiles;
    } catch {
      return null; // retired between the check and the read
    }
    const view = lease.runtime.core;
    return (address: string, harness: string) =>
      readCoreProcessClaim(
        () => {
          const record = view.terminal(address);
          if (!record) return undefined;
          const { foreground, remote } = record as {
            foreground?: unknown;
            remote?: unknown;
          };
          return {
            foreground,
            occupancy: view.occupancy(address),
            remote: remote === true,
          };
        },
        files,
        harness,
      );
  };
  const processes = createProcessConversations({
    now: () => deps.clock.now(),
    reader(id, generation) {
      if (!deps.connectionManager.has(id)) return coreReader(id, generation);
      const lease = deps.connectionManager.readyRuntimeLease(id);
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
      listings.set(args[0], args);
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
