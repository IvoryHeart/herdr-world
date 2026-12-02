import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldWriter } from "./world-writer";
import { migrateWorldDatabase, worldMigrations } from "./world-schema";
import { placeFields, readPlaces, type PlaceOperation } from "./place-store";

// Synthetic connections, rooms and tabs only.
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function fresh() {
  const root = mkdtempSync(join(tmpdir(), "place-store-"));
  roots.push(root);
  const database = join(root, "world.sqlite");
  const open = () =>
    openWorldWriter(database, join(root, "ledger.json"), 1000, "synthetic");
  return { database, open };
}
type Writer = ReturnType<ReturnType<typeof fresh>["open"]>;
function write(writer: Writer, operation: PlaceOperation, at = 2000) {
  const [result] = writer.batch(
    [{ ticket: 0, request: { type: "agents", operation } }],
    at,
  );
  expect(result!.error).toBeUndefined();
}
/** World's places as the store holds them, read between writer sessions. */
const places = (database: string) => {
  const db = new Database(database, { readonly: true });
  try {
    return readPlaces(db);
  } finally {
    db.close();
  }
};
const copy = (
  writer: Writer,
  list: Extract<PlaceOperation, { type: "places" }>["places"],
  at = 2000,
) =>
  write(
    writer,
    { type: "places", adapter: "herdr", connection_id: "studio", places: list },
    at,
  );

test("upgrading keeps every agent record and lets entities hold places", () => {
  const { database, open } = fresh();
  const db = new Database(database);
  migrateWorldDatabase(db, database, worldMigrations.slice(0, -1), 1000);
  db.exec(`INSERT INTO world_ids(id) VALUES('a-00000001');
    INSERT INTO entities(id,kind,created_at,ended_at) VALUES('a-00000001','agent',1000,NULL);
    INSERT INTO facts(entity_id,field,item,value,revision,updated_at)
      VALUES('a-00000001','name','','"Scout"',1,1000);`);
  db.close();

  const writer = open();
  writer.close();
  const after = new Database(database, { readonly: true });
  try {
    expect(after.query("SELECT id,kind FROM entities").all()).toEqual([
      { id: "a-00000001", kind: "agent" },
    ]);
    expect(
      after.query("SELECT entity_id,field,value FROM facts").all(),
    ).toEqual([{ entity_id: "a-00000001", field: "name", value: '"Scout"' }]);
    expect(
      after
        .query(
          "SELECT name FROM sqlite_master WHERE type='index' AND name='facts_field_item'",
        )
        .all(),
    ).toHaveLength(1);
    expect(after.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    after.close();
  }
});

test("a host, room and tab that carry a value become places; the rest wait", () => {
  const { database, open } = fresh();
  let writer = open();
  copy(writer, [
    {
      kind: "host",
      native_id: "studio",
      terminals: [],
      facts: { colour: "teal" },
    },
    {
      kind: "room",
      native_id: "w1",
      terminals: ["t1", "t2"],
      facts: { colour: null, "town.spot": { x: 2, y: 3 } },
    },
    {
      kind: "room",
      native_id: "w2",
      terminals: ["t3"],
      facts: { colour: null },
    },
    {
      kind: "tab",
      native_id: "tab-1",
      terminals: ["t1"],
      facts: { colour: "red" },
    },
  ]);
  writer.close();
  const saved = places(database);
  expect(
    saved.map(({ kind, connection_id, native_id, ended_at, facts }) => ({
      kind,
      connection_id,
      native_id,
      ended_at,
      facts,
    })),
  ).toEqual([
    {
      kind: "host",
      connection_id: "studio",
      native_id: "studio",
      ended_at: null,
      facts: { colour: "teal" },
    },
    {
      kind: "room",
      connection_id: "studio",
      native_id: "w1",
      ended_at: null,
      facts: { colour: null, "town.spot": { x: 2, y: 3 } },
    },
    {
      kind: "tab",
      connection_id: "studio",
      native_id: "tab-1",
      ended_at: null,
      facts: { colour: "red" },
    },
  ]);
  for (const place of saved) expect(place.id).toMatch(/^p-[0-9a-z]{8}$/);

  // The same copy again changes nothing; a cleared colour stays as null.
  writer = open();
  copy(writer, [
    {
      kind: "host",
      native_id: "studio",
      terminals: [],
      facts: { colour: null },
    },
    {
      kind: "tab",
      native_id: "tab-1",
      terminals: ["t1"],
      facts: { colour: "red" },
    },
  ]);
  writer.close();
  const again = places(database);
  expect(again.map((place) => place.id)).toEqual(
    saved.map((place) => place.id),
  );
  expect(again[0]!.facts).toEqual({ colour: null });
});

test("a closed tab's place ends and keeps its record; a host never ends", () => {
  const { database, open } = fresh();
  let writer = open();
  copy(writer, [
    {
      kind: "tab",
      native_id: "tab-1",
      terminals: ["t1"],
      facts: { colour: "red" },
    },
  ]);
  write(
    writer,
    {
      type: "place-closed",
      connection_id: "studio",
      kind: "tab",
      native_id: "tab-1",
    },
    3000,
  );
  // Closing a place World never held is nothing to do.
  write(
    writer,
    {
      type: "place-closed",
      connection_id: "studio",
      kind: "room",
      native_id: "w9",
    },
    3000,
  );
  writer.close();
  const [closed] = places(database);
  expect(closed).toMatchObject({ ended_at: 3000, facts: { colour: "red" } });

  // A new tab under the same ID later is a new place.
  writer = open();
  copy(
    writer,
    [
      {
        kind: "tab",
        native_id: "tab-1",
        terminals: ["t4"],
        facts: { colour: "blue" },
      },
    ],
    4000,
  );
  writer.close();
  const both = places(database);
  expect(both).toHaveLength(2);
  expect(both[1]!.id).not.toBe(closed!.id);
  expect(both[1]).toMatchObject({ ended_at: null, facts: { colour: "blue" } });
});

test("a place holds only a card colour and a finite Town spot", () => {
  expect(() => placeFields.colour.validate("chartreuse")).toThrow();
  expect(() => placeFields["town.spot"].validate({ x: 1 })).toThrow();
  expect(placeFields["town.spot"].validate(null)).toBeNull();
});
