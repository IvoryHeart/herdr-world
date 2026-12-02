import type { Database } from "bun:sqlite";
import {
  APARTMENT_CAPACITY,
  APARTMENT_LIMITS,
  APARTMENT_MOVE_OUTS,
  type ApartmentLink,
  parseApartmentAppearance,
  type ApartmentResident,
  apartmentSessionKey,
  apartmentUsageAgentIds,
  isApartmentSession,
} from "../../../shared/apartments";

import { declareData } from "./catalog";
import { createWorldIds } from "./world-ids";
import { StorageWriteRejected, type StorageRequest } from "./world-protocol";

/**
 * Durable apartment residents (shared/apartments.ts). Each row is one
 * finished agent; writes add one resident, add residents found in harness
 * histories, add the last report one left (read after it moved in), or
 * evict some, and every write applies capacity in the same transaction.
 * One harness session is one resident: a move-in replaces a record of the
 * same session, and an eviction is remembered so history never brings
 * that session back (a later observed end does).
 */
export const apartmentsMigration = `CREATE TABLE apartment_residents (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)>0),
 moved_out_at INTEGER NOT NULL CHECK(moved_out_at>=0),
 body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE INDEX apartment_residents_age ON apartment_residents(moved_out_at);`;

/** Residents keyed by session, and the sessions evicted. */
export const apartmentSessionsMigration = `ALTER TABLE apartment_residents ADD COLUMN session_key TEXT;
UPDATE apartment_residents SET session_key=coalesce(json_extract(body,'$.harness'),'')||'/'||json_extract(body,'$.session_id') WHERE json_extract(body,'$.session_id') IS NOT NULL;
CREATE INDEX apartment_residents_session ON apartment_residents(session_key);
CREATE TABLE apartment_evictions (
 session_key TEXT PRIMARY KEY NOT NULL CHECK(length(session_key)>0),
 at INTEGER NOT NULL
);
CREATE INDEX apartment_evictions_age ON apartment_evictions(at);`;

/** At most this many found residents per write. */
export const APARTMENT_FOUND_BATCH = 500;

export type ApartmentMoveIn = Omit<ApartmentResident, "id">;

/** A listed resident as a move-in: the same facts without its ID. */
export function residentMoveIn(resident: ApartmentResident): ApartmentMoveIn {
  const value: ApartmentMoveIn & { id?: string } = { ...resident };
  delete value.id;
  return value;
}

export type ApartmentOperation =
  | { type: "move-in"; resident: ApartmentMoveIn }
  /** Asleep residents from harness histories; known or evicted ones skip. */
  | { type: "found"; residents: ApartmentMoveIn[] }
  | { type: "report"; id: string; last_report: string }
  | { type: "evict"; ids: string[] };

export type ApartmentWriteResult = {
  residents: ApartmentResident[];
  /** A move-in's new resident ID, so concurrent move-ins keep their own. */
  id?: string;
};

export type ApartmentsPort = {
  list(): ApartmentResident[];
  get(id: string): ApartmentResident | undefined;
  /** Residents' sessions (apartmentSessionKey), without copying them. */
  sessionKeys(): ReadonlySet<string>;
  moveIn(resident: ApartmentMoveIn): Promise<ApartmentResident>;
  /**
   * Residents found in harness histories. A session already resident or
   * evicted is skipped; a found one written since is brought up to date.
   */
  found(residents: readonly ApartmentMoveIn[]): Promise<void>;
  /** Adds the last report a resident left; a resident gone since is skipped. */
  report(id: string, lastReport: string): Promise<void>;
  evict(ids: readonly string[]): Promise<void>;
  /**
   * The list an agent write returned: Apartments reads the agent records,
   * so ending, resuming or observing an agent changes it too.
   */
  replace(residents: readonly ApartmentResident[]): void;
  /** Called after `replace` changed the list. */
  onChange(listener: () => void): () => void;
  close(): void;
};

const fail = (why: string): never => {
  throw new Error(`invalid apartment resident: ${why}`);
};
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const time = (value: unknown, field: string) =>
  Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : fail(field);
