import type { Database } from "bun:sqlite";
import { type ApartmentChanges, readApartmentChanges } from "./apartments";
import { declareData } from "./catalog";
import { StorageWriteRejected, type StorageRequest } from "./world-protocol";
import type { createBindingWriter } from "./world-bindings";
import type { createWorldIds } from "./world-ids";
import { writePlaces, type PlaceOperation } from "./place-store";
import {
  writeAgentAppearance,
  writeAgentCopies,
  type AgentAppearanceOperation,
  type AgentCopyOperation,
} from "./agent-copy-store";
import {
  agentTurnField,
  writeAgentTurns,
  type AgentTurn,
  type AgentTurnOperation,
} from "./agent-turns";
import {
  agentShareField,
  writeAgentShares,
  type AgentShare,
  type AgentShareOperation,
  type AgentSharesWrite,
} from "./agent-shares";
import {
  observedNames,
  resolveAgentObservation,
  type AgentAppearance,
  type AgentName,
  type AgentObservation,
  type AgentRecord,
  type AgentResume,
} from "../world/agent-resolver";
import type {
  BindingEvent,
  BindingFence,
  BindingResolution,
  SourceBinding,
} from "../world/binding-types";

/**
 * The agent record (openspec world-agent-identity, design §4): one
 * `entities` row per agent and one `facts` row per field and item. Rows are
 * never deleted or trimmed; an agent ends by `ended_at`. Its seat is a
 * `seat` binding in `world_bindings`, and its ID comes from `world_ids`.
 */
export const agentStoreMigration = `CREATE TABLE entities (
 id TEXT PRIMARY KEY NOT NULL REFERENCES world_ids(id),
 kind TEXT NOT NULL CHECK(kind IN ('agent')),
 created_at INTEGER NOT NULL CHECK(created_at>=0),
 ended_at INTEGER CHECK(ended_at IS NULL OR ended_at>=created_at)
);
CREATE TABLE facts (
 entity_id TEXT NOT NULL REFERENCES entities(id),
 field TEXT NOT NULL CHECK(length(field)>0),
 item TEXT NOT NULL DEFAULT '',
 value TEXT NOT NULL CHECK(json_valid(value) AND length(value)<=4096),
 revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(entity_id,field,item)
) WITHOUT ROWID;
CREATE INDEX facts_field_item ON facts(field,item);`;

/** A fact value's largest JSON text, in bytes (the `facts` check). */
const FACT_VALUE_LIMIT = 4096;

const text = (body: unknown) => {
  if (typeof body !== "string" || !body) throw new Error("expected text");
  return body;
};
const optionalText = (body: unknown) => (body === null ? null : text(body));
/** An agent's World-owned name: at most 100 characters, its mirror or null. */
const NAME_LIMIT = 100;
function agentName(body: unknown): AgentName {
  const value = body as Record<string, unknown> | null;
  const bounded = (each: unknown) =>
    typeof each === "string" && each.trim() && each.length <= NAME_LIMIT;
  if (
    !value ||
    typeof value !== "object" ||
    !bounded(value.name) ||
    (value.mirror !== null && !bounded(value.mirror))
  )
    throw new Error("expected an agent name");
  return { name: value.name as string, mirror: value.mirror as string | null };
}
function agentResume(body: unknown): AgentResume | null {
  if (body === null) return null;
  const value = body as Record<string, unknown>;
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.terminal_id !== "string" ||
    !value.terminal_id ||
    !Number.isSafeInteger(value.since)
  )
    throw new Error("expected an agent resume");
  return { terminal_id: value.terminal_id, since: value.since as number };
}
const observed = (name: string, validate: (body: unknown) => unknown) =>
  declareData({
    feature: "agents",
    name,
    kind: "fact",
    owner: "observed",
    source: "runtime",
    validate,
    limit: null,
    lifetime: "native",
    syncScope: ["world"],
  });

/**
 * Every field an agent fact may hold, each with its one owner. A field is
 * declared by the World-as-one step that moves it, never ahead of it.
 * @internal exported for the store test.
 */
