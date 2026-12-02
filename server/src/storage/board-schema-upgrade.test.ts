import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  apartmentsMigration,
  apartmentSessionsMigration,
  readApartments,
} from "./apartments";
import { readBoard, worldBoardElementsMigration } from "./world-board";
import { migrateWorldDatabase, worldMigrations } from "./world-schema";
import { openWorldWriter } from "./world-writer";
import { createBindingWriter } from "./world-bindings";
import { createWorldIds } from "./world-ids";
import { appearanceKey } from "../../../shared/appearance";
import type { SourceBinding } from "../world/binding-types";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
const previewMigrations = [
  ...worldMigrations.slice(0, 13),
  worldBoardElementsMigration,
];
const note = {
  id: "sticky",
  text: "Keep me",
  color: "yellow",
  x: 1,
  y: 2,
} as const;
const element = {
  id: "draft",
  kind: "document" as const,
  title: "Draft",
  x: 3,
  y: 4,
  rev: 7,
  source: { text: "Keep this draft" },
};
function fixture(migrations = previewMigrations) {
  const root = mkdtempSync(join(tmpdir(), "board-schema-upgrade-"));
  roots.push(root);
  const path = join(root, "world.sqlite");
  const db = new Database(path);
  migrateWorldDatabase(db, path, migrations, 1000);
  db.exec("INSERT INTO board_meta VALUES(1,7,0,0,0)");
  db.query(
    "INSERT INTO board_notes(key,position,row_revision,body) VALUES(?,0,7,?)",
  ).run(note.id, JSON.stringify(note));
  if (migrations.includes(worldBoardElementsMigration))
    db.query(
      "INSERT INTO board_elements(key,position,row_revision,body) VALUES(?,0,7,?)",
    ).run(element.id, JSON.stringify(element));
  return { root, path, db };
}
const tables = (db: Database) =>
  db
    .query(
      "SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name",
    )
    .all();

test("Board migration follows main's immutable Apartments versions", () => {
  expect(worldMigrations[13]).toBe(apartmentsMigration);
  expect(worldMigrations[14]).toBe(apartmentSessionsMigration);
  expect(worldMigrations[15]).toBe(worldBoardElementsMigration);
});

