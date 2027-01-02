import { runtimeHas } from "../../../shared/runtimeAbilities";
import { normalizeAgentName } from "../agent/chat-harnesses";
import { reportedSessionId } from "../agent/harness-session-id";
import type { AgentsPort } from "../storage/agent-store";
import {
  agentObservationAmbiguous,
  agentOffers,
  conversationStates,
  deriveAgentState,
  observedNames,
  resolveAgentObservation,
  type AgentConnectionView,
  type AgentObservation,
  type AgentOccupant,
  type AgentState,
} from "./agent-resolver";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "./snapshot-types";

type Row = Record<string, unknown>;

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/**
 * One complete native pane listing as the resolver reads it. A row without
 * a terminal ID cannot witness a seat, so the whole listing is unusable.
 * The conversation is set only from the runtime's own session report, by ID
 * or by transcript path, for any harness (harness-session-id.ts).
 */
function agentObservation(
  connectionId: string,
  generation: number,
  panes: readonly Row[],
  tabs?: readonly Row[],
  readAt?: number,
): AgentObservation | null {
  const terminals: string[] = [];
  const occupants: AgentOccupant[] = [];
  const runtimeName = runtimeNames(panes, tabs);
  for (const pane of panes) {
    const terminal = text(pane.terminal_id);
    if (!terminal) return null;
    terminals.push(terminal);
    const agent = text(pane.agent);
    if (!agent) continue;
    const harness = normalizeAgentName(agent);
    const session = pane.agent_session as Row | undefined;
    const id = reportedSessionId(harness, session);
    occupants.push({
      terminal_id: terminal,
      harness,
      folder: text(pane.cwd) ?? text(pane.foreground_cwd),
      conversation: id ? `${harness}/${id}` : null,
      source: id ? (text(session!.source) ?? null) : null,
      runtime_name: runtimeName(pane),
    });
  }
  return {
    connection_id: connectionId,
    generation,
    terminals,
    occupants,
    ...(readAt === undefined ? {} : { read_at: readAt }),
  };
}

/**
 * The runtime's own name for an agent's seat (its rename mirror): a core
 * terminal's `where` caption tab part, or the Herdr tab's label when that tab
 * seats no other agent. A listing without tabs names no Herdr seat.
 */
export function runtimeNames(panes: readonly Row[], tabs?: readonly Row[]) {
  const seated = new Map<unknown, number>();
  for (const pane of panes)
    if (text(pane.agent))
      seated.set(pane.tab_id, (seated.get(pane.tab_id) ?? 0) + 1);
  const labels = new Map(
    (tabs ?? []).map((tab) => [tab.tab_id, text(tab.label)] as const),
  );
  return (pane: Row): string | null => {
    if (
      runtimeHas(
        typeof pane.runtime === "string" ? pane.runtime : undefined,
        "sharedLayout",
      )
    )
      return text(pane.where_tab);
    if (!tabs || seated.get(pane.tab_id) !== 1) return null;
    return labels.get(pane.tab_id) ?? null;
  };
}

type View = AgentConnectionView & { generation: number };

/** What the resolver reads from a listing; two equal ones are one observation. */
const identityOf = (observation: AgentObservation) =>
  JSON.stringify([
    observation.terminals,
    observation.occupants.map((o) => [
      o.terminal_id,
      o.harness,
      o.folder,
      o.conversation,
      o.source,
      o.runtime_name ?? null,
    ]),
  ]);

/**
 * World's agents beside its topology (world-agent-identity tasks 4 and 6).
 * Each complete, current listing is resolved and committed by the store's
 * single writer, and a commit that changed a record publishes one World
 * revision. Live, away and unresolved are derived on each reply from the
 * stored record and the newest listing of the seat's connection, and a
 * terminal row is attributed to the agent seated in it.
 */