export const agentFields = {
  /** The harness kind seen in its seat. A label, never identity. */
  harness: observed("harness", text),
  /** The folder its harness runs in, last known. */
  folder: observed("folder", optionalText),
  /** One item per conversation, keyed `<harness>/<conversation ID>`. */
  conversation: {
    ...observed("conversation", (body) => {
      const value = body as Record<string, unknown> | null;
      if (
        !value ||
        typeof value !== "object" ||
        typeof value.connection_id !== "string" ||
        typeof value.first_seen !== "number"
      )
        throw new Error("expected a conversation entry");
      return value;
    }),
    source: "harness",
  },
  /** The conversation item it runs now, or null. */
  "conversation.current": {
    ...observed("conversation.current", optionalText),
    source: "harness",
  },
  /**
   * The name a rename command gave it (world-one-object 5.2), with the
   * runtime mirror World last saw agree. World-owned; a rename seen in the
   * runtime updates it (the resolver), never a view.
   */
  name: declareData({
    feature: "agents",
    name: "name",
    kind: "fact",
    owner: "world",
    validate: agentName,
    limit: null,
    lifetime: "native",
    syncScope: ["world"],
  }),
  /**
   * A resume World performed (task 9.2): the terminal its launch result
   * named and when, until a listing witnesses its harness there (null).
   */
  resume: declareData({
    feature: "agents",
    name: "resume",
    kind: "fact",
    owner: "world",
    validate: agentResume,
    limit: null,
    lifetime: "native",
    syncScope: ["world"],
  }),
  /** Its turn as World's reads saw it, herdr-core only (agent-turns.ts). */
  turn: agentTurnField,
  /** Files it shared with the owner, one item per share (agent-shares.ts). */
  share: agentShareField,
} as const;
type AgentField = keyof typeof agentFields;

export type AgentStoreOperation =
  /** A complete, current listing of one connection, read by `adapter`. */
  | { type: "observe"; adapter: string; observation: AgentObservation }
  /** The user's End: final, the record stays. */
  | { type: "end"; agent: string }
  /**
   * The user's "Same agent as …?": the away agent `earlier` takes the live
   * newcomer `agent`'s seat and the newcomer ends (task 9.1).
   */
  | { type: "same"; agent: string; earlier: string }
  /**
   * World's resume result (task 9.2): the away agent takes the terminal
   * World's launch started for its conversation at or after `launched_at`.
   */
  | {
      type: "resume";
      agent: string;
      adapter: string;
      connection_id: string;
      terminal_id: string;
      launched_at: number;
    }
  /** A rename command's name for a live agent (the command executor). */
  | { type: "rename"; agent: string; name: AgentName }
  /** A colour, look or status command's value for a live agent (8.2). */
  | AgentAppearanceOperation
  /** Host, room and tab places (place-store.ts). */
  | PlaceOperation
  /** The Board values of the agents they name (agent-copy-store.ts). */
  | AgentCopyOperation
  /** World's reads of herdr-core agents' turns (agent-turns.ts). */
  | AgentTurnOperation
  /** Files an agent shared with the owner (agent-shares.ts). */
  | AgentShareOperation;

export type AgentWriteResult = {
  /** Every record this write changed, ended ones included. */
  changed: AgentRecord[];
  /**
   * The residents of the agents this write changed, as it left them: Apartments
   * reads the agent records, so an agent observed, ended, resumed or renamed
   * may change them (task 7.5). Never the whole list (#1740).
   */
  apartments?: ApartmentChanges;
  /** The terminals a turns write found no seated agent for. */
  unseated?: string[];
  /** A shares write: the agent's records after it. */
  shares?: AgentSharesWrite;
};

type Stores = {
  ids: ReturnType<typeof createWorldIds>;
  bindings: ReturnType<typeof createBindingWriter>;
  incarnation: string;
};

function factRows(db: Database, id: string) {
  return db
    .query("SELECT field,item,value FROM facts WHERE entity_id=?")
    .all(id) as { field: string; item: string; value: string }[];
}

function seatOf(db: Database, id: string): AgentRecord["seat"] {
  const rows = db
    .query(
      "SELECT body FROM world_bindings WHERE record_id=? AND json_extract(body,'$.policy')='seat' AND json_extract(body,'$.state')<>'ended' ORDER BY id",
    )
    .all(id) as { body: string }[];
  const [binding] = rows.map((row) => JSON.parse(row.body) as SourceBinding);
  return binding
    ? {
        binding_id: binding.id,
        connection_id: binding.instance,
        terminal_id: binding.native_id,
      }
    : null;
}