test.each([false, true])(
  "an existing SQLite desk pin gains its missing binding on a note edit (coloured: %s)",
  (coloured) => {
    const { root, path, db } = fixture(worldMigrations.slice(0, 16));
    db.query("UPDATE board_notes SET body=? WHERE key=?").run(
      JSON.stringify({ ...note, rev: 7 }),
      note.id,
    );
    const target = {
      connection_id: "studio",
      kind: "tab" as const,
      native_id: "pinned-tab",
      color_key: "studio:tab:pinned-tab",
      witness: ["terminal-a"],
    };
    const key = appearanceKey(target);
    // Before agent records, SQLite Boards captured appearance/colour but not pins.
    const bindings = createBindingWriter(db, createWorldIds(db));
    const policies = coloured
      ? (["appearance", "tab-colour"] as const)
      : (["appearance"] as const);
    for (const policy of policies) {
      const binding = bindings.execute(
        {
          type: "create",
          input: {
            record_id: `legacy-${policy}`,
            slot: policy,
            policy,
            adapter: "herdr",
            instance: target.connection_id,
            kind: target.kind,
            native_id: target.native_id,
            evidence: { terminals: target.witness },
          },
        },
        1000,
      ) as SourceBinding;
      db.query(
        "INSERT INTO world_binding_legacy(key,binding_id) VALUES(?,?)",
      ).run(JSON.stringify([policy, key]), binding.id);
      const family = policy === "appearance" ? "appearance" : "colors";
      db.query(
        `INSERT INTO board_${family}(key,position,row_revision,body,record_id,binding_id) VALUES(?,0,7,?,?,?)`,
      ).run(
        policy === "appearance" ? key : target.color_key,
        JSON.stringify(policy === "appearance" ? target : "pink"),
        binding.record_id,
        binding.id,
      );
    }
    db.exec("UPDATE board_meta SET appearance=1");
    db.query(
      "INSERT INTO board_desk_pins(key,position,row_revision,body) VALUES(?,0,7,?)",
    ).run(target.color_key, JSON.stringify({ cell: null }));
    const before = readBoard(db)!;
    const previousBindings = db
      .query("SELECT * FROM world_bindings ORDER BY id")
      .all() as { id: string; record_id: string; slot: string; body: string }[];
    db.exec(
      "CREATE TRIGGER refuse_note BEFORE INSERT ON board_notes WHEN json_extract(NEW.body,'$.text')='Refused' BEGIN SELECT RAISE(ABORT,'synthetic note refusal'); END",
    );
    db.close();

    const open = () => openWorldWriter(path, join(root, "ledger.json"), 1001);
    const bindingRows = () => {
      const saved = new Database(path, { readonly: true });
      try {
        const rows = saved
          .query("SELECT * FROM world_bindings ORDER BY id")
          .all() as typeof previousBindings;
        expect(rows.filter((row) => row.slot !== "desk-pin")).toEqual(
          previousBindings,
        );
        expect(
          saved
            .query(
              "SELECT b.body FROM board_desk_pins p JOIN world_bindings b ON b.id=p.binding_id WHERE p.key=? AND p.record_id=b.record_id",
            )
            .get(target.color_key),
        ).toMatchObject({ body: expect.any(String) });
        const pin = rows.find((row) => row.slot === "desk-pin");
        expect(pin).toBeDefined();
        expect(JSON.parse(pin!.body)).toMatchObject({
          policy: "desk-pin",
          state: "unresolved",
          native_id: target.native_id,
          evidence: { terminals: target.witness },
        });
        expect(saved.query("PRAGMA foreign_key_check").all()).toEqual([]);
        return rows;
      } finally {
        saved.close();
      }
    };
    // The document's captures are unchanged: only the persisted set is incomplete.
    const storedBindings: (typeof previousBindings)[] = [];
    for (const text of ["Refused", "Edited", "Edited again"]) {
      const writer = open();
      try {
        const [reply] = writer.batch(
          [
            {
              ticket: 0,
              request: {
                type: "board",
                operation: {
                  ops: [
                    {
                      op: "note.put",
                      note: { ...note, text },
                      rev: writer.read().board!.notes[0]!.rev,
                    },
                  ],
                },
              },
            },
          ],
          1002,
        );
        const after = writer.read().board!;
        if (text === "Refused") {
          expect(reply!.error).toContain("synthetic note refusal");
          expect(after).toEqual(before);
        } else {
          expect(reply!.error).toBeUndefined();
          expect(after.notes).toEqual([
            expect.objectContaining({ ...note, text }),
          ]);
          expect(after.layout).toEqual(before.layout);
          expect(after.appearance).toEqual(before.appearance);
        }
      } finally {
        writer.close();
      }
      if (text === "Refused") {
        const saved = new Database(path, { readonly: true });
        try {
          expect(
            saved.query("SELECT * FROM world_bindings ORDER BY id").all(),
          ).toEqual(previousBindings);
          expect(
            saved.query("SELECT binding_id FROM board_desk_pins").all(),
          ).toEqual([{ binding_id: null }]);
        } finally {
          saved.close();
        }
        continue;
      }
      storedBindings.push(bindingRows());
    }
    expect(storedBindings).toHaveLength(2);
    expect(storedBindings[1]).toEqual(storedBindings[0]);
  },
);

