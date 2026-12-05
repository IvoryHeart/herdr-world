import type { Database } from "bun:sqlite";
import { declareData } from "./catalog";

/**
 * A herdr-core agent's turn as World's own reads saw it (#1756): what
 * server/src/world/world-finishes.ts keeps in memory, saved as the `turn`
 * fact of the agent seated in the terminal so a World restart keeps it.
 * Herdr TUI agents keep theirs in Desk's marks; a turn is saved only for a
 * terminal whose program core prints (`core_program`: the program at the
 * address, as any World start reads it).
 *
 * Only a turn a view shows or needs saves a row: working, waiting since
 * `blocked_at`, or finished at `finished_at` and not yet reviewed. A turn
 * that settles (reviewed, or idle with no finish) deletes its row, and so
 * does a newer turn of another agent in the same terminal.
 */
export type AgentTurn = {
  connection_id: string;
  /** The connection generation the read that saw it ran at. */
  generation: number;
  terminal_id: string;
  /** The agent session fingerprint of its Desk identity, if any. */
  session: string | null;
  /**
   * The program that took this turn (herdr-core/occupant.ts
   * `coreProgramPrint`): no process-local token, so a restart compares it.
   */
  program: string;
  status: "working" | "blocked" | "idle" | "done";
  finished_at: number | null;
  blocked_at: number | null;
};

/**
 * Saved turns per connection. A host seldom seats more than a few dozen
 * agents, so this keeps every live agent's turn on a busy host while one
 * connection can never hold more than this many rows; past it the least
 * recently changed turns are deleted first.
 * @internal Exported for tests.
 */
export const AGENT_TURN_LIMIT = 256;

const STATUSES = new Set(["working", "blocked", "idle", "done"]);
const time = (value: unknown) =>
  value === null || (Number.isSafeInteger(value) && (value as number) >= 0);
const id = (value: unknown) =>
  typeof value === "string" && value.length > 0 && value.length <= 512;

/**
 * A saved turn, or a thrown error for anything else.
 * @internal Exported for tests.
 */
export function agentTurn(body: unknown): AgentTurn {
  const value = body as Record<string, unknown> | null;
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !id(value.connection_id) ||
    !Number.isSafeInteger(value.generation) ||
    !id(value.terminal_id) ||
    !(value.session === null || id(value.session)) ||
    !id(value.program) ||
    !STATUSES.has(value.status as string) ||
    !time(value.finished_at) ||
    !time(value.blocked_at)
  )
    throw new Error("expected an agent turn");
  return {
    connection_id: value.connection_id as string,
    generation: value.generation as number,
    terminal_id: value.terminal_id as string,
    session: value.session as string | null,
    program: value.program as string,
    status: value.status as AgentTurn["status"],
    finished_at: value.finished_at as number | null,
    blocked_at: value.blocked_at as number | null,
  };
}

/** The `turn` agent fact: World derives it from its own reads. */
export const agentTurnField = declareData({
  feature: "agents",
  name: "turn",
  kind: "fact",
  owner: "world",
  validate: agentTurn,
  limit: AGENT_TURN_LIMIT,
  lifetime: "drop",
  syncScope: ["world"],
});

/** One connection's changed turns, by terminal; `null` clears a terminal's. */
export type AgentTurnOperation = {
  type: "turns";
  connection_id: string;
  turns: { terminal_id: string; turn: AgentTurn | null }[];
};

const OF_TERMINAL = `field='turn' AND json_extract(value,'$.connection_id')=?
  AND json_extract(value,'$.terminal_id')=?`;

/**
 * Saves each turn as the `turn` fact of the one live agent seated in its
 * terminal, in one transaction with the per-connection limit. A terminal no
 * single live agent is seated in yet saves nothing and is returned, so the
 * caller can try again once World's agent records seat it.
 */
export function writeAgentTurns(
  db: Database,
  operation: AgentTurnOperation,
  at: number,
): { unseated: string[] } {
  const unseated: string[] = [];
  const seated = db.query(
    `SELECT b.record_id AS agent FROM entities e JOIN world_bindings b ON b.record_id=e.id
     WHERE e.kind='agent' AND e.ended_at IS NULL
       AND json_extract(b.body,'$.policy')='seat'
       AND json_extract(b.body,'$.state')<>'ended'
       AND json_extract(b.body,'$.instance')=?
       AND json_extract(b.body,'$.native_id')=?`,
  );
  for (const { terminal_id, turn } of operation.turns) {
    if (turn === null) {
      db.query(`DELETE FROM facts WHERE ${OF_TERMINAL}`).run(
        operation.connection_id,
        terminal_id,
      );
      continue;
    }
    const value = agentTurn(turn);
    if (
      value.connection_id !== operation.connection_id ||
      value.terminal_id !== terminal_id
    )
      throw new Error("agent turn names another terminal");
    const agents = seated.all(operation.connection_id, terminal_id) as {
      agent: string;
    }[];
    if (agents.length !== 1) {
      unseated.push(terminal_id);
      continue;
    }
    const agent = agents[0]!.agent;
    // A newer turn in the terminal replaces any other agent's there.
    db.query(`DELETE FROM facts WHERE ${OF_TERMINAL} AND entity_id<>?`).run(
      operation.connection_id,
      terminal_id,
      agent,
    );
    db.query(
      `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,'turn','',?,1,?)
       ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value,
       revision=facts.revision+1, updated_at=excluded.updated_at
       WHERE facts.value IS NOT excluded.value`,
    ).run(agent, JSON.stringify(value), at);
  }
  // Past the limit, the least recently changed turns go first.
  db.query(
    `DELETE FROM facts WHERE field='turn' AND entity_id IN (
       SELECT entity_id FROM facts
       WHERE field='turn' AND json_extract(value,'$.connection_id')=?
       ORDER BY updated_at DESC, entity_id DESC LIMIT -1 OFFSET ?)`,
  ).run(operation.connection_id, AGENT_TURN_LIMIT);
  return { unseated };
}

/** The saved turns of live agents, least recently changed first. */
export function readAgentTurns(db: Database): AgentTurn[] {
  return (
    db
      .query(
        `SELECT f.value FROM facts f JOIN entities e ON e.id=f.entity_id
         WHERE f.field='turn' AND e.kind='agent' AND e.ended_at IS NULL
         ORDER BY f.updated_at, f.entity_id`,
      )
      .all() as { value: string }[]
  ).flatMap((row) => {
    try {
      return [agentTurn(JSON.parse(row.value))];
    } catch {
      return [];
    }
  });
}