function readAgent(db: Database, id: string): AgentRecord | null {
  const row = db
    .query(
      "SELECT id,created_at,ended_at FROM entities WHERE id=? AND kind='agent'",
    )
    .get(id) as Pick<AgentRecord, "id" | "created_at" | "ended_at"> | null;
  if (!row) return null;
  const rows = factRows(db, id);
  const facts = new Map(
    rows
      .filter((fact) => fact.item === "")
      .map((fact) => [fact.field, JSON.parse(fact.value) as unknown]),
  );
  const conversation =
    (facts.get("conversation.current") as string | null | undefined) ?? null;
  const seat = row.ended_at === null ? seatOf(db, id) : null;
  return {
    ...row,
    harness: String(facts.get("harness") ?? ""),
    folder: (facts.get("folder") as string | null | undefined) ?? null,
    conversation,
    seat,
    name: (facts.get("name") as AgentName | undefined) ?? null,
    ...(facts.get("resume")
      ? { resume: facts.get("resume") as AgentResume }
      : {}),
    ...appearanceOf(facts),
  };
}

const APPEARANCE_FIELDS = ["colour", "look", "status_text"] as const;

/** The appearance facts the agent holds, only when it holds any. */
function appearanceOf(facts: ReadonlyMap<string, unknown>) {
  const appearance: AgentAppearance = {};
  for (const field of APPEARANCE_FIELDS)
    if (facts.has(field))
      appearance[field] = (facts.get(field) as string | null) ?? null;
  return Object.keys(appearance).length ? { appearance } : {};
}

/** Agents not ended, oldest first; ended records stay in the store. */
export function readAgents(db: Database): AgentRecord[] {
  return (
    db
      .query(
        "SELECT id FROM entities WHERE kind='agent' AND ended_at IS NULL ORDER BY created_at,id",
      )
      .all() as { id: string }[]
  ).flatMap((row) => readAgent(db, row.id) ?? []);
}

/**
 * Sets one declared fact; an unchanged value writes nothing.
 * @internal exported for the store test.
 */
export function setAgentFact(
  db: Database,
  agent: string,
  field: AgentField,
  item: string,
  value: unknown,
  at: number,
) {
  const declared = agentFields[field];
  if (!declared) throw new Error(`undeclared agent field: ${String(field)}`);
  declared.validate(value);
  const body = JSON.stringify(value);
  if (Buffer.byteLength(body) > FACT_VALUE_LIMIT)
    throw new Error(`agent ${field} is larger than ${FACT_VALUE_LIMIT} bytes`);
  db.query(
    `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,?)
     ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value,
     revision=facts.revision+1, updated_at=excluded.updated_at
     WHERE facts.value IS NOT excluded.value`,
  ).run(agent, field, item, body, at);
}

/** An observed label (harness kind or folder), last known. */
function setAgentLabel(
  db: Database,
  agent: string,
  field: "harness" | "folder",
  value: string | null,
  at: number,
) {
  setAgentFact(db, agent, field, "", value, at);
}

/**
 * Makes `item` the agent's current conversation. A new item joins its
 * history; the one it leaves keeps its entry, closed by `last_seen`.
 */
function appendConversation(
  db: Database,
  agent: string,
  item: string | null,
  connectionId: string,
  source: string | null,
  at: number,
) {
  const previous = readAgent(db, agent)?.conversation ?? null;
  if (previous === item) return;
  const entry = (key: string) => {
    const row = db
      .query(
        "SELECT value FROM facts WHERE entity_id=? AND field='conversation' AND item=?",
      )
      .get(agent, key) as { value: string } | null;
    return row ? (JSON.parse(row.value) as Record<string, unknown>) : null;
  };
  if (previous) {
    const left = entry(previous);
    if (left)
      setAgentFact(
        db,
        agent,
        "conversation",
        previous,
        { ...left, last_seen: at },
        at,
      );
  }
  if (item) {
    const known = entry(item);
    setAgentFact(
      db,
      agent,
      "conversation",
      item,
      known
        ? { ...known, last_seen: null }
        : {
            connection_id: connectionId,
            source,
            first_seen: at,
            last_seen: null,
          },
      at,
    );
  }
  setAgentFact(db, agent, "conversation.current", "", item, at);
}

