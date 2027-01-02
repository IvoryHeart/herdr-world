import { runtimeHas } from "./runtimeAbilities";
/**
 * One "needs you" set and its counts (openspec world-one-object, task 7.2).
 * World derives what waits on the person once per publication, from the open
 * questions (`herdr-world ask`, World's ledger and sibling Worlds) and the
 * connections that publication carries, and publishes it as `needs_you` in
 * `world.snapshot`. Desk, Board, Town, the Needs you list, the other-hosts
 * list and `herdr-world ls` show it; none decides itself who needs you.
 *
 * - Every open question, oldest first, placed on the pane its original
 *   occupant asked from while that occupant is still there, else unplaced.
 * - Then every blocked agent on a live host, oldest first: since its
 *   runtime's last activity, else since the service's first read that showed
 *   it blocked (herdr-core reports no activity time), so every view and the
 *   CLI read one waiting start.
 * - The count is the number of entries; each connection counts its own.
 * - A stale or offline host places no question and has no blocked agent:
 *   World cannot tell what its agents do now (shared/agentStatus.ts).
 */
import { agentActivityAt, agentListRecord } from "./agentMetadata";

type Row = Record<string, unknown>;

/** A connection as `world.snapshot` publishes it, as far as this reads it. */
export type NeedsYouConnection = {
  connection_id: string;
  runtime?: string;
  state: string;
  generation: number;
  snapshot_generation: number | null;
  stale: boolean;
  actionable: boolean;
  snapshot: { panes: Row[]; agents: Row[] } | null;
};

/**
 * An agent session's fingerprint (sha256 of its source, agent, kind and
 * value): the service hashes with Node, a fixture with the browser's hash.
 */
export type SessionFingerprint = (session: unknown) => string | undefined;

/**
 * An open question as World's ledger and its siblings hold it. A sibling's
 * question carries no pane, so it is never placed here.
 */
export type NeedsYouAsk = {
  id: string;
  at: number;
  actor: {
    [field: string]: unknown;
    connection_id?: string;
    pane_id?: string;
    terminal_id?: string;
    connection_generation?: number;
    agent_session_id?: string;
    agent_session_fingerprint?: string;
  };
};

type WorldNeedsYouEntry =
  | {
      kind: "ask";
      ask_id: string;
      at: number;
      /** The pane the question is placed on; absent when unplaced. */
      connection_id?: string;
      pane_id?: string;
    }
  | {
      kind: "blocked";
      connection_id: string;
      pane_id: string;
      /**
       * When the agent began waiting: its last activity, else when the
       * service first read it blocked.
       */
      at?: number;
    };

export type WorldNeedsYou = {
  entries: WorldNeedsYouEntry[];
  /** Entries in all: the Needs you counter. */
  count: number;
  /** Per connection: its placed questions and its blocked agents. */
  by_connection: Record<string, { asks: number; blocked: number }>;
};

export const isAgentPane = (pane: Row) =>
  typeof pane.agent === "string" && pane.agent.trim().length > 0;

/** A host World reads now, at the generation it read. */
export function liveConnection(connection: NeedsYouConnection) {
  return (
    connection.state === "ready" &&
    connection.actionable &&
    !connection.stale &&
    connection.snapshot_generation === connection.generation &&
    connection.snapshot !== null
  );
}

/** An agent pane's session fingerprint, if its agent listing agrees. */
function sessionFingerprint(
  pane: Row,
  agents: readonly Row[],
  fingerprint: SessionFingerprint,
) {
  const current =
    isAgentPane(pane) || pane.linked_desk
      ? fingerprint(pane.agent_session)
      : undefined;
  if (!current) return undefined;
  const metadata = agentListRecord(agents, pane as never);
  const observed = metadata?.agent_session;
  if (observed !== undefined && fingerprint(observed) !== current)
    return undefined;
  return current;
}

/**
 * Whether a question is still its original occupant's on this pane: the
 * asking terminal at the generation it asked in, and for a herdr-core
 * terminal the program that asked (the service's occupant fingerprint),
 * else the same agent session when the question named one.
 */
function asksHere(
  ask: NeedsYouAsk,
  connection: NeedsYouConnection,
  pane: Row,
  fingerprint: SessionFingerprint,
) {
  const agents = connection.snapshot?.agents ?? [];
  const actor = ask.actor;
  const session = pane.agent_session as { value?: unknown } | undefined;
  return (
    typeof actor.terminal_id === "string" &&
    actor.terminal_id.length > 0 &&
    actor.terminal_id === pane.terminal_id &&
    actor.connection_generation === connection.generation &&
    (runtimeHas(connection.runtime, "terminalSeat")
      ? typeof actor.agent_session_fingerprint === "string" &&
        actor.agent_session_fingerprint === pane.core_occupant_fingerprint
      : actor.agent_session_fingerprint === undefined ||
        actor.agent_session_fingerprint ===
          sessionFingerprint(pane, agents, fingerprint)) &&
    (actor.agent_session_id === undefined ||
      actor.agent_session_id === session?.value)
  );
}

