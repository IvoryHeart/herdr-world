/**
 * The conversations agent records hold (openspec world-agent-identity task
 * 7.5): every `conversation` fact item of every agent, ended ones included,
 * for Apartments. Read-only; the agent store writes them.
 */
import type { Database } from "bun:sqlite";
import { APARTMENT_CAPACITY } from "../../../shared/apartments";
import type { AgentName } from "../world/agent-resolver";

/**
 * One conversation an agent's record holds (task 7.5): every item, the
 * current one, earlier ones and an ended agent's, with where it ran and when
 * World first and last saw it there (`last_seen` null: still current).
 */
export type AgentConversation = {
  agent: string;
  ended_at: number | null;
  /** `<harness>/<conversation ID>`. */
  item: string;
  harness: string;
  folder: string | null;
  name: string | null;
  connection_id: string;
  first_seen: number;
  last_seen: number | null;
};

/**
 * Recorded conversations, newest first: the open ones, then by when they
 * were last seen. At most `limit`, as many as Apartments can list, so memory
 * stays bounded while the facts themselves are never trimmed. `agents`
 * narrows the read to those agents' items.
 */
export function readAgentConversations(
  db: Database,
  agents?: readonly string[],
  limit = APARTMENT_CAPACITY,
): AgentConversation[] {
  if (agents && !agents.length) return [];
  const only = agents ? `AND e.id IN (${agents.map(() => "?").join(",")})` : "";
  const fact = (field: string) =>
    `(SELECT value FROM facts WHERE entity_id=e.id AND field='${field}' AND item='')`;
  const rows = db
    .query(
      `SELECT e.id agent,e.ended_at,f.item,f.value,${fact("folder")} folder,${fact("name")} name
       FROM facts f JOIN entities e ON e.id=f.entity_id
       WHERE e.kind='agent' AND f.field='conversation' ${only}
       ORDER BY json_extract(f.value,'$.last_seen') IS NOT NULL,
        json_extract(f.value,'$.last_seen') DESC,
        json_extract(f.value,'$.first_seen') DESC, e.id, f.item
       LIMIT ?`,
    )
    .all(...(agents ?? []), limit) as {
    agent: string;
    ended_at: number | null;
    item: string;
    value: string;
    folder: string | null;
    name: string | null;
  }[];
  return rows.flatMap((row) => {
    const entry = JSON.parse(row.value) as Record<string, unknown>;
    const slash = row.item.indexOf("/");
    if (slash <= 0 || typeof entry.connection_id !== "string") return [];
    const name = row.name
      ? (JSON.parse(row.name) as AgentName | null)?.name
      : null;
    return [
      {
        agent: row.agent,
        ended_at: row.ended_at,
        item: row.item,
        harness: row.item.slice(0, slash),
        folder: row.folder ? (JSON.parse(row.folder) as string | null) : null,
        name: name ?? null,
        connection_id: entry.connection_id,
        first_seen: Number(entry.first_seen),
        last_seen: typeof entry.last_seen === "number" ? entry.last_seen : null,
      },
    ];
  });
}

/** Newest first, as readAgentConversations orders them. */
export function newestConversation(a: AgentConversation, b: AgentConversation) {
  if ((a.last_seen === null) !== (b.last_seen === null))
    return a.last_seen === null ? -1 : 1;
  return (
    (b.last_seen ?? 0) - (a.last_seen ?? 0) ||
    b.first_seen - a.first_seen ||
    a.agent.localeCompare(b.agent) ||
    a.item.localeCompare(b.item)
  );
}