/** A new agent seated in `terminal`; its ID is never reused. */
function createAgent(
  db: Database,
  stores: Stores,
  seat: { adapter: string; connection_id: string; terminal_id: string },
  labels: { harness: string; folder: string | null },
  at: number,
): string {
  const id = stores.ids.issue("a");
  db.query(
    "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,NULL)",
  ).run(id, at);
  setAgentLabel(db, id, "harness", labels.harness, at);
  setAgentLabel(db, id, "folder", labels.folder, at);
  stores.bindings.execute(
    {
      type: "create",
      input: {
        record_id: id,
        slot: "seat/1",
        policy: "seat",
        adapter: seat.adapter,
        instance: seat.connection_id,
        kind: "terminal",
        native_id: seat.terminal_id,
        evidence: { terminals: [seat.terminal_id] },
      },
    },
    at,
  );
  return id;
}

/** Applies a binding event to an agent's seat binding. */
function resolveSeat(
  db: Database,
  stores: Stores,
  agent: string,
  event: BindingEvent,
  current: BindingFence | null,
  at: number,
) {
  const seat = seatOf(db, agent);
  if (!seat) return null;
  const saved = stores.bindings.execute(
    { type: "get", id: seat.binding_id },
    at,
  ) as SourceBinding;
  return stores.bindings.execute(
    {
      type: "resolve",
      id: saved.id,
      event,
      current,
      expectedRevision: saved.revision,
    },
    at,
  ) as BindingResolution | null;
}

/**
 * The agent a seated agent may be confirmed as (task 9.1): the one agent
 * with no seat that has not ended, ran the same harness and holds its
 * conversation. Null when there is none, or more than one.
 */
export function offeredAgent(
  records: readonly AgentRecord[],
  id: string,
): string | null {
  const agent = records.find((each) => each.id === id);
  if (!agent?.seat || agent.ended_at !== null || !agent.conversation)
    return null;
  const owners = records.filter(
    (each) =>
      !each.seat &&
      each.ended_at === null &&
      each.harness === agent.harness &&
      each.conversation === agent.conversation,
  );
  return owners.length === 1 ? owners[0]!.id : null;
}

/**
 * "Same agent as …?" confirmed: only while World still offers it (the
 * newcomer is seated and exactly one away agent ran its conversation). The
 * newcomer's seat ends and it ends; the earlier agent takes the same
 * terminal, unresolved until the next listing witnesses it, and its
 * conversation is open again.
 */
function sameAgent(
  db: Database,
  stores: Stores,
  newcomer: string,
  earlier: string,
  at: number,
) {
  const agent = readAgent(db, newcomer);
  if (!agent || offeredAgent(readAgents(db), newcomer) !== earlier)
    throw new Error("World no longer offers that agent");
  const seat = stores.bindings.execute(
    { type: "get", id: agent.seat!.binding_id },
    at,
  ) as SourceBinding;
  resolveSeat(db, stores, newcomer, { type: "user-detach" }, null, at);
  closeConversation(db, agent, at);
  db.query("UPDATE entities SET ended_at=? WHERE id=?").run(at, newcomer);
  seatAgain(db, stores, earlier, seat, at);
  reopenConversation(db, earlier, agent.conversation!, at);
  return [newcomer, earlier];
}

/**
 * A new seat binding for an agent that has none, in `seat`'s terminal. A
 * user's choice or World's own result is not a runtime observation: the
 * next listing attaches it.
 */
function seatAgain(
  db: Database,
  stores: Stores,
  agent: string,
  seat: Pick<SourceBinding, "adapter" | "instance" | "native_id" | "evidence">,
  at: number,
) {
  const slots = (
    db
      .query(
        "SELECT count(*) AS n FROM world_bindings WHERE record_id=? AND json_extract(body,'$.policy')='seat'",
      )
      .get(agent) as { n: number }
  ).n;
  const target = {
    adapter: seat.adapter,
    instance: seat.instance,
    kind: "terminal" as const,
    native_id: seat.native_id,
    evidence: structuredClone(seat.evidence),
  };
  const created = stores.bindings.execute(
    {
      type: "create",
      input: {
        record_id: agent,
        slot: `seat/${slots + 1}`,
        policy: "seat",
        ...structuredClone(target),
      },
    },
    at,
  ) as SourceBinding;
  stores.bindings.execute(
    {
      type: "resolve",
      id: created.id,
      event: { type: "user-keep", target },
      current: null,
      expectedRevision: created.revision,
    },
    at,
  );
}

