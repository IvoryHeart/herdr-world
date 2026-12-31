import type { Database } from "bun:sqlite";
import {
  AGENT_SHARE_LIMIT,
  parseWorldShare,
  type WorldShare,
} from "../../../shared/worldShares";
import { declareData } from "./catalog";

/**
 * A file an agent shared with the owner (#1837), saved as a `share` item
 * fact of the agent seated in the sharing terminal, keyed by the share's
 * ID. The record names the copy World made in its upload store (`stored`,
 * server/src/features/shares/store.ts) and the file it was copied from;
 * views get the published form (shared/worldShares.ts) without either path.
 *
 * An agent keeps at most AGENT_SHARE_LIMIT records. Past it only expired
 * records go, oldest first (their copies have left the upload store); a
 * share that would need a live record to go is refused instead. The file at
 * its source is never touched.
 */
export type AgentShare = Omit<WorldShare, "agent_id" | "state"> & {
  connection_id: string;
  terminal_id: string;
  /** The copy in World's upload store. */
  stored: string;
  /** The copy's device, inode and change time when World made it. */
  stored_id: string;
  /** The absolute path the file was copied from. */
  source: string;
};

/** A record's largest JSON form: the facts table keeps 4096 bytes a value. */
const SHARE_RECORD_BYTES = 4096;

const runtimeId = (value: unknown) =>
  typeof value === "string" && value.length > 0 && value.length <= 512;
const fileId = (value: unknown) =>
  typeof value === "string" && /^\d{1,24}:\d{1,24}:\d{1,30}$/.test(value);
const path = (value: unknown) =>
  typeof value === "string" &&
  value.startsWith("/") &&
  value.length <= 4096 &&
  !value.includes("\0");

/**
 * A saved share, or a thrown error for anything else.
 * @internal Exported for tests.
 */
export function agentShare(body: unknown): AgentShare {
  const value = body as Record<string, unknown> | null;
  const published = parseWorldShare(
    value && typeof value === "object"
      ? { ...value, agent_id: "a", state: "shared" }
      : null,
  );
  if (
    !published ||
    !runtimeId(value!.connection_id) ||
    !runtimeId(value!.terminal_id) ||
    !path(value!.stored) ||
    !fileId(value!.stored_id) ||
    !path(value!.source)
  )
    throw new Error("expected a shared file");
  // The agent is the record's owner, not a field of the item.
  const {
    id,
    name,
    size,
    type,
    kind,
    caption,
    by,
    send,
    shared_at,
    expires_at,
  } = published;
  return {
    id,
    name,
    size,
    type,
    kind,
    caption,
    by,
    send,
    shared_at,
    expires_at,
    connection_id: value!.connection_id as string,
    terminal_id: value!.terminal_id as string,
    stored: value!.stored as string,
    stored_id: value!.stored_id as string,
    source: value!.source as string,
  };
}

/** The `share` agent fact: World owns it; its item is the share ID. */
export const agentShareField = declareData({
  feature: "chat",
  name: "share",
  kind: "record",
  owner: "world",
  validate: agentShare,
  limit: AGENT_SHARE_LIMIT,
  lifetime: "drop",
  syncScope: ["world"],
});

/**
 * New shares from one terminal, saved on `agent`: only while it is still
 * the one live agent seated there, so a seat replaced while the files were
 * copied saves nothing.
 */
export type AgentShareOperation = {
  type: "shares";
  connection_id: string;
  terminal_id: string;
  agent: string;
  shares: AgentShare[];
};

/**
 * One agent's records after a write, newest first. `agent` is null when
 * that agent is no longer seated there; `full` when the agent already has
 * AGENT_SHARE_LIMIT records that have not expired. Neither saves anything.
 */
export type AgentSharesWrite = {
  agent: string | null;
  shares: AgentShare[];
  full?: true;
};

function agentSharesOf(db: Database, agent: string): AgentShare[] {
  return (
    db
      .query(
        `SELECT value FROM facts WHERE entity_id=? AND field='share'
         ORDER BY json_extract(value,'$.shared_at') DESC, item DESC`,
      )
      .all(agent) as { value: string }[]
  ).flatMap((row) => {
    try {
      return [agentShare(JSON.parse(row.value))];
    } catch {
      return [];
    }
  });
}

/**
 * Saves the shares on the one live agent seated in their terminal, in one
 * transaction with the per-agent limit. A terminal no single live agent is
 * seated in saves nothing (`agent: null`): `share` refuses then.
 */
export function writeAgentShares(
  db: Database,
  operation: AgentShareOperation,
  at: number,
): AgentSharesWrite {
  const agents = db
    .query(
      `SELECT b.record_id AS agent FROM entities e JOIN world_bindings b ON b.record_id=e.id
       WHERE e.kind='agent' AND e.ended_at IS NULL
         AND json_extract(b.body,'$.policy')='seat'
         AND json_extract(b.body,'$.state')<>'ended'
         AND json_extract(b.body,'$.instance')=?
         AND json_extract(b.body,'$.native_id')=?`,
    )
    .all(operation.connection_id, operation.terminal_id) as {
    agent: string;
  }[];
  if (agents.length !== 1 || agents[0]!.agent !== operation.agent)
    return { agent: null, shares: [] };
  const agent = operation.agent;
  const live = agentSharesOf(db, agent).filter(
    (share) => share.expires_at > at,
  ).length;
  if (live + operation.shares.length > AGENT_SHARE_LIMIT)
    return { agent, shares: [], full: true };
  for (const share of operation.shares) {
    const value = agentShare(share);
    if (
      value.connection_id !== operation.connection_id ||
      value.terminal_id !== operation.terminal_id
    )
      throw new Error("shared file names another terminal");
    const body = JSON.stringify(value);
    // The facts table's value limit (agent-store.ts FACT_VALUE_LIMIT).
    if (Buffer.byteLength(body) > SHARE_RECORD_BYTES)
      throw new Error("shared file record is too large");
    db.query(
      `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,'share',?,?,1,?)`,
    ).run(agent, value.id, body, at);
  }
  // Past the limit, the oldest expired records go; a live one never does.
  db.query(
    `DELETE FROM facts WHERE entity_id=? AND field='share' AND item IN (
       SELECT item FROM facts WHERE entity_id=? AND field='share'
         AND json_extract(value,'$.expires_at')<=?
       ORDER BY json_extract(value,'$.shared_at') ASC, item ASC
       LIMIT max(0, (SELECT count(*) FROM facts WHERE entity_id=? AND field='share') - ?))`,
  ).run(agent, agent, at, agent, AGENT_SHARE_LIMIT);
  return { agent, shares: agentSharesOf(db, agent) };
}

/** Live agents' saved shares, by agent, newest first. */
export function readAgentShares(
  db: Database,
): { agent: string; shares: AgentShare[] }[] {
  const agents = db
    .query(
      `SELECT DISTINCT f.entity_id AS agent FROM facts f JOIN entities e ON e.id=f.entity_id
       WHERE f.field='share' AND e.kind='agent' AND e.ended_at IS NULL
       ORDER BY f.entity_id`,
    )
    .all() as { agent: string }[];
  return agents.map(({ agent }) => ({
    agent,
    shares: agentSharesOf(db, agent),
  }));
}
