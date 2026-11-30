import type { Database } from "bun:sqlite";
import { declareData } from "./catalog";
import type { createBindingWriter } from "./world-bindings";
import type { createWorldIds } from "./world-ids";
import type { BindingKind, SourceBinding } from "../world/binding-types";

/**
 * Place records (openspec world-agent-identity task 7.2, design §4): a host,
 * room or tab that carries its own colour or Town spot becomes a `place`
 * entity in `entities` and `facts`, bound by a `place` binding in
 * `world_bindings`. A host binds to its connection ID and never ends; a room
 * to its workspace ID (a core room's is its `herdr-app` space ID on that
 * core's connection); a tab to its tab ID, ending when the tab closes.
 *
 * The copy only mirrors the Board rows (`board_colors`, `board_room_pins`)
 * that still own the value; views keep reading those rows until World-as-one
 * step 3 moves colour. Rows are never deleted: a cleared colour is `null`.
 */
export const placeEntitiesMigration = `CREATE TABLE entities_next (
 id TEXT PRIMARY KEY NOT NULL REFERENCES world_ids(id),
 kind TEXT NOT NULL CHECK(kind IN ('agent','place')),
 created_at INTEGER NOT NULL CHECK(created_at>=0),
 ended_at INTEGER CHECK(ended_at IS NULL OR ended_at>=created_at)
);
INSERT INTO entities_next SELECT id,kind,created_at,ended_at FROM entities;
CREATE TABLE facts_next (
 entity_id TEXT NOT NULL REFERENCES entities_next(id),
 field TEXT NOT NULL CHECK(length(field)>0),
 item TEXT NOT NULL DEFAULT '',
 value TEXT NOT NULL CHECK(json_valid(value) AND length(value)<=4096),
 revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(entity_id,field,item)
) WITHOUT ROWID;
INSERT INTO facts_next SELECT entity_id,field,item,value,revision,updated_at FROM facts;
DROP TABLE facts;
DROP TABLE entities;
ALTER TABLE entities_next RENAME TO entities;
ALTER TABLE facts_next RENAME TO facts;
CREATE INDEX facts_field_item ON facts(field,item);`;

type PlaceKind = "host" | "room" | "tab";
const BINDING_KIND: Record<PlaceKind, BindingKind> = {
  host: "host",
  room: "workspace",
  tab: "tab",
};
const CARD_COLOURS = new Set([
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
]);

/** A card colour the user chose, or `null` once cleared. */
export function validColour(body: unknown) {
  if (body !== null && !CARD_COLOURS.has(String(body)))
    throw new Error("expected a card colour");
  return body;
}

const owned = (name: string, validate: (body: unknown) => unknown) =>
  declareData({
    feature: "places",
    name,
    kind: "fact",
    owner: "world",
    validate,
    limit: null,
    lifetime: "native",
    syncScope: ["world"],
  });

/**
 * Every field a place fact may hold, each with its one owner.
 * @internal exported for the store test.
 */
export const placeFields = {
  /** The colour the user chose for it, copied from `board_colors`. */
  colour: owned("colour", validColour),
  /** A room's spot in its Town building, copied from `board_room_pins`. */
  "town.spot": owned("town.spot", (body) => {
    const spot = body as { x?: unknown; y?: unknown } | null;
    if (
      spot !== null &&
      (!spot ||
        typeof spot !== "object" ||
        !Number.isFinite(spot.x) ||
        !Number.isFinite(spot.y))
    )
      throw new Error("expected a Town spot");
    return body;
  }),
} as const;
type PlaceField = keyof typeof placeFields;

/** One place as a complete, current listing showed it, with its Board values. */
export type PlaceCopy = {
  kind: PlaceKind;
  native_id: string;
  /** The terminals it holds now: the witness its binding keeps. */
  terminals: string[];
  /** Each value the Board holds for it now; `null` when it holds none. */
  facts: Partial<Record<PlaceField, unknown>>;
};

export type PlaceOperation =
  /** Copies one connection's places, read by `adapter`. */
  | {
      type: "places";
      adapter: string;
      connection_id: string;
      places: PlaceCopy[];
    }
  /** The runtime closed a room or tab: its place ends, its record stays. */
  | {
      type: "place-closed";
      connection_id: string;
      kind: Exclude<PlaceKind, "host">;
      native_id: string;
    };

type PlaceRecord = {
  id: string;
  kind: PlaceKind;
  connection_id: string;
  native_id: string;
  ended_at: number | null;
  facts: Partial<Record<PlaceField, unknown>>;
};

type Stores = {
  ids: ReturnType<typeof createWorldIds>;
  bindings: ReturnType<typeof createBindingWriter>;
};

