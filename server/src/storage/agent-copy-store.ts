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

/** One agent's values as the rows that own them hold them now. */
export type AgentCopy = {
  agent: string;
  /** Each field whose key names only this agent; `null` when it holds none. */
  facts: Partial<Record<Exclude<CopiedField, "group">, unknown>>;
  /** Every group naming its terminal now, by group ID, with its roles. */
  groups: Record<string, { roles: string[] }>;
};
export type AgentCopyOperation = { type: "agent-copy"; copies: AgentCopy[] };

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
  }
}