/** `item` is the agent's current conversation again, open. */
function reopenConversation(
  db: Database,
  agent: string,
  item: string,
  at: number,
) {
  const entry = db
    .query(
      "SELECT value FROM facts WHERE entity_id=? AND field='conversation' AND item=?",
    )
    .get(agent, item) as { value: string } | null;
  if (entry)
    setAgentFact(
      db,
      agent,
      "conversation",
      item,
      { ...JSON.parse(entry.value), last_seen: null },
      at,
    );
  setAgentFact(db, agent, "conversation.current", "", item, at);
}

/**
 * World's resume result (task 9.2, design §2): an away agent with a known
 * conversation takes the terminal World's launch started for it. A
 * newcomer World admitted in that terminal before this commit (a listing
 * read between the launch and its result) is the same process: it ends,
 * as a confirmed "Same agent" newcomer does. Any other holder refuses.
 */
function resumeAgent(
  db: Database,
  stores: Stores,
  operation: Extract<AgentStoreOperation, { type: "resume" }>,
  at: number,
) {
  const record = readAgent(db, operation.agent);
  if (
    !record ||
    record.ended_at !== null ||
    record.seat ||
    !record.conversation
  )
    throw new Error("That agent is no longer away with a conversation.");
  const holders = readAgents(db).filter(
    (each) =>
      each.seat?.connection_id === operation.connection_id &&
      each.seat.terminal_id === operation.terminal_id,
  );
  for (const holder of holders) {
    if (
      holder.created_at < operation.launched_at ||
      holder.harness !== record.harness
    )
      throw new Error("Another agent already sits in that terminal.");
    resolveSeat(db, stores, holder.id, { type: "user-detach" }, null, at);
    closeConversation(db, holder, at);
    db.query("UPDATE entities SET ended_at=? WHERE id=?").run(at, holder.id);
  }
  seatAgain(
    db,
    stores,
    record.id,
    {
      adapter: operation.adapter,
      instance: operation.connection_id,
      native_id: operation.terminal_id,
      evidence: { terminals: [operation.terminal_id] },
    },
    at,
  );
  reopenConversation(db, record.id, record.conversation, at);
  setAgentFact(
    db,
    record.id,
    "resume",
    "",
    { terminal_id: operation.terminal_id, since: at },
    at,
  );
  return [record.id, ...holders.map((each) => each.id)];
}

/** Final: the record stays, its seat binding ends, it never returns. */
function endAgent(db: Database, stores: Stores, agent: string, at: number) {
  const record = readAgent(db, agent);
  if (!record) throw new Error(`unknown agent: ${agent}`);
  if (record.ended_at !== null) return;
  resolveSeat(db, stores, agent, { type: "user-detach" }, null, at);
  closeConversation(db, record, at);
  db.query("UPDATE entities SET ended_at=? WHERE id=?").run(at, agent);
}

function closeConversation(db: Database, record: AgentRecord, at: number) {
  if (!record.conversation) return;
  const row = db
    .query(
      "SELECT value FROM facts WHERE entity_id=? AND field='conversation' AND item=?",
    )
    .get(record.id, record.conversation) as { value: string } | null;
  if (row)
    setAgentFact(
      db,
      record.id,
      "conversation",
      record.conversation,
      { ...JSON.parse(row.value), last_seen: at },
      at,
    );
}

/**
 * One complete listing, resolved against the stored agents in the writer's
 * transaction. The seat bindings take the same listing, so a seat attaches
 * and ends by its declared policy, in agreement with the resolver.
 */