const KIND_OF = Object.fromEntries(
  Object.entries(BINDING_KIND).map(([place, kind]) => [kind, place]),
) as Record<string, PlaceKind>;

function bindingOf(
  db: Database,
  connectionId: string,
  kind: PlaceKind,
  nativeId: string,
): SourceBinding | null {
  const row = db
    .query(
      `SELECT body FROM world_bindings WHERE json_extract(body,'$.policy')='place'
       AND json_extract(body,'$.instance')=? AND json_extract(body,'$.kind')=?
       AND json_extract(body,'$.native_id')=? AND json_extract(body,'$.state')<>'ended'
       ORDER BY id LIMIT 1`,
    )
    .get(connectionId, BINDING_KIND[kind], nativeId) as { body: string } | null;
  return row ? (JSON.parse(row.body) as SourceBinding) : null;
}

function setPlaceFact(
  db: Database,
  place: string,
  field: PlaceField,
  value: unknown,
  at: number,
) {
  placeFields[field].validate(value);
  db.query(
    `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,'',?,1,?)
     ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value,
     revision=facts.revision+1, updated_at=excluded.updated_at
     WHERE facts.value IS NOT excluded.value`,
  ).run(place, field, JSON.stringify(value), at);
}

/**
 * Copies each place that carries a value. A place World already holds takes
 * the Board's current value; a new one is made only when it carries one.
 */
function copyPlaces(
  db: Database,
  stores: Stores,
  operation: Extract<PlaceOperation, { type: "places" }>,
  at: number,
) {
  for (const place of operation.places) {
    const saved = bindingOf(
      db,
      operation.connection_id,
      place.kind,
      place.native_id,
    );
    const carries = Object.values(place.facts).some((value) => value != null);
    if (!saved && !carries) continue;
    let id = saved?.record_id;
    if (!id) {
      id = stores.ids.issue("p");
      db.query(
        "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'place',?,NULL)",
      ).run(id, at);
      stores.bindings.execute(
        {
          type: "create",
          input: {
            record_id: id,
            slot: "place/1",
            policy: "place",
            adapter: operation.adapter,
            instance: operation.connection_id,
            kind: BINDING_KIND[place.kind],
            native_id: place.native_id,
            evidence: { terminals: [...new Set(place.terminals)].slice(0, 64) },
          },
        },
        at,
      );
    }
    for (const [field, value] of Object.entries(place.facts))
      setPlaceFact(db, id, field as PlaceField, value ?? null, at);
  }
}

/** A closed room or tab: its binding and record end; nothing is deleted. */
function closePlace(
  db: Database,
  stores: Stores,
  operation: Extract<PlaceOperation, { type: "place-closed" }>,
  at: number,
) {
  const saved = bindingOf(
    db,
    operation.connection_id,
    operation.kind,
    operation.native_id,
  );
  if (!saved) return;
  stores.bindings.execute(
    {
      type: "resolve",
      id: saved.id,
      event: { type: "user-detach" },
      current: null,
      expectedRevision: saved.revision,
    },
    at,
  );
  db.query(
    "UPDATE entities SET ended_at=? WHERE id=? AND ended_at IS NULL",
  ).run(at, saved.record_id);
}

export function writePlaces(
  db: Database,
  stores: Stores,
  operation: PlaceOperation,
  at: number,
) {
  if (operation.type === "places") copyPlaces(db, stores, operation, at);
  else closePlace(db, stores, operation, at);
}

/**
 * Every place World holds, ended ones included, in the order World made them.
 * @internal read by the store test until World-as-one step 3 moves colour.
 */
export function readPlaces(db: Database): PlaceRecord[] {
  const rows = db
    .query(
      `SELECT e.id,e.ended_at,b.body FROM entities e JOIN world_bindings b
       ON b.record_id=e.id AND b.slot='place/1'
       WHERE e.kind='place' ORDER BY e.created_at,e.rowid`,
    )
    .all() as { id: string; ended_at: number | null; body: string }[];
  return rows.map((row) => {
    const binding = JSON.parse(row.body) as SourceBinding;
    const facts = db
      .query("SELECT field,value FROM facts WHERE entity_id=? AND item=''")
      .all(row.id) as { field: string; value: string }[];
    return {
      id: row.id,
      kind: KIND_OF[binding.kind]!,
      connection_id: binding.instance,
      native_id: binding.native_id,
      ended_at: row.ended_at,
      facts: Object.fromEntries(
        facts.map((fact) => [fact.field, JSON.parse(fact.value) as unknown]),
      ),
    };
  });
}