test.each([
  ["release v13", worldMigrations.slice(0, 13)],
  ["main v14", worldMigrations.slice(0, 14)],
  ["main v15", worldMigrations.slice(0, 15)],
  ["Board-only preview v14", previewMigrations],
  ["current", [...worldMigrations]],
] as const)(
  "%s upgrades with records, backup and repeated startup intact",
  (_, migrations) => {
    const { root, path, db } = fixture([...migrations]);
    const hasElements = migrations.includes(worldBoardElementsMigration);
    // The current schema has retired the residents table (task 7.5).
    const hasApartments = !!db
      .query("SELECT 1 FROM sqlite_master WHERE name='apartment_residents'")
      .get();
    const resident = JSON.stringify({
      name: "synthetic",
      harness: "codex",
      cwd: null,
      room: null,
      tab: null,
      connection_id: "local",
      connection_label: "This computer",
      runtime: "herdr",
      terminal_id: "t1",
      first_seen_at: 0,
      moved_out_at: 1,
      move_out: "ended",
      summary: "Kept summary",
      last_report: null,
      links: [],
      session_id: "synthetic-session",
      appearance: null,
    });
    if (hasApartments)
      db.query(
        "INSERT INTO apartment_residents(id,moved_out_at,body) VALUES('resident',1,?)",
      ).run(resident);
    const hasEvictions =
      hasApartments && migrations.includes(apartmentSessionsMigration);
    if (hasEvictions)
      db.exec(
        "INSERT INTO apartment_evictions VALUES('codex/evicted-session',2)",
      );
    const before = tables(db);
    const noteRow = db.query("SELECT * FROM board_notes").all();
    const elementRows = hasElements
      ? db.query("SELECT * FROM board_elements").all()
      : [];
    try {
      const backupPath = migrateWorldDatabase(db, path, worldMigrations, 1001);
      expect(db.query("PRAGMA user_version").get()).toEqual({
        user_version: worldMigrations.length,
      });
      expect(db.query("PRAGMA integrity_check").get()).toEqual({
        integrity_check: "ok",
      });
      expect(db.query("SELECT * FROM board_notes").all()).toEqual(noteRow);
      expect(db.query("SELECT * FROM board_elements").all()).toEqual(
        elementRows,
      );
      expect(readBoard(db)).toMatchObject({ revision: 7, notes: [note] });
      if (hasElements) expect(readBoard(db)!.elements).toEqual([element]);
      // The residents table retired: its row is an ended agent's move-out,
      // its eviction an evicted fact, and both tables are gone.
      expect(
        db
          .query(
            "SELECT name FROM sqlite_master WHERE name IN ('apartment_residents','apartment_evictions')",
          )
          .all(),
      ).toEqual([]);
      expect(readApartments(db)).toEqual(
        hasApartments
          ? [
              expect.objectContaining({
                name: "synthetic",
                harness: "codex",
                session_id: "synthetic-session",
                summary: "Kept summary",
              }),
            ]
          : [],
      );
      expect(
        db
          .query(
            "SELECT item FROM facts WHERE field='apartment.evicted' AND value<>'null'",
          )
          .all(),
      ).toEqual(hasEvictions ? [{ item: "codex/evicted-session" }] : []);
      if (migrations.length < worldMigrations.length) {
        const backup = new Database(backupPath!, { readonly: true });
        try {
          expect(tables(backup)).toEqual(before);
          expect(backup.query("PRAGMA user_version").get()).toEqual({
            user_version: migrations.length,
          });
          expect(backup.query("SELECT * FROM board_notes").all()).toEqual(
            noteRow,
          );
          if (hasElements)
            expect(backup.query("SELECT * FROM board_elements").all()).toEqual(
              elementRows,
            );
        } finally {
          backup.close();
        }
      } else expect(backupPath).toBeUndefined();
      expect(
        migrateWorldDatabase(db, path, worldMigrations, 1002),
      ).toBeUndefined();
    } finally {
      db.close();
    }
    // Exercise the production startup rather than only the migration helper.
    const writer = openWorldWriter(path, join(root, "ledger.json"), 1003);
    writer.close();
  },
);

test("preview recovery rolls back with a later migration and retries without losing rows", () => {
  const { path, db } = fixture();
  const before = tables(db);
  const elementRows = db.query("SELECT * FROM board_elements").all();
  try {
    expect(() =>
      migrateWorldDatabase(
        db,
        path,
        [
          ...worldMigrations,
          () => {
            throw new Error("synthetic later failure");
          },
        ],
        1001,
      ),
    ).toThrow("synthetic later failure");
    expect(db.query("PRAGMA user_version").get()).toEqual({ user_version: 14 });
    expect(tables(db)).toEqual(before);
    expect(db.query("SELECT * FROM board_elements").all()).toEqual(elementRows);
    migrateWorldDatabase(db, path, worldMigrations, 1002);
    expect(
      db
        .query("SELECT 1 FROM sqlite_master WHERE name='apartment_evictions'")
        .all(),
    ).toEqual([]);
    expect(db.query("SELECT * FROM board_elements").all()).toEqual(elementRows);
  } finally {
    db.close();
  }
});

test("an unrecognized v14 missing Apartments still refuses instead of repairing arbitrary damage", () => {
  const { path, db } = fixture(worldMigrations.slice(0, 13));
  try {
    db.exec("PRAGMA user_version=14");
    expect(() => migrateWorldDatabase(db, path)).toThrow(
      "no such table: apartment_residents",
    );
    expect(db.query("PRAGMA user_version").get()).toEqual({ user_version: 14 });
  } finally {
    db.close();
  }
});