function observe(
  db: Database,
  stores: Stores,
  operation: Extract<AgentStoreOperation, { type: "observe" }>,
  at: number,
): string[] {
  const { adapter, observation } = operation;
  const agents = readAgents(db);
  const changes = resolveAgentObservation(agents, observation);
  // A rename made in the runtime: the record follows its source.
  const renamed = observedNames(agents, observation);
  for (const each of renamed)
    setAgentFact(db, each.agent, "name", "", each.name, at);
  if (!changes.length) return renamed.map((each) => each.agent);
  const fence: BindingFence = {
    adapter,
    instance: observation.connection_id,
    service_incarnation: stores.incarnation,
    generation: observation.generation,
  };
  const occupant = new Map(
    observation.occupants.map((each) => [each.terminal_id, each]),
  );
  const listing = (harness: string): BindingEvent => ({
    type: "listing",
    fence,
    complete: true,
    entities: observation.occupants
      .filter((each) => each.harness === harness)
      .map((each) => ({
        native_id: each.terminal_id,
        terminals: [each.terminal_id],
      })),
  });
  const touched: string[] = renamed.map((each) => each.agent);
  for (const change of changes) {
    if (change.type === "create") {
      const id = createAgent(
        db,
        stores,
        {
          adapter,
          connection_id: observation.connection_id,
          terminal_id: change.terminal_id,
        },
        { harness: change.harness, folder: change.folder },
        at,
      );
      const seat = resolveSeat(
        db,
        stores,
        id,
        listing(change.harness),
        fence,
        at,
      );
      if (seat?.binding.state !== "attached")
        throw new Error("a new agent's seat did not attach");
      appendConversation(
        db,
        id,
        change.conversation,
        observation.connection_id,
        occupant.get(change.terminal_id)?.source ?? null,
        at,
      );
      touched.push(id);
      continue;
    }
    const record = readAgent(db, change.agent);
    if (!record) continue;
    touched.push(record.id);
    if (change.type === "resumed")
      setAgentFact(db, record.id, "resume", "", null, at);
    else if (change.type === "folder")
      setAgentLabel(db, record.id, "folder", change.folder, at);
    else if (change.type === "conversation")
      appendConversation(
        db,
        record.id,
        change.conversation,
        observation.connection_id,
        occupant.get(record.seat!.terminal_id)?.source ?? null,
        at,
      );
    else {
      const seat = resolveSeat(
        db,
        stores,
        record.id,
        listing(record.harness),
        fence,
        at,
      );
      if (seat?.binding.state !== "ended")
        throw new Error("an agent's seat did not end with its terminal");
      closeConversation(db, record, at);
      if (record.resume) setAgentFact(db, record.id, "resume", "", null, at);
      if (change.type === "end")
        db.query("UPDATE entities SET ended_at=? WHERE id=?").run(
          at,
          record.id,
        );
    }
  }
  return touched;
}

/** A rename command's name; only a live (not ended) agent takes one. */
function renameAgent(db: Database, agent: string, name: AgentName, at: number) {
  const record = readAgent(db, agent);
  if (!record || record.ended_at !== null)
    throw new Error(`unknown agent: ${agent}`);
  setAgentFact(db, agent, "name", "", name, at);
}

/** The single writer's entry: every operation is one transaction. */
export function writeAgents(
  db: Database,
  stores: Stores,
  operation: AgentStoreOperation,
  at: number,
): AgentWriteResult {
  if (operation.type === "turns")
    return { changed: [], ...writeAgentTurns(db, operation, at) };
  if (operation.type === "shares")
    return { changed: [], shares: writeAgentShares(db, operation, at) };
  if (operation.type === "places" || operation.type === "place-closed") {
    writePlaces(db, stores, operation, at);
    return { changed: [] };
  }
  if (operation.type === "agent-copy" || operation.type === "appearance") {
    // An appearance fact the copy or command changed reaches the port's
    // records, so the next publication reads it.
    const ids =
      operation.type === "appearance"
        ? [operation.agent]
        : operation.copies.map((copy) => copy.agent);
    const before = new Map(
      ids.map((id) => [id, JSON.stringify(readAgent(db, id)?.appearance)]),
    );
    if (operation.type === "appearance")
      writeAgentAppearance(db, operation, at);
    else writeAgentCopies(db, operation, at);
    return {
      changed: [...before].flatMap(([id, appearance]) => {
        const record = readAgent(db, id);
        return record && JSON.stringify(record.appearance) !== appearance
          ? [record]
          : [];
      }),
    };
  }
  const touched =
    operation.type === "observe"
      ? observe(db, stores, operation, at)
      : operation.type === "rename"
        ? (renameAgent(db, operation.agent, operation.name, at),
          [operation.agent])
        : operation.type === "same"
          ? sameAgent(db, stores, operation.agent, operation.earlier, at)
          : operation.type === "resume"
            ? resumeAgent(db, stores, operation, at)
            : (endAgent(db, stores, operation.agent, at), [operation.agent]);
  const ids = [...new Set(touched)];
  const changed = ids.flatMap((id) => readAgent(db, id) ?? []);
  return changed.length
    ? { changed, apartments: readApartmentChanges(db, ids) }
    : { changed };
}

