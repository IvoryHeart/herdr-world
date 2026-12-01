import type { Database } from "bun:sqlite";
import { STORED_INTERESTS } from "../../../shared/interest";
import { declareData } from "./catalog";
import { validColour } from "./place-store";

/**
 * Agent copies (openspec world-agent-identity task 7.3, design §4): the
 * Board's per-tab and per-terminal values become facts of the one agent whose
 * key they name. A tab's values (colour, status text, Town desk pin and rank,
 * Board card) copy only while the tab seats exactly one agent; a terminal's
 * (look, interest, group membership, profile, Town Master) copy onto the agent
 * seated in it. Any other row stays pending where it is.
 *
 * The copy only mirrors the rows that still own each value; views keep
 * reading those rows until the World-as-one step that moves the fact. Rows are
 * never deleted: a cleared value is `null`.
 *
 * Desk marks, Apartment residents and usage rows gain their agent the same
 * way (task 7.4): a link fact on the agent, keyed by the row's own ID, so the
 * old rows stay unchanged and keep their own lifetimes. A row links once, to
 * the one agent that proves it; a row no agent proves stays pending.
 */
const owned = (name: string, validate: (body: unknown) => unknown) =>
  declareData({
    feature: "agents",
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
const bounded = (body: unknown, limit: number) =>
  typeof body === "string" && body.length > 0 && body.length <= limit;
const record = (body: unknown): body is Record<string, unknown> =>
  !!body && typeof body === "object" && !Array.isArray(body);
const point = (body: unknown) =>
  record(body) && Number.isFinite(body.x) && Number.isFinite(body.y);
const rank = (body: unknown) =>
  body === null || (typeof body === "number" && Number.isFinite(body));

/**
 * Every field an agent copy may hold, each with its one owner.
 * @internal exported for the store test.
 */
export const copiedAgentFields = {
  /** Its tab's colour, from `board_colors`. */
  colour: owned("colour", validColour),
  /** Its tab's status text, from `board_appearance`. */
  status_text: owned(
    "status_text",
    nullable((body) => bounded(body, 160), "a status text"),
  ),
  /** The look chosen for its pane, from `board_appearance`. */
  look: owned(
    "look",
    nullable((body) => bounded(body, 256), "a look"),
  ),
  /** Its Town desk pin and rank, from `board_desk_pins`. */
  "town.desk": owned(
    "town.desk",
    nullable((body) => record(body) && rank(body.rank), "a desk pin"),
  ),
  /** Its Board card's anchor, offset, pin and fold, from the Board rows. */
  "board.card": owned(
    "board.card",
    nullable(
      (body) =>
        record(body) &&
        ["anchor", "offset", "pinned"].every(
          (key) => body[key] === undefined || point(body[key]),
        ) &&
        (body.folded === undefined || body.folded === true),
      "a Board card",
    ),
  ),
  /** The viewer's mute or focus, from the Board's interest rows. */
  interest: owned(
    "interest",
    nullable((body) => STORED_INTERESTS.includes(body as never), "an interest"),
  ),
  /** One item per group it is a member of, keyed by the group's ID. */
  group: owned(
    "group",
    nullable(
      (body) =>
        record(body) &&
        Array.isArray(body.roles) &&
        body.roles.every((role) => bounded(role, 256)),
      "a group membership",
    ),
  ),
  /** Its launcher profile, from its terminal's profile tokens. */
  profile: owned(
    "profile",
    nullable(
      (body) => record(body) && bounded(body.id, 80) && bounded(body.name, 80),
      "a profile",
    ),
  ),
  /** A Desk mark or watchlist entry on its terminal, keyed by the mark's ID. */
  "desk.mark": owned(
    "desk.mark",
    nullable((body) => body === "desk" || body === "watchlist", "a mark kind"),
  ),
  /** An Apartment resident whose session is in its history, by resident ID. */
  resident: owned(
    "resident",
    nullable((body) => bounded(body, 512), "a resident session"),
  ),
  /** Its usage-activity rows' agent key, valued by the terminal it ran in. */
  usage: owned(
    "usage",
    nullable((body) => bounded(body, 256), "a usage terminal"),
  ),
  /** Its Town Master claim's revision, from its terminal's token. */
  "town.master": owned(
    "town.master",
    nullable(
      (body) => Number.isSafeInteger(body) && (body as number) > 0,
      "a Town Master revision",
    ),
  ),
} as const;
type CopiedField = keyof typeof copiedAgentFields;
type LinkField = "desk.mark" | "resident" | "usage";

/** One agent's values as the rows that own them hold them now. */
export type AgentCopy = {
  agent: string;
  /** Each field whose key names only this agent; `null` when it holds none. */
  facts: Partial<Record<Exclude<CopiedField, "group" | LinkField>, unknown>>;
  /** Every group naming its terminal now, by group ID, with its roles. */
  groups: Record<string, { roles: string[] }>;
  /** The terminal it is seated in now. */
  seat?: { connection_id: string; terminal_id: string };
  /** The usage-activity agent key of its seat's current reading. */
  usage?: string | null;
};
export type AgentCopyOperation = { type: "agent-copy"; copies: AgentCopy[] };
/** A colour, look or status command's value for one live agent (8.2). */
export type AgentAppearanceOperation = {
  type: "appearance";
  agent: string;
  field: "colour" | "look" | "status_text";
  value: string | null;
};

function setCopiedFact(
  db: Database,
  agent: string,
  field: CopiedField,
  item: string,
  value: unknown,
  at: number,
) {
  copiedAgentFields[field].validate(value);
  if (value === null)
    db.query(
      `UPDATE facts SET value='null', revision=revision+1, updated_at=?
       WHERE entity_id=? AND field=? AND item=? AND value<>'null'`,
    ).run(at, agent, field, item);
  else
    db.query(
      `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,?)
       ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value,
       revision=facts.revision+1, updated_at=excluded.updated_at
       WHERE facts.value IS NOT excluded.value`,
    ).run(agent, field, item, JSON.stringify(value), at);
}

/** Links a row to one agent, unless an agent already holds it. */
function link(
  db: Database,
  agent: string,
  field: LinkField,
  item: string,
  value: string,
  at: number,
) {
  const held = db
    .query("SELECT entity_id FROM facts WHERE field=? AND item=? LIMIT 1")
    .get(field, item) as { entity_id: string } | null;
  if (!held) setCopiedFact(db, agent, field, item, value, at);
}

/**
 * Links the rows agents prove (task 7.4), run by the single writer after each
 * write to agents, Desk marks or residents: a live Desk mark or watchlist
 * entry links to the one live agent seated in its terminal; a resident links
 * to the one agent, live or ended, whose history holds its session. Only rows
 * no agent holds yet are read, so a settled store reads nothing more.
 */
export function linkAgentRows(db: Database, at: number) {
  const marks = db
    .query(
      `SELECT m.id,m.kind,json_extract(b.body,'$.instance') AS instance,
         json_extract(b.body,'$.evidence.terminals[0]') AS terminal
       FROM terminal_marks m JOIN world_bindings b ON b.id=m.binding_id
       WHERE m.kind IN ('desk','watchlist')
         AND coalesce(json_extract(b.body,'$.state'),'')<>'ended'
         AND NOT EXISTS (SELECT 1 FROM facts f WHERE f.field='desk.mark' AND f.item=m.id)`,
    )
    .all() as {
    id: string;
    kind: string;
    instance: string;
    terminal: string;
  }[];
  if (marks.length) {
    const seated = new Map<string, string[]>();
    for (const row of db
      .query(
        `SELECT b.record_id AS agent,json_extract(b.body,'$.instance') AS instance,
           json_extract(b.body,'$.native_id') AS terminal
         FROM entities e JOIN world_bindings b ON b.record_id=e.id
         WHERE e.kind='agent' AND e.ended_at IS NULL
           AND json_extract(b.body,'$.policy')='seat'
           AND json_extract(b.body,'$.state')<>'ended'`,
      )
      .all() as { agent: string; instance: string; terminal: string }[]) {
      const key = JSON.stringify([row.instance, row.terminal]);
      seated.set(key, [...(seated.get(key) ?? []), row.agent]);
    }
    for (const mark of marks) {
      const agents = seated.get(JSON.stringify([mark.instance, mark.terminal]));
      if (agents?.length === 1)
        link(db, agents[0]!, "desk.mark", mark.id, mark.kind, at);
    }
  }
  // A retired residents table (table-retirement.ts) has nothing pending.
  if (
    !db
      .query(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='apartment_residents'",
      )
      .get()
  )
    return;
  const residents = db
    .query(
      `SELECT r.id,r.session_key,min(c.entity_id) AS agent FROM apartment_residents r
       JOIN facts c ON c.field='conversation' AND c.item=r.session_key
       WHERE NOT EXISTS (SELECT 1 FROM facts f WHERE f.field='resident' AND f.item=r.id)
       GROUP BY r.id HAVING count(DISTINCT c.entity_id)=1`,
    )
    .all() as { id: string; session_key: string; agent: string }[];
  for (const resident of residents)
    link(db, resident.agent, "resident", resident.id, resident.session_key, at);
}

/**
 * A command's colour, look or status for a live agent: the agent owns it
 * from now on, so it stays with the agent across native moves. A cleared
 * value is `null` ("none of its own").
 */
export function writeAgentAppearance(
  db: Database,
  { agent, field, value }: AgentAppearanceOperation,
  at: number,
) {
  if (
    !db
      .query(
        "SELECT 1 FROM entities WHERE id=? AND kind='agent' AND ended_at IS NULL",
      )
      .get(agent)
  )
    throw new Error(`unknown agent: ${agent}`);
  copiedAgentFields[field].validate(value);
  db.query(
    `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,'',?,1,?)
     ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value,
     revision=facts.revision+1, updated_at=excluded.updated_at
     WHERE facts.value IS NOT excluded.value`,
  ).run(agent, field, JSON.stringify(value), at);
}

/**
 * Copies each live agent's values. A value it never held and holds none of
 * now writes nothing; a membership that ended keeps its row as `null`.
 */
export function writeAgentCopies(
  db: Database,
  operation: AgentCopyOperation,
  at: number,
) {
  const live = db.query(
    "SELECT 1 FROM entities WHERE id=? AND kind='agent' AND ended_at IS NULL",
  );
  const memberships = db.query(
    "SELECT item FROM facts WHERE entity_id=? AND field='group'",
  );
  for (const copy of operation.copies) {
    if (!live.get(copy.agent)) continue;
    for (const [field, value] of Object.entries(copy.facts))
      setCopiedFact(
        db,
        copy.agent,
        field as CopiedField,
        "",
        value ?? null,
        at,
      );
    const saved = (memberships.all(copy.agent) as { item: string }[]).map(
      (row) => row.item,
    );
    for (const group of new Set([...saved, ...Object.keys(copy.groups)]))
      setCopiedFact(
        db,
        copy.agent,
        "group",
        group,
        copy.groups[group] ?? null,
        at,
      );
    if (copy.usage && copy.seat)
      link(db, copy.agent, "usage", copy.usage, copy.seat.terminal_id, at);
  }
}