/** When the service first read this blocked agent blocked, if it did. */
export type WaitingSince = (
  connection: NeedsYouConnection,
  pane: Row,
) => number | null;

export function needsYou(
  asks: readonly NeedsYouAsk[],
  connections: readonly NeedsYouConnection[],
  fingerprint: SessionFingerprint,
  waitingSince: WaitingSince = () => null,
): WorldNeedsYou {
  const reads = new Map(
    connections
      .filter(liveConnection)
      .map((connection) => [connection.connection_id, connection] as const),
  );
  const byConnection: WorldNeedsYou["by_connection"] = {};
  const counted = (id: string) =>
    (byConnection[id] ??= { asks: 0, blocked: 0 });
  const linkedQuestions = new Set<string>();
  const placed = (ask: NeedsYouAsk) => {
    const connection = reads.get(ask.actor.connection_id ?? "");
    const pane = connection?.snapshot?.panes.find(
      (row) => row.pane_id === ask.actor.pane_id,
    );
    if (!connection || !pane || !asksHere(ask, connection, pane, fingerprint))
      return null;
    const link = pane.linked_desk as
      | { connection_id?: string; terminal_id?: string }
      | undefined;
    if (link) {
      const owner = reads.get(link.connection_id ?? "");
      const target = owner?.snapshot?.panes.find(
        (row) => row.terminal_id === link.terminal_id,
      );
      // A link suppresses duplicate attention, never changes the asking seat
      // or borrows the inner runtime's authority to answer an outer question.
      if (owner && target)
        linkedQuestions.add(
          paneOf(owner.connection_id, String(target.pane_id)),
        );
    }
    return {
      connection_id: connection.connection_id,
      pane_id: String(pane.pane_id),
    };
  };
  const entries: WorldNeedsYouEntry[] = [];
  for (const ask of [...asks].sort((left, right) => left.at - right.at)) {
    const at = placed(ask);
    if (at) counted(at.connection_id).asks += 1;
    entries.push({ kind: "ask", ask_id: ask.id, at: ask.at, ...at });
  }
  const blocked: (WorldNeedsYouEntry & { kind: "blocked" })[] = [];
  for (const connection of reads.values()) {
    const agents = connection.snapshot?.agents ?? [];
    for (const pane of connection.snapshot?.panes ?? []) {
      if (!isAgentPane(pane) || pane.status !== "blocked") continue;
      if (
        linkedQuestions.has(
          paneOf(connection.connection_id, String(pane.pane_id)),
        )
      )
        continue;
      const at =
        agentActivityAt(pane, agentListRecord(agents, pane as never)) ??
        waitingSince(connection, pane);
      blocked.push({
        kind: "blocked",
        connection_id: connection.connection_id,
        pane_id: String(pane.pane_id),
        ...(at === null ? {} : { at }),
      });
      counted(connection.connection_id).blocked += 1;
    }
  }
  blocked.sort((left, right) => (left.at ?? 0) - (right.at ?? 0));
  entries.push(...blocked);
  return { entries, count: entries.length, by_connection: byConnection };
}

/** The published pane key of a needs-you entry: its connection's own pane. */
const paneOf = (connectionId: string, paneId: string) =>
  JSON.stringify([connectionId, paneId]);

/**
 * How many entries World placed on each pane, by `[connection, pane]`: its
 * placed questions, as many as were asked there, and its blocked agent. A
 * room's needs-you count is the sum over its panes, so a view shows it
 * without counting who needs you itself.
 */
export function needsYouOnPanes(
  needs: Pick<WorldNeedsYou, "entries"> | undefined,
): ReadonlyMap<string, number> {
  const result = new Map<string, number>();
  for (const entry of needs?.entries ?? []) {
    if (!entry.connection_id || !entry.pane_id) continue;
    const key = paneOf(entry.connection_id, entry.pane_id);
    result.set(key, (result.get(key) ?? 0) + 1);
  }
  return result;
}

/** A room's or pane's needs-you count from `needsYouOnPanes`. */
export const needsYouOnPane = (
  counts: ReadonlyMap<string, number>,
  connectionId: string,
  paneId: string,
) => counts.get(paneOf(connectionId, paneId)) ?? 0;

/**
 * What needs you on these connections (a Town building's runtimes): their
 * placed questions and blocked agents, as `by_connection` counts them.
 */
export function needsYouOn(
  needs: Pick<WorldNeedsYou, "by_connection"> | undefined,
  connectionIds: readonly string[],
) {
  return connectionIds.reduce((sum, id) => {
    const counts = needs?.by_connection[id];
    return sum + (counts ? counts.asks + counts.blocked : 0);
  }, 0);
}