export type AgentsPort = {
  /** Agents not ended, as last committed. */
  list(): AgentRecord[];
  /** Resolves one listing; the changed records, or none. */
  observe(
    adapter: string,
    observation: AgentObservation,
  ): Promise<AgentRecord[]>;
  end(agent: string): Promise<AgentRecord[]>;
  /** The user's "Same agent as …?" (task 9.1). */
  same(agent: string, earlier: string): Promise<AgentRecord[]>;
  /** World's resume result (task 9.2). */
  resume(
    operation: Omit<Extract<AgentStoreOperation, { type: "resume" }>, "type">,
  ): Promise<AgentRecord[]>;
  /** A rename command's name (the command executor only). */
  rename(agent: string, name: AgentName): Promise<AgentRecord[]>;
  /** A colour, look or status command's value (the command executor only). */
  appearance(
    agent: string,
    field: AgentAppearanceOperation["field"],
    value: string | null,
  ): Promise<AgentRecord[]>;
  /**
   * Copies the Board's values onto places (place-store.ts) and agents
   * (agent-copy-store.ts), or ends a closed place.
   */
  copy(operation: PlaceOperation | AgentCopyOperation): Promise<unknown>;
  /** The turns saved before this start (agent-turns.ts). */
  savedTurns(): AgentTurn[];
  /** Saves one connection's changed turns; the terminals left unseated. */
  saveTurns(operation: Omit<AgentTurnOperation, "type">): Promise<string[]>;
  /** Live agents' shared files, newest first (agent-shares.ts). */
  savedShares(): ReadonlyMap<string, readonly AgentShare[]>;
  /** Saves new shares on the agent seated in their terminal. */
  saveShares(
    operation: Omit<AgentShareOperation, "type">,
  ): Promise<AgentSharesWrite>;
  close(): void;
};

export function createAgentsPort(
  initial: readonly AgentRecord[],
  request: <T>(operation: StorageRequest) => Promise<T>,
  /** Apartments' port takes the residents an agent write changed. */
  onResidents?: (changes: ApartmentChanges) => void,
  turns: readonly AgentTurn[] = [],
  savedShares: readonly { agent: string; shares: AgentShare[] }[] = [],
): AgentsPort {
  const shares = new Map(
    savedShares.map((one) => [one.agent, one.shares] as const),
  );
  const agents = new Map(initial.map((agent) => [agent.id, agent]));
  let closed = false;
  let queue: Promise<unknown> = Promise.resolve();
  const changedBy = async (result: Promise<AgentWriteResult>) =>
    (await result).changed;
  const write = (operation: AgentStoreOperation) => {
    const run = async () => {
      if (closed) throw new StorageWriteRejected("World storage is closed");
      const result = await request<AgentWriteResult>({
        type: "agents",
        operation,
      });
      const { changed } = result;
      for (const agent of changed)
        if (agent.ended_at === null) agents.set(agent.id, agent);
        else agents.delete(agent.id);
      if (result.apartments) onResidents?.(result.apartments);
      return result;
    };
    const task = queue.then(run, run);
    queue = task.catch(() => undefined);
    return task;
  };
  return {
    list: () => structuredClone([...agents.values()]),
    observe: (adapter, observation) =>
      changedBy(write({ type: "observe", adapter, observation })),
    end: (agent) => changedBy(write({ type: "end", agent })),
    same: (agent, earlier) =>
      changedBy(write({ type: "same", agent, earlier })),
    resume: (operation) => changedBy(write({ type: "resume", ...operation })),
    rename: (agent, name) => changedBy(write({ type: "rename", agent, name })),
    appearance: (agent, field, value) =>
      changedBy(write({ type: "appearance", agent, field, value })),
    copy: (operation) => changedBy(write(operation)),
    savedTurns: () => structuredClone([...turns]),
    saveTurns: async (operation) =>
      (await write({ type: "turns", ...operation })).unseated ?? [],
    savedShares: () => {
      // Only live agents' records: an ended agent's stay in its facts.
      const live = new Set(agents.keys());
      return new Map(
        [...shares]
          .filter(([agent]) => live.has(agent))
          .map(([agent, list]) => [agent, structuredClone([...list])] as const),
      );
    },
    saveShares: async (operation) => {
      const result = (await write({ type: "shares", ...operation })).shares ?? {
        agent: null,
        shares: [],
      };
      // A refused write (seat replaced, or at the limit) changed nothing.
      if (result.agent && !result.full) shares.set(result.agent, result.shares);
      return structuredClone(result);
    },
    close: () => {
      closed = true;
    },
  };
}
