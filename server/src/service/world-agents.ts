import { bindFolders } from "../world/harness-folders";
import { coalesceNestedTmux } from "../tmux/source-matching";
/** The service's agent compositions: World's agent records. */

import type { Clock } from "./ports";
import type { AgentsPort } from "../storage/agent-store";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import { createAgentRecords } from "../world/agent-records";
import {
  type AgentFolder,
  createProcessConversations,
  publishedConversation,
  readProcessClaim,
  withProcessSessions,
} from "../world/process-conversations";
import {
  coreFront,
  tuiFront,
  type CoreFrontView,
} from "../world/runtime-fronts";
import { createAgentCopies } from "../world/agent-copies";
import type { BoardDocument } from "../world/board-types";
import { createPlaceRecords } from "../world/place-records";
import { reportedSessionId } from "../agent/harness-session-id";
import type {
  PublishedConversation,
  PublishedConversations,
} from "../agent/published-conversation";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "../world/snapshot-types";

type Lease = { generation: number; isCurrent(): boolean };
/** A herdr-core connection's lease: its listing names each foreground. */
type CoreLease = Lease & { runtime: { core: CoreFrontView } };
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
 * its own connection and generation through one runtime-neutral reader
 * (`readProcessClaim`). Each runtime only says which process is in front:
 * `pane.process_info` for a Herdr TUI pane, the listing's foreground leader
 * for a herdr-core terminal.
 */
export function composeAgentRecords(deps: {
  runtimeKind?(id: string): string;
  processReader?: Parameters<typeof createProcessConversations>[0]["reader"];
  sameHost?(a: string, b: string): boolean;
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
  /**
   * Where each publication's conversations go for Chat to read; the
   * runtimes' Chat handlers hold its port before the records exist.
   */
  conversations?: ReturnType<typeof createPublishedConversations>;
}) {
  const adapter = (id: string) =>
    deps.runtimeKind?.(id) ??
    (deps.connectionManager.has(id) ? "herdr" : "herdr-core");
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
  const bind = (
    files: AgentSessionFileAccess | undefined,
    runtime: object,
    id: string,
    generation: number,
    terminals: Set<string>,
  ) => {
    if (!files?.processFolders) return;
    files.folderCache = bindFolders(
      runtime,
      id,
      generation,
      () => deps.clock.now(),
      () => isCurrent(id, generation),
    );
    files.folderCache.retain(terminals);
  };
  const coreReader = (
    id: string,
    generation: number,
    terminals: Set<string>,
  ) => {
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
    bind(files, lease.runtime, id, generation, terminals);
    const view = lease.runtime.core;
    return (
      address: string,
      harness: string,
      folder?: AgentFolder,
      terminal?: string,
    ) =>
      readProcessClaim(
        coreFront(view, address),
        files,
        harness,
        folder,
        terminal,
      );
  };
  const processes = createProcessConversations({
    observeFolders: true,
    now: () => deps.clock.now(),
    reader(id, generation, terminals) {
      const provider = deps.processReader?.(id, generation, terminals);
      if (provider) return provider;
      if (!deps.connectionManager.has(id))
        return coreReader(id, generation, terminals);
      const lease = deps.connectionManager.readyRuntimeLease(id);
      if (!lease || lease.generation !== generation || !lease.isCurrent())
        return null;
      const { herdr, agentSessionFiles } = lease.runtime;
      bind(agentSessionFiles, lease.runtime, id, generation, terminals);
      const call = (method: string, params: Record<string, unknown>) =>
        herdr.call(method, params, 5000);
      return (paneId, harness, folder, terminal) =>
        readProcessClaim(
          tuiFront(call, paneId),
          agentSessionFiles,
          harness,
          folder,
          terminal,
        );
    },
    isCurrent,
    changed(id, generation) {
      const listing = listings.get(id);
      if (listing?.[1] === generation) observe(...listing);
      deps.publication().publishWorld();
    },
  });
  const conversations = deps.conversations ?? createPublishedConversations();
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
      const current = new Map(
        published.connections
          .filter(
            (c) =>
              c.state === "ready" &&
              !c.stale &&
              c.generation === c.snapshot_generation,
          )
          .map((c) => [c.connection_id, c.generation]),
      );
      const claimFor = (seat: NonNullable<WorldAgentEntry["seat"]>) => {
        const generation = current.get(seat.connection_id);
        return generation === undefined
          ? null
          : processes.claim(seat.connection_id, seat.terminal_id, generation);
      };
      const agents = published.agents.map((agent) => ({
        ...publishedConversation(agent, published.connections, claimFor),
        harness_folder:
          agent.state === "live" && agent.seat
            ? (claimFor(agent.seat)?.harness_folder ?? null)
            : null,
      }));
      const coalesced = deps.sameHost
        ? coalesceNestedTmux(agents, published.connections, {
            sameHost: deps.sameHost,
            claim: (id, terminal, generation) =>
              processes.claim(id, terminal, generation),
          })
        : { agents, connections: published.connections };
      conversations.published(
        coalesced.agents,
        coalesced.connections,
        (seat) => {
          const claim = claimFor(seat);
          return claim && claim.state !== "unknown" ? claim.session : undefined;
        },
      );
      return { ...published, ...coalesced };
    },
    /** What Chat reads: the conversations World published last. */
    conversations: conversations.port,
    placeClosed: places.closed,
    /** The process reads started so far have landed (tests). */
    processesRead: processes.settled,
  };
}