/** One bounded line or paragraph; control characters other than newlines go. */
function text(value: unknown, field: string, max: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return fail(field);
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strips them
  const clean = value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ");
  const trimmed = clean.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

function link(value: unknown): ApartmentLink {
  if (!record(value)) return fail("link");
  if (value.kind !== "pr" && value.kind !== "issue") return fail("link kind");
  if (!Number.isSafeInteger(value.number) || (value.number as number) <= 0)
    return fail("link number");
  const repo = text(value.repo, "link repo", APARTMENT_LIMITS.label);
  const url = text(value.url, "link url", APARTMENT_LIMITS.url);
  const title = text(value.title, "link title", APARTMENT_LIMITS.label);
  if (url && !/^https:\/\//.test(url)) return fail("link url");
  return {
    kind: value.kind,
    number: value.number as number,
    ...(repo ? { repo } : {}),
    ...(url ? { url } : {}),
    ...(title ? { title } : {}),
  };
}

/** Validates and bounds one resident (without its ID). */
export function parseApartmentMoveIn(value: unknown): ApartmentMoveIn {
  if (!record(value)) return fail("not an object");
  const name = text(value.name, "name", APARTMENT_LIMITS.name) ?? fail("name");
  const connectionId =
    text(value.connection_id, "connection", APARTMENT_LIMITS.label) ??
    fail("connection");
  const terminalId =
    text(value.terminal_id, "terminal", APARTMENT_LIMITS.label) ??
    fail("terminal");
  if (value.runtime !== "herdr" && value.runtime !== "herdr-core")
    return fail("runtime");
  if (!APARTMENT_MOVE_OUTS.includes(value.move_out as never))
    return fail("move_out");
  const links = Array.isArray(value.links) ? value.links : [];
  const seen = new Set<string>();
  return {
    name,
    harness: text(value.harness, "harness", APARTMENT_LIMITS.harness),
    cwd: text(value.cwd, "cwd", APARTMENT_LIMITS.path),
    room: text(value.room, "room", APARTMENT_LIMITS.label),
    tab: text(value.tab, "tab", APARTMENT_LIMITS.label),
    connection_id: connectionId,
    connection_label:
      text(
        value.connection_label,
        "connection label",
        APARTMENT_LIMITS.label,
      ) ?? connectionId,
    runtime: value.runtime,
    terminal_id: terminalId,
    first_seen_at: time(value.first_seen_at, "first_seen_at"),
    moved_out_at: time(value.moved_out_at, "moved_out_at"),
    move_out: value.move_out as ApartmentResident["move_out"],
    summary: text(value.summary, "summary", APARTMENT_LIMITS.text),
    last_report: text(value.last_report, "last report", APARTMENT_LIMITS.text),
    links: links
      .map(link)
      .filter((item) => {
        const key = `${item.kind}:${item.repo ?? ""}#${item.number}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, APARTMENT_LIMITS.links),
    session_id: text(value.session_id, "session", APARTMENT_LIMITS.session),
    appearance: parseApartmentAppearance(value.appearance),
    usage_agent_ids: apartmentUsageAgentIds(value.usage_agent_ids),
  };
}

/**
 * A fact value's largest JSON text: the `facts` check counts characters
 * (SQLite's `length`); a JS string's length counts UTF-16 units, never
 * fewer, so a value within it passes the check.
 */
const FACT_LIMIT = 4096;
const factSize = (value: unknown) => JSON.stringify(value).length;

const apartmentFact = (name: string, validate: (body: unknown) => unknown) =>
  declareData({
    feature: "apartments",
    name,
    kind: "fact",
    owner: "world",
    validate,
    limit: null,
    lifetime: "native",
    syncScope: ["world"],
  });
const nullable =
  (check: (body: unknown) => boolean, what: string) => (body: unknown) => {
    if (body !== null && !check(body)) throw new Error(`expected ${what}`);
    return body;
  };

/**
 * What Apartments keeps on an agent record (openspec world-agent-identity
 * task 7.5): one item per conversation it moved out with (`<harness>/<ID>`,
 * or '' for an agent with none). The agent's harness, folder and
 * conversation entry stay its own facts (agent-store.ts).
 * @internal exported for the store test.
 */
export const apartmentFields = {
  /** How it left: where it sat, when, how, its look and usage. */
  apartment: apartmentFact(
    "apartment",
    nullable(
      (body) =>
        record(body) &&
        APARTMENT_MOVE_OUTS.includes(body.move_out as never) &&
        Number.isSafeInteger(body.moved_out_at),
      "an apartment move-out",
    ),
  ),
  /** Its last task summary. */
  "apartment.summary": apartmentFact(
    "apartment.summary",
    nullable((body) => typeof body === "string", "a summary"),
  ),
  /** Its last report, read after it moved out. */
  "apartment.report": apartmentFact(
    "apartment.report",
    nullable((body) => typeof body === "string", "a report"),
  ),
  /**
   * Pull requests and issues linked to it. Links past one value's limit
   * continue in items `<item>#1`, `<item>#2`… (linkChunks), so none is lost.
   */
  "apartment.links": apartmentFact(
    "apartment.links",
    nullable((body) => Array.isArray(body), "links"),
  ),
  /** When the person evicted it; Apartments lists it no more. */
  "apartment.evicted": apartmentFact(
    "apartment.evicted",
    nullable((body) => Number.isSafeInteger(body), "an eviction time"),
  ),
} as const;
type ApartmentField = keyof typeof apartmentFields;

/** The move-out record, without what the agent and other facts hold. */
type MoveOutRecord = Omit<
  ApartmentMoveIn,
  "harness" | "session_id" | "summary" | "last_report" | "links"
>;

/** Cuts `text` so its JSON is `excess` characters shorter, or more. */
const cut = (text: string, excess: number) => {
  const keep = text.length - excess - 2;
  return keep > 0 ? `${text.slice(0, keep)}…` : null;
};

/**
 * A move-out record within the fact limit. Bounded fields fit it whole;
 * only a record of paths and labels full of escaped quotes could pass it,
 * and that loses the end of its longest text.
 */
function fitRecord(value: MoveOutRecord): MoveOutRecord {
  const fitted = { ...value };
  const keys = ["cwd", "room", "tab", "name", "connection_label"] as const;
  for (
    let size = factSize(fitted);
    size > FACT_LIMIT;
    size = factSize(fitted)
  ) {
    const key = [...keys].sort(
      (a, b) => (fitted[b]?.length ?? 0) - (fitted[a]?.length ?? 0),
    )[0]!;
    const text = fitted[key];
    if (!text) throw new Error("apartment record is too large");
    const shorter = cut(text, size - FACT_LIMIT);
    if (key === "name" || key === "connection_label")
      fitted[key] = shorter ?? "…";
    else fitted[key] = shorter;
  }
  return fitted;
}
/**
 * A summary or report: at most APARTMENT_LIMITS.text characters, so its
 * JSON fits whole even when every character is escaped as two.
 */
const fitText = (text: string | null) => {
  let fitted = text;
  for (let size = factSize(fitted); fitted && size > FACT_LIMIT; )
    size = factSize((fitted = cut(fitted, size - FACT_LIMIT)));
  return fitted;
};
/** At most this many link chunks (APARTMENT_LIMITS.links links). */
const LINK_CHUNKS = APARTMENT_LIMITS.links;
const linkChunkItem = (item: string, index: number) =>
  index ? `${item}#${index}` : item;
/** Links in values within the fact limit, in order; one when they fit. */
function linkChunks(links: readonly ApartmentLink[]): ApartmentLink[][] {
  const chunks: ApartmentLink[][] = [[]];
  for (const each of links) {
    const last = chunks.at(-1)!;
    if (last.length && factSize([...last, each]) > FACT_LIMIT)
      chunks.push([each]);
    else last.push(each);
  }
  return chunks;
}

function putFact(
  db: Database,
  agent: string,
  field: ApartmentField | "harness" | "folder" | "conversation",
  item: string,
  value: unknown,
  at: number,
) {
  if (field in apartmentFields)
    apartmentFields[field as ApartmentField].validate(value);
  const body = JSON.stringify(value);
  if (body.length > FACT_LIMIT)
    throw new Error(
      `apartment ${field} is longer than ${FACT_LIMIT} characters`,
    );
  db.query(
    `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,?)
     ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value,
     revision=facts.revision+1, updated_at=excluded.updated_at
     WHERE facts.value IS NOT excluded.value`,
  ).run(agent, field, item, body, at);
}
const factValue = <T>(
  db: Database,
  agent: string,
  field: string,
  item: string,
): T | undefined => {
  const row = db
    .query("SELECT value FROM facts WHERE entity_id=? AND field=? AND item=?")
    .get(agent, field, item) as { value: string } | null;
  return row ? (JSON.parse(row.value) as T) : undefined;
};

/**
 * A resident's ID: its agent and conversation item (`<agent>/<item>`), or the
 * agent alone for one without a conversation. Agent IDs hold no `/`.
 */
const residentId = (agent: string, item: string) =>
  item ? `${agent}/${item}` : agent;
function residentOf(id: unknown): { agent: string; item: string } | null {
  if (typeof id !== "string" || !id) return null;
  const slash = id.indexOf("/");
  return slash < 0
    ? { agent: id, item: "" }
    : { agent: id.slice(0, slash), item: id.slice(slash + 1) };
}

type ListedRow = {
  agent: string;
  ended_at: number | null;
  item: string;
  conversation: string | null;
  apartment: string | null;
  summary: string | null;
  report: string | null;
  links: string | null;
  harness: string | null;
  folder: string | null;
  name: string | null;
  seat: string | null;
};

const parsed = <T>(value: string | null): T | null =>
  value === null ? null : (JSON.parse(value) as T);

/** One listed row as a resident, or null when it is not one. */
function listedResident(row: ListedRow): ApartmentResident | null {
  const slash = row.item.indexOf("/");
  const harness =
    slash > 0 ? row.item.slice(0, slash) : parsed<string>(row.harness);
  const session = slash > 0 ? row.item.slice(slash + 1) : null;
  const saved = parsed<MoveOutRecord>(row.apartment);
  const entry = parsed<Record<string, unknown>>(row.conversation);
  const seat = parsed<{ adapter?: string; native_id?: string }>(row.seat);
  let base: Omit<MoveOutRecord, never>;
  if (saved) base = saved;
  else if (
    entry &&
    typeof entry.connection_id === "string" &&
    // A recorded conversation with no well-formed session is no resident;
    // a move-out keeps the session it was recorded with.
    (session === null || isApartmentSession(session))
  ) {
    // A conversation the record holds without a move-out: World's agent ran
    // it, so it is listed as the record has it (task 7.5).
    const first = Number(entry.first_seen);
    const last = typeof entry.last_seen === "number" ? entry.last_seen : first;
    base = {
      name: parsed<{ name?: string }>(row.name)?.name ?? harness ?? "agent",
      cwd: parsed<string>(row.folder),
      room: null,
      tab: null,
      connection_id: entry.connection_id,
      // Its host's label is the service's to show (WorldApartments.list).
      connection_label: entry.connection_id,
      runtime: seat?.adapter === "herdr-core" ? "herdr-core" : "herdr",
      terminal_id: seat?.native_id ?? `session:${session ?? row.agent}`,
      first_seen_at: first,
      moved_out_at: Math.max(first, last),
      move_out: row.ended_at === null ? "found" : "ended",
      appearance: null,
      usage_agent_ids: [],
    };
  } else return null;
  try {
    return {
      ...parseApartmentMoveIn({
        ...base,
        cwd: base.cwd ?? parsed<string>(row.folder),
        harness,
        session_id: session,
        summary: parsed<string>(row.summary),
        last_report: parsed<string>(row.report),
        links: (parsed<(ApartmentLink[] | null)[]>(row.links) ?? []).flatMap(
          (chunk) => chunk ?? [],
        ),
      }),
      id: residentId(row.agent, row.item),
    };
  } catch {
    return null;
  }
}

const OPEN = Number.MAX_SAFE_INTEGER;

/**
 * Every resident, oldest first: each conversation an agent record holds,
 * live or ended, and each move-out it recorded, unless evicted. One
 * conversation two records hold is listed once: the newest move-out, else
 * the newest record of it. At most `capacity` distinct residents, the
 * newest; the records themselves are never trimmed.
 */
export function readApartments(
  db: Database,
  bounds: { capacity?: number } = {},
): ApartmentResident[] {
  const capacity = bounds.capacity ?? APARTMENT_CAPACITY;
  const fact = (alias: string, field: string) =>
    `LEFT JOIN facts ${alias} ON ${alias}.entity_id=e.id AND ${alias}.field='${field}' AND ${alias}.item=k.item`;
  const own = (field: string) =>
    `(SELECT value FROM facts WHERE entity_id=r.agent AND field='${field}' AND item='')`;
  const at = `coalesce(json_extract(a.value,'$.moved_out_at'),json_extract(c.value,'$.last_seen'),${OPEN})`;
  // Each conversation's one row is chosen before the bound, so records
  // repeating a conversation never crowd another out.
  const query = db.query(
    `WITH k AS (SELECT DISTINCT entity_id,item FROM facts
       WHERE field IN ('conversation','apartment')),
     r AS (SELECT e.id agent,e.ended_at,k.item,c.value conversation,a.value apartment,
         s.value summary,v.value report,${at} at,
         row_number() OVER (PARTITION BY CASE WHEN k.item='' THEN '/'||e.id ELSE k.item END
           ORDER BY a.value IS NOT NULL DESC,${at} DESC,e.id DESC) rank
       FROM k JOIN entities e ON e.id=k.entity_id AND e.kind='agent'
       ${fact("c", "conversation")} ${fact("a", "apartment")}
       ${fact("s", "apartment.summary")} ${fact("v", "apartment.report")}
       WHERE (a.value IS NOT NULL OR c.value IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM facts x WHERE x.field='apartment.evicted'
           AND x.item=k.item AND x.value<>'null' AND (k.item<>'' OR x.entity_id=e.id)))
     SELECT r.agent,r.ended_at,r.item,r.conversation,r.apartment,r.summary,r.report,
       (SELECT json_group_array(json(value)) FROM (SELECT value FROM facts
          WHERE entity_id=r.agent AND field='apartment.links'
            AND (item=r.item OR (substr(item,1,length(r.item)+1)=r.item||'#'))
          ORDER BY length(item),item)) links,
       ${own("harness")} harness,${own("folder")} folder,${own("name")} name,
       (SELECT body FROM world_bindings b WHERE b.record_id=r.agent
          AND json_extract(b.body,'$.policy')='seat'
          AND json_extract(b.body,'$.instance')=json_extract(r.conversation,'$.connection_id')
          ORDER BY length(b.slot) DESC,b.slot DESC LIMIT 1) seat
     FROM r WHERE r.rank=1 ORDER BY r.at DESC,r.agent DESC,r.item DESC
     LIMIT ? OFFSET ?`,
  );
  // Newest first; a row that is no resident leaves room for the next one.
  const listed: ApartmentResident[] = [];
  for (let offset = 0; listed.length < capacity; offset += capacity) {
    const rows = query.all(capacity, offset) as ListedRow[];
    for (const row of rows) {
      const resident = listedResident(row);
      if (resident && listed.length < capacity) listed.push(resident);
    }
    if (rows.length < capacity) break;
  }
  return listed.reverse();
}

type Holder = {
  id: string;
  created_at: number;
  ended_at: number | null;
  apartment: MoveOutRecord | null;
  seated: boolean;
};

/**
 * The agents holding `item`, as a conversation or a move-out; `seat` marks
 * those that sat in that terminal. Newest first.
 */
function holders(
  db: Database,
  item: string,
  seat?: { connection_id: string; terminal_id: string },
): Holder[] {
  return (
    db
      .query(
        `SELECT e.id,e.created_at,e.ended_at,
           (SELECT value FROM facts WHERE entity_id=e.id AND field='apartment' AND item=?1) apartment,
           EXISTS (SELECT 1 FROM world_bindings b WHERE b.record_id=e.id
             AND json_extract(b.body,'$.policy')='seat'
             AND json_extract(b.body,'$.instance')=?2
             AND json_extract(b.body,'$.native_id')=?3) seated
         FROM entities e WHERE e.kind='agent' AND e.id IN
           (SELECT entity_id FROM facts WHERE field IN ('conversation','apartment') AND item=?1)
         ORDER BY e.created_at DESC,e.id DESC`,
      )
      .all(item, seat?.connection_id ?? null, seat?.terminal_id ?? null) as {
      id: string;
      created_at: number;
      ended_at: number | null;
      apartment: string | null;
      seated: number;
    }[]
  ).map((row) => ({
    ...row,
    apartment: parsed<MoveOutRecord>(row.apartment),
    seated: !!row.seated,
  }));
}

/** The agent last seated in the resident's terminal with its harness. */
function seatedAgent(db: Database, resident: ApartmentMoveIn): string | null {
  const row = db
    .query(
      `SELECT e.id FROM entities e JOIN world_bindings b ON b.record_id=e.id
       WHERE e.kind='agent' AND e.created_at<=?
         AND json_extract(b.body,'$.policy')='seat'
         AND json_extract(b.body,'$.instance')=? AND json_extract(b.body,'$.native_id')=?
         AND EXISTS (SELECT 1 FROM facts h WHERE h.entity_id=e.id AND h.field='harness'
           AND h.item='' AND h.value=?)
       ORDER BY e.created_at DESC,e.id DESC LIMIT 1`,
    )
    .get(
      resident.moved_out_at,
      resident.connection_id,
      resident.terminal_id,
      JSON.stringify(resident.harness ?? ""),
    ) as { id: string } | null;
  return row?.id ?? null;
}

/**
 * An ended agent record for a session no World agent holds (the owner's
 * decision on task 7.5): the census's finds, a move-out no agent was seen
 * for and rows from the retired residents table.
 */
function endedAgent(
  db: Database,
  ids: { issue(kind: string): string },
  resident: Pick<
    ApartmentMoveIn,
    "harness" | "cwd" | "connection_id" | "first_seen_at" | "moved_out_at"
  >,
  item: string,
  at: number,
) {
  const id = ids.issue("a");
  const created = Math.min(resident.first_seen_at, resident.moved_out_at);
  db.query(
    "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,?)",
  ).run(id, created, resident.moved_out_at);
  if (resident.harness) putFact(db, id, "harness", "", resident.harness, at);
  putFact(db, id, "folder", "", resident.cwd, at);
  if (item) conversationEntry(db, id, item, resident, at);
  return id;
}

/** A closed conversation entry for `item`, unless the agent holds one. */
function conversationEntry(
  db: Database,
  agent: string,
  item: string,
  resident: Pick<
    ApartmentMoveIn,
    "connection_id" | "first_seen_at" | "moved_out_at"
  >,
  at: number,
) {
  if (factValue(db, agent, "conversation", item) !== undefined) return;
  putFact(
    db,
    agent,
    "conversation",
    item,
    {
      connection_id: resident.connection_id,
      source: null,
      first_seen: Math.min(resident.first_seen_at, resident.moved_out_at),
      last_seen: resident.moved_out_at,
    },
    at,
  );
}

/** Writes a resident's move-out onto `agent` under `item`. */
function recordMoveOut(
  db: Database,
  agent: string,
  item: string,
  resident: ApartmentMoveIn,
  at: number,
) {
  const { summary, last_report, links } = resident;
  // The item holds harness and session; text and links are their own facts.
  const record: MoveOutRecord &
    Partial<
      Pick<
        ApartmentMoveIn,
        "harness" | "session_id" | "summary" | "last_report" | "links"
      >
    > = { ...resident };
  delete record.harness;
  delete record.session_id;
  delete record.summary;
  delete record.last_report;
  delete record.links;
  putFact(db, agent, "apartment", item, fitRecord(record), at);
  putFact(db, agent, "apartment.summary", item, fitText(summary), at);
  putFact(db, agent, "apartment.report", item, fitText(last_report), at);
  const chunks = linkChunks(links);
  for (let index = 0; index < LINK_CHUNKS; index++)
    if (index < chunks.length)
      putFact(
        db,
        agent,
        "apartment.links",
        linkChunkItem(item, index),
        chunks[index],
        at,
      );
    else if (index)
      db.query(
        "DELETE FROM facts WHERE entity_id=? AND field='apartment.links' AND item=?",
      ).run(agent, linkChunkItem(item, index));
}

/** Every holder of `item` lists it again, or never (`at`). */
function setEvicted(
  db: Database,
  item: string,
  agent: string,
  value: number | null,
  at: number,
) {
  const agents = item ? holders(db, item).map((each) => each.id) : [agent];
  for (const each of agents)
    if (value !== null || factValue(db, each, "apartment.evicted", item))
      putFact(db, each, "apartment.evicted", item, value, at);
}
const isEvicted = (db: Database, item: string) =>
  !!db
    .query(
      "SELECT 1 FROM facts WHERE field='apartment.evicted' AND item=? AND value<>'null'",
    )
    .get(item);

/**
 * A seen end: the agent that ran it keeps the move-out. That is the one
 * holding its conversation (the one seated in its terminal first), else the
 * one last seated there with its harness, else a new ended agent. A later
 * end of the same conversation replaces it, keeps the usage counted before
 * and lists an evicted conversation again.
 */
function moveIn(
  db: Database,
  ids: { issue(kind: string): string },
  value: unknown,
  at: number,
  report: string | null = null,
) {
  const resident = parseApartmentMoveIn(value);
  let item = apartmentSessionKey(resident) ?? "";
  const held = item ? holders(db, item, resident) : [];
  let agent =
    (held.find((each) => each.seated) ?? held[0])?.id ??
    seatedAgent(db, resident);
  if (agent && !item) {
    // The agent's record knows the conversation the runtime did not name.
    const current = factValue<string | null>(
      db,
      agent,
      "conversation.current",
      "",
    );
    if (current && !isEvicted(db, current)) item = current;
  }
  agent ??= endedAgent(db, ids, resident, item, at);
  if (item) conversationEntry(db, agent, item, resident, at);
  resident.usage_agent_ids = apartmentUsageAgentIds([
    ...(item ? holders(db, item) : [])
      .flatMap((each) => (each.apartment ? [each.apartment] : []))
      .sort((a, b) => a.moved_out_at - b.moved_out_at)
      .flatMap((each) => each.usage_agent_ids ?? []),
    ...(resident.usage_agent_ids ?? []),
  ]);
  recordMoveOut(db, agent, item, { ...resident, last_report: report }, at);
  setEvicted(db, item, agent, null, at);
  return residentId(agent, item);
}

/**
 * Asleep agents from harness histories (move_out `found`). An evicted
 * conversation stays out; one an agent holds without a move-out gains
 * this one; a found move-out follows its transcript's later writes, keeping
 * its summary and usage; any other is a new ended agent.
 */
function found(
  db: Database,
  ids: { issue(kind: string): string },
  value: unknown,
  at: number,
) {
  const resident = parseApartmentMoveIn(value);
  const item = apartmentSessionKey(resident);
  if (!item || resident.move_out !== "found" || isEvicted(db, item)) return;
  const held = holders(db, item);
  const moved = held
    .filter((each) => each.apartment)
    .sort((a, b) => b.apartment!.moved_out_at - a.apartment!.moved_out_at)[0];
  if (!moved) {
    const agent = held[0]?.id ?? endedAgent(db, ids, resident, item, at);
    recordMoveOut(db, agent, item, resident, at);
    return;
  }
  const before = moved.apartment!;
  if (
    before.move_out !== "found" ||
    resident.moved_out_at <= before.moved_out_at
  )
    return;
  recordMoveOut(
    db,
    moved.id,
    item,
    {
      ...resident,
      summary:
        factValue<string | null>(db, moved.id, "apartment.summary", item) ??
        resident.summary,
      last_report:
        factValue<string | null>(db, moved.id, "apartment.report", item) ??
        null,
      usage_agent_ids: apartmentUsageAgentIds([
        ...(before.usage_agent_ids ?? []),
        ...(resident.usage_agent_ids ?? []),
      ]),
    },
    at,
  );
}

/** Runs inside the sole writer's transaction. */
export function writeApartments(
  db: Database,
  operation: ApartmentOperation,
  at: number,
  bounds: { capacity?: number } = {},
): ApartmentWriteResult {
  const ids = createWorldIds(db);
  let added: string | undefined;
  if (operation.type === "move-in")
    added = moveIn(db, ids, operation.resident, at);
  else if (operation.type === "found") {
    if (
      !Array.isArray(operation.residents) ||
      operation.residents.length > APARTMENT_FOUND_BATCH
    )
      throw new Error("invalid apartment residents");
    for (const value of operation.residents) found(db, ids, value, at);
  } else if (operation.type === "report") {
    const at_ = residentOf(operation.id);
    if (at_ && factValue(db, at_.agent, "apartment", at_.item) !== undefined)
      putFact(
        db,
        at_.agent,
        "apartment.report",
        at_.item,
        fitText(text(operation.last_report, "report", APARTMENT_LIMITS.text)),
        at,
      );
  } else if (operation.type === "evict") {
    if (!Array.isArray(operation.ids) || operation.ids.length > 1000)
      throw new Error("invalid apartment eviction");
    for (const id of operation.ids) {
      const target = residentOf(id);
      if (!target) throw new Error("invalid apartment eviction");
      if (
        db
          .query("SELECT 1 FROM entities WHERE id=? AND kind='agent'")
          .get(target.agent)
      )
        setEvicted(db, target.item, target.agent, at, at);
    }
  } else throw new Error("unknown apartment operation");
  return {
    residents: readApartments(db, bounds),
    ...(added ? { id: added } : {}),
  };
}

/**
 * Retires the residents table (the owner's decision on task 7.5): each row
 * moves onto the agent its `resident` link names, else the agent holding its
 * conversation, else a new ended agent; each remembered eviction onto every
 * agent holding that conversation, else a new ended agent. A row that finds
 * no home fails the upgrade, which keeps its snapshot. Then both tables go.
 */
export function moveResidentsToAgents(db: Database, at: number) {
  const exists = (name: string) =>
    !!db
      .query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
      .get(name);
  if (!exists("apartment_residents")) return;
  const ids = createWorldIds(db);
  const rows = db
    .query("SELECT id,body FROM apartment_residents ORDER BY moved_out_at,id")
    .all() as { id: string; body: string }[];
  let moved = 0;
  for (const row of rows) {
    const resident = parseApartmentMoveIn(JSON.parse(row.body));
    const item = apartmentSessionKey(resident) ?? "";
    const linked = db
      .query(
        "SELECT entity_id FROM facts WHERE field='resident' AND item=? AND value<>'null'",
      )
      .get(row.id) as { entity_id: string } | null;
    const agent =
      linked?.entity_id ??
      (item ? holders(db, item)[0]?.id : undefined) ??
      endedAgent(db, ids, resident, item, at);
    if (item) conversationEntry(db, agent, item, resident, at);
    const before = factValue<MoveOutRecord>(db, agent, "apartment", item);
    recordMoveOut(
      db,
      agent,
      item,
      {
        ...resident,
        usage_agent_ids: apartmentUsageAgentIds([
          ...(before?.usage_agent_ids ?? []),
          ...(resident.usage_agent_ids ?? []),
        ]),
      },
      at,
    );
    moved += 1;
  }
  const evictions = exists("apartment_evictions")
    ? (db.query("SELECT session_key,at FROM apartment_evictions").all() as {
        session_key: string;
        at: number;
      }[])
    : [];
  for (const eviction of evictions) {
    const item = eviction.session_key;
    const slash = item.indexOf("/");
    let agent = holders(db, item)[0]?.id;
    agent ??= endedAgent(
      db,
      ids,
      {
        harness: slash > 0 ? item.slice(0, slash) : null,
        cwd: null,
        connection_id: "",
        first_seen_at: Math.max(0, eviction.at),
        moved_out_at: Math.max(0, eviction.at),
      },
      item,
      at,
    );
    setEvicted(db, item, agent, Math.max(0, eviction.at), at);
  }
  if (moved !== rows.length)
    throw new Error("apartment residents did not all move to agents");
  db.exec("DROP TABLE IF EXISTS apartment_evictions");
  db.exec("DROP TABLE apartment_residents");
}

/** The cached port the service reads; every write returns the whole list. */
export function createApartmentsPort(
  initial: readonly ApartmentResident[],
  request: <T>(operation: StorageRequest) => Promise<T>,
): ApartmentsPort {
  let residents = structuredClone([...initial]);
  const keysOf = (list: readonly ApartmentResident[]) =>
    new Set(
      list.map(apartmentSessionKey).filter((key): key is string => !!key),
    );
  let keys = keysOf(residents);
  let closed = false;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const write = (operation: ApartmentOperation) => {
    const run = async () => {
      if (closed) throw new StorageWriteRejected("World storage is closed");
      const result = await request<ApartmentWriteResult>({
        type: "apartments",
        operation,
      });
      residents = result.residents;
      keys = keysOf(residents);
      return result;
    };
    const task = queue.then(run, run);
    queue = task.catch(() => undefined);
    return task;
  };
  return {
    list: () => structuredClone(residents),
    sessionKeys: () => keys,
    get: (id) => {
      const found = residents.find((resident) => resident.id === id);
      return found && structuredClone(found);
    },
    async moveIn(resident) {
      // The writer names the row it added: a list diff taken before the
      // queued write would also see a concurrent move-in's row.
      const result = await write({ type: "move-in", resident });
      const added = result.id
        ? result.residents.find((item) => item.id === result.id)
        : undefined;
      if (!added) throw new Error("The resident moved out at once");
      return structuredClone(added);
    },
    async found(found) {
      for (let at = 0; at < found.length; at += APARTMENT_FOUND_BATCH)
        await write({
          type: "found",
          residents: found.slice(at, at + APARTMENT_FOUND_BATCH),
        });
    },
    async report(id, lastReport) {
      await write({ type: "report", id, last_report: lastReport });
    },
    async evict(ids) {
      await write({ type: "evict", ids: [...ids] });
    },
    replace(next) {
      if (closed) return;
      if (JSON.stringify(next) === JSON.stringify(residents)) return;
      residents = structuredClone([...next]);
      keys = keysOf(residents);
      for (const listener of [...listeners]) listener();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => {
      closed = true;
      listeners.clear();
    },
  };
}