export function createAgentRecords(deps: {
  port(): AgentsPort | undefined;
  /** The adapter that read a connection: `herdr` or `herdr-core`. */
  adapter(connectionId: string): string;
  /** The read's lease is still the connection's current one. */
  isCurrent(connectionId: string, generation: number): boolean;
  publish(): void;
  log(message: string): void;
  /** A name the runtime changed on its own, for World's history. */
  renamed?(change: {
    agent: string;
    from: string;
    to: string;
    connectionId: string;
    runtime: string;
  }): void;
}) {
  const views = new Map<string, View>();
  /**
   * Each connection's observations waiting for the store's writer, oldest
   * first. A pending write never hides an observed transition: a harness
   * replacing another, an empty seat or a passing conversation is resolved
   * in the order World saw it. Only a repeat of the newest waiting listing
   * folds into it, so the queue grows only with real changes.
   */
  const pending = new Map<string, AgentObservation[]>();
  let running = false;
  /** The connection whose observation the writer is committing now. */
  let writing: string | undefined;
  /**
   * World is still recording what a read saw on this connection: a reply
   * says so instead of publishing its agents as if complete (#1928).
   */
  const reading = (connectionId: string) =>
    writing === connectionId || !!pending.get(connectionId)?.length;

  const next = (): [string, AgentObservation] | null => {
    for (const [id, queue] of pending) {
      const observation = queue.shift();
      if (!queue.length) pending.delete(id);
      if (observation) return [id, observation];
    }
    return null;
  };

  const drain = async () => {
    if (running) return;
    running = true;
    try {
      for (let item = next(); item; item = next()) {
        const [id, observation] = item;
        const port = deps.port();
        const before = port?.list() ?? [];
        if (
          !port ||
          !deps.isCurrent(id, observation.generation) ||
          (!resolveAgentObservation(before, observation).length &&
            !observedNames(before, observation).length)
        )
          continue;
        writing = id;
        try {
          const changed = await port.observe(deps.adapter(id), observation);
          for (const agent of changed) {
            const from = before.find((each) => each.id === agent.id)?.name;
            if (from && agent.name && from.name !== agent.name.name)
              deps.renamed?.({
                agent: agent.id,
                from: from.name,
                to: agent.name.name,
                connectionId: id,
                runtime: deps.adapter(id),
              });
          }
          if (changed.length) deps.publish();
        } catch (error) {
          deps.log(`World agents not recorded: ${String(error)}`);
        } finally {
          writing = undefined;
        }
      }
    } finally {
      running = false;
    }
  };

  return {
    /**
     * A complete pane listing admitted for a connection (both runtimes),
     * read from `readAt` (World's clock).
     */
    observeComplete(
      connectionId: string,
      generation: number,
      panes: readonly Row[],
      tabs?: readonly Row[],
      readAt?: number,
    ) {
      const observation = agentObservation(
        connectionId,
        generation,
        panes,
        tabs,
        readAt,
      );
      if (!observation || agentObservationAmbiguous(observation)) {
        // World cannot tell: every agent seated here is unresolved. What it
        // saw before this listing still resolves in order.
        views.delete(connectionId);
        return;
      }
      views.set(connectionId, {
        generation,
        current: true,
        occupants: new Map([
          ...observation.terminals.map((t) => [t, null] as const),
          ...observation.occupants.map(
            (o) => [o.terminal_id, o.harness] as const,
          ),
        ]),
      });
      const queue = pending.get(connectionId) ?? [];
      const last = queue.at(-1);
      if (
        last &&
        last.generation === observation.generation &&
        identityOf(last) === identityOf(observation)
      )
        queue[queue.length - 1] = observation;
      else queue.push(observation);
      pending.set(connectionId, queue);
      void drain();
    },

    /**
     * The reply's agents and its terminal rows attributed to them, from the
     * records committed now and the connections this reply carries.
     */
    publish(connections: readonly WorldConnectionSnapshot[]): {
      agents: WorldAgentEntry[];
      connections: WorldConnectionSnapshot[];
    } {
      const records = deps.port()?.list() ?? [];
      const published = new Map(connections.map((c) => [c.connection_id, c]));
      const current = new Map<string, AgentConnectionView>();
      for (const [id, view] of views) {
        const connection = published.get(id);
        current.set(id, {
          occupants: view.occupants,
          current:
            !!connection &&
            connection.state === "ready" &&
            !connection.stale &&
            connection.generation === view.generation &&
            connection.snapshot_generation === view.generation,
        });
      }
      const states = new Map<string, AgentState>(
        records.map((agent) => [agent.id, deriveAgentState(agent, current)]),
      );
      const conversations = conversationStates(records, states);
      // "Same agent as …?" (world-agent-identity 9.1): offered, never merged.
      const byId = new Map(records.map((agent) => [agent.id, agent]));
      const offers = new Map<
        string,
        { agent_id: string; name: string | null }
      >();
      for (const [agent, earlier] of agentOffers(records, states))
        offers.set(agent, {
          agent_id: earlier,
          name: byId.get(earlier)?.name?.name ?? null,
        });
      const seated = new Map<string, string>();
      for (const agent of records)
        if (agent.seat && states.get(agent.id) !== "ended")
          seated.set(
            JSON.stringify([agent.seat.connection_id, agent.seat.terminal_id]),
            agent.id,
          );
      const rowAgent = (connectionId: string, row: Row) =>
        typeof row.terminal_id === "string"
          ? seated.get(JSON.stringify([connectionId, row.terminal_id]))
          : undefined;
      // A live agent's stored name is its row's name and, when it is its
      // tab's only agent, the tab's (shared/worldNames.ts gives the rest).
      const stored = new Map<string, string>();
      for (const agent of records)
        if (agent.name && states.get(agent.id) === "live")
          stored.set(agent.id, agent.name.name);
      const attributed = connections.map((connection) => {
        const snapshot = connection.snapshot;
        if (!snapshot) return connection;
        const attribute = (rows: Row[], named: boolean) =>
          rows.map((row) => {
            const agent = rowAgent(connection.connection_id, row);
            if (!agent) return row;
            const name = named ? stored.get(agent) : undefined;
            const offer = named ? offers.get(agent) : undefined;
            return {
              ...row,
              agent_id: agent,
              ...(name !== undefined ? { name } : {}),
              ...(offer ? { agent_offer: offer } : {}),
            };
          });
        const panes = attribute(snapshot.panes, true);
        const tabNames = storedTabNames(panes, stored);
        return {
          ...connection,
          ...(reading(connection.connection_id)
            ? { agents_reading: true as const }
            : {}),
          snapshot: {
            ...snapshot,
            tabs: tabNames.size
              ? snapshot.tabs.map((tab) =>
                  tabNames.has(tab.tab_id)
                    ? { ...tab, name: tabNames.get(tab.tab_id) }
                    : tab,
                )
              : snapshot.tabs,
            panes,
            agents: attribute(snapshot.agents, false),
          },
        };
      });
      const paneOf = (connectionId: string, terminal: string) =>
        published
          .get(connectionId)
          ?.snapshot?.panes.find((row) => row.terminal_id === terminal);
      const agents = records.map((agent): WorldAgentEntry => {
        const state = states.get(agent.id)!;
        const pane = agent.seat
          ? paneOf(agent.seat.connection_id, agent.seat.terminal_id)
          : undefined;
        return {
          agent_id: agent.id,
          state,
          harness: agent.harness,
          folder: agent.folder,
          // A stored name; until World stores one, the name World publishes
          // on the seat's row (shared/worldNames.ts).
          name:
            agent.name?.name ??
            (state === "live" && pane ? (text(pane.name) ?? null) : null),
          // The runtime still shows another name: its write did not land.
          ...(agent.name && agent.name.mirror !== agent.name.name
            ? { runtime_name: agent.name.mirror }
            : {}),
          conversation: {
            state: conversations.get(agent.id) ?? "unknown",
            item: agent.conversation,
          },
          ...(offers.has(agent.id) ? { offer: offers.get(agent.id)! } : {}),
          seat: agent.seat
            ? {
                connection_id: agent.seat.connection_id,
                terminal_id: agent.seat.terminal_id,
                ...(pane && typeof pane.pane_id === "string"
                  ? { pane_id: pane.pane_id }
                  : {}),
                ...(pane && typeof pane.tab_id === "string"
                  ? { tab_id: pane.tab_id }
                  : {}),
                ...(pane && typeof pane.workspace_id === "string"
                  ? { workspace_id: pane.workspace_id }
                  : {}),
              }
            : null,
        };
      });
      return { agents, connections: attributed };
    },
  };
}

/** Tabs whose only agent has a stored name take that name. */
function storedTabNames(
  panes: readonly Row[],
  stored: ReadonlyMap<string, string>,
) {
  const seated = new Map<unknown, Row[]>();
  for (const pane of panes)
    if (text(pane.agent)) {
      const tab = seated.get(pane.tab_id);
      if (tab) tab.push(pane);
      else seated.set(pane.tab_id, [pane]);
    }
  const names = new Map<unknown, string>();
  for (const [tab, rows] of seated) {
    const agent = rows.length === 1 ? text(rows[0]!.agent_id) : null;
    const name = agent ? stored.get(agent) : undefined;
    if (name !== undefined) names.set(tab, name);
  }
  return names;
}