/**
 * The conversations of World's newest publication, by seat: Chat, History
 * and Details on every runtime read these (agent/published-conversation.ts),
 * so they name what `world.snapshot` and `herdr-world ls` name. A seat is
 * qualified by its connection and generation: a connection published under
 * another generation, or stale, has none.
 */
export function createPublishedConversations() {
  let bySeat = new Map<string, PublishedConversation>();
  let byPane = new Map<string, PublishedConversation>();
  const listeners = new Set<() => void>();
  const key = (connectionId: string, generation: number, id: string) =>
    JSON.stringify([connectionId, generation, id]);
  const port: PublishedConversations = {
    at: ({ connectionId, generation, terminalId, paneId }) =>
      (terminalId
        ? bySeat.get(key(connectionId, generation, terminalId))
        : undefined) ??
      (paneId
        ? byPane.get(key(connectionId, generation, paneId))
        : undefined) ??
      null,
    watch(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    port,
    /**
     * `agents` as World publishes them; `found` names where World's own
     * read found a seat's conversation (its process or launch arguments).
     */
    published(
      agents: readonly WorldAgentEntry[],
      connections: readonly WorldConnectionSnapshot[],
      found?: (
        seat: NonNullable<WorldAgentEntry["seat"]>,
      ) => { kind: string; value: string } | undefined,
    ) {
      const panes = new Map<string, Record<string, unknown>>();
      for (const connection of connections)
        for (const row of connection.snapshot?.panes ?? [])
          if (typeof row.terminal_id === "string")
            panes.set(
              JSON.stringify([connection.connection_id, row.terminal_id]),
              row as Record<string, unknown>,
            );
      /** The runtime's report, else World's read, naming the same ID. */
      const locator = (
        agent: WorldAgentEntry,
        seat: NonNullable<WorldAgentEntry["seat"]>,
        id: string,
      ) => {
        const report = panes.get(
          JSON.stringify([seat.connection_id, seat.terminal_id]),
        )?.agent_session as { kind?: unknown; value?: unknown } | undefined;
        for (const session of [report, found?.(seat)])
          if (
            session &&
            typeof session.kind === "string" &&
            typeof session.value === "string" &&
            reportedSessionId(agent.harness, session) === id
          )
            return { kind: session.kind, value: session.value };
      };
      const current = new Map<string, number>();
      for (const connection of connections)
        if (
          connection.state === "ready" &&
          !connection.stale &&
          connection.generation === connection.snapshot_generation
        )
          current.set(connection.connection_id, connection.generation);
      const next = new Map<string, PublishedConversation>();
      const byPaneNext = new Map<string, PublishedConversation>();
      for (const agent of agents) {
        const seat = agent.state === "live" ? agent.seat : null;
        if (!seat) continue;
        const generation = current.get(seat.connection_id);
        if (generation === undefined) continue;
        const { state, item, source, reason } = agent.conversation;
        const id = item?.startsWith(`${agent.harness}/`)
          ? item.slice(agent.harness.length + 1)
          : null;
        const session = id ? locator(agent, seat, id) : undefined;
        const value: PublishedConversation = {
          harness: agent.harness,
          ...(agent.harness_folder
            ? { harness_folder: agent.harness_folder }
            : {}),
          state,
          item: item ?? null,
          ...(source ? { source } : {}),
          ...(reason ? { reason } : {}),
          ...(session ? { session } : {}),
        };
        next.set(key(seat.connection_id, generation, seat.terminal_id), value);
        if (seat.pane_id)
          byPaneNext.set(
            key(seat.connection_id, generation, seat.pane_id),
            value,
          );
      }
      const changed =
        next.size !== bySeat.size ||
        [...next].some(
          ([seat, value]) =>
            JSON.stringify(bySeat.get(seat)) !== JSON.stringify(value),
        );
      bySeat = next;
      byPane = byPaneNext;
      if (changed) for (const listener of listeners) listener();
    },
  };
}
