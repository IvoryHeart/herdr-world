import type { Database } from "bun:sqlite";
import {
  BoardStore,
  BoardConflictError,
  emptyBoardDocument,
  type BoardDocument,
  type BoardOp,
  closedBoardKey,
  isClosedBoardKey,
} from "../world/board-store";
import { boardBindingCaptures } from "../world/board-bindings";
import type { createBindingWriter } from "./world-bindings";
import type { SourceBinding } from "../world/binding-types";

const maps = [
  "anchors",
  "offsets",
  "pinned",
  "colors",
  "desk_pins",
  "interest",
  "group_interest",
  "room_pins",
] as const;
/** The families the first Board schema created; later ones add their own. */
const firstBoardTables = [
  "notes",
  "strings",
  "appearance",
  ...maps.filter((family) => family !== "room_pins"),
  "folded",
  "spawns",
  "groups",
  "group_changes",
] as const;
export const boardTables = [
  ...firstBoardTables,
  "room_pins",
  "shapes",
  "elements",
] as const;
type Family = (typeof boardTables)[number];
type Closing = Partial<Record<"colors" | "desk_pins" | "appearance", string[]>>;
/** Rows the operations close, as opposed to a user removing them. */
function closingRows(before: BoardDocument, ops: readonly BoardOp[]): Closing {
  const closing: Required<Closing> = {
    colors: [],
    desk_pins: [],
    appearance: [],
  };
  for (const op of ops) {
    if (op.op === "tab.close")
      for (const key of op.keys) {
        if (before.layout.colors[key]) closing.colors.push(key);
        if (before.layout.desk_pins[key]) closing.desk_pins.push(key);
      }
    if (op.op === "appearance.prune")
      for (const key of op.keys) {
        const record = before.appearance?.[key];
        if (!record) continue;
        closing.appearance.push(key);
        if (record.color_key && before.layout.colors[record.color_key])
          closing.colors.push(record.color_key);
      }
  }
  return closing;
}
/**
 * Move each closed row to its closed key before bindings synchronize. Its
 * binding ends and leaves the legacy capture set, so the synchronization
 * cannot delete it and the closed row keeps its witness and provenance
 * through `binding_id` (world-agent-identity task 7.1). A key the same
 * operations write again stays live.
 */
function closeRows(db: Database, next: BoardDocument, closing: Closing) {
  const live = {
    colors: next.layout.colors,
    desk_pins: next.layout.desk_pins,
    appearance: next.appearance ?? {},
  } as const;
  const ended = new Set<string>();
  for (const family of ["colors", "desk_pins", "appearance"] as const)
    for (const key of new Set(closing[family] ?? [])) {
      if (Object.hasOwn(live[family], key)) continue;
      const row = db
        .query(`SELECT binding_id FROM board_${family} WHERE key=?`)
        .get(key) as { binding_id: string | null } | null;
      if (!row) continue;
      if (row.binding_id) ended.add(row.binding_id);
      db.query(`UPDATE board_${family} SET key=? WHERE key=?`).run(
        closedBoardKey(next.revision, key),
        key,
      );
    }
  for (const id of ended) {
    db.query("DELETE FROM world_binding_legacy WHERE binding_id=?").run(id);
    const saved = db
      .query("SELECT body FROM world_bindings WHERE id=?")
      .get(id) as { body: string } | null;
    if (!saved) continue;
    const binding = JSON.parse(saved.body) as {
      state: string;
      revision: number;
    };
    if (binding.state === "ended") continue;
    db.query("UPDATE world_bindings SET body=? WHERE id=?").run(
      JSON.stringify({
        ...binding,
        state: "ended",
        revision: binding.revision + 1,
      }),
      id,
    );
  }
}
type Row = {
  key: string;
  position: number;
  row_revision: number;
  body: string;
  record_id: string | null;
  binding_id: string | null;
};
const boardTable = (family: Family) => `CREATE TABLE board_${family}(
 key TEXT PRIMARY KEY NOT NULL,position INTEGER NOT NULL CHECK(position>=0),row_revision INTEGER NOT NULL CHECK(row_revision>=0),
 body TEXT NOT NULL CHECK(json_valid(body)),record_id TEXT REFERENCES world_ids(id),binding_id TEXT REFERENCES world_bindings(id) ON DELETE SET NULL
);`;
export const worldBoardMigration = `
CREATE TABLE board_meta(singleton INTEGER PRIMARY KEY CHECK(singleton=1),revision INTEGER NOT NULL CHECK(revision>=0),appearance INTEGER NOT NULL,group_interest INTEGER NOT NULL,group_changes INTEGER NOT NULL);
${firstBoardTables.map(boardTable).join("\n")}
`;
/** Town room spots (board-types.ts `room_pins`), added after the first schema. */
export const worldRoomPinsMigration = boardTable("room_pins");
export const worldBoardElementsMigration = boardTable("elements");
/** Board drawings (shared/boardShapes.ts), added after room spots. */
export const worldBoardShapesMigration = boardTable("shapes");
export function readBoard(db: Database): BoardDocument | null {
  const meta = db.query("SELECT * FROM board_meta WHERE singleton=1").get() as {
    revision: number;
    appearance: number;
    group_interest: number;
    group_changes: number;
  } | null;
  if (!meta) return null;
  const rows = (family: Family) =>
    (
      db
        .query(`SELECT key,body FROM board_${family} ORDER BY position,key`)
        .all() as Pick<Row, "key" | "body">[]
    )
      .filter((row) => !isClosedBoardKey(row.key))
      .map((row) => [row.key, JSON.parse(row.body)] as const);
  const doc = emptyBoardDocument();
  doc.revision = meta.revision;
  const elements = rows("elements").map(([, body]) => body);
  if (elements.length) doc.elements = elements;
  doc.notes = rows("notes").map(([, body]) => body);
  doc.strings = rows("strings").map(([, body]) => body);
  const shapes = rows("shapes").map(([, body]) => body);
  if (shapes.length) doc.shapes = shapes;
  for (const family of maps)
    (doc.layout as any)[family] = Object.fromEntries(rows(family));
  if (!meta.group_interest) delete doc.layout.group_interest;
  doc.layout.folded = rows("folded").map(([key]) => key);
  doc.relations.spawns = rows("spawns").map(([, body]) => body);
  doc.relations.groups = rows("groups").map(([, body]) => body);
  if (meta.group_changes)
    doc.relations.group_changes = rows("group_changes").map(([, body]) => body);
  if (meta.appearance) doc.appearance = Object.fromEntries(rows("appearance"));
  return doc;
}
const signature = (doc: BoardDocument) =>
  JSON.stringify([
    boardBindingCaptures(doc).sort((a, b) => a.key.localeCompare(b.key)),
    Object.keys(doc.layout.desk_pins).sort(),
  ]);
export function writeBoard(
  db: Database,
  next: BoardDocument,
  bindings: ReturnType<typeof createBindingWriter>,
  at: number,
  previous: BoardDocument | null = null,
  closing: Closing = {},
) {
  if (!Number.isSafeInteger(next.revision) || next.revision < 0)
    throw new Error("invalid Board revision");
  const reserve = db.query(
    "INSERT INTO world_ids(id) SELECT ? WHERE NOT EXISTS(SELECT 1 FROM world_ids WHERE id=?)",
  );
  for (const record of [
    ...(next.elements ?? []),
    ...next.notes,
    ...next.strings,
    ...(next.shapes ?? []),
    ...next.relations.groups,
  ])
    reserve.run(record.id, record.id);
  for (const id of Object.keys(next.layout.group_interest ?? {}))
    reserve.run(id, id);
  closeRows(db, next, closing);
  const captures = boardBindingCaptures(next);
  const deskPins = new Map(
    Object.entries(next.appearance ?? {})
      .filter(
        ([, r]) =>
          r.kind === "tab" && r.color_key && next.layout.desk_pins[r.color_key],
      )
      .map(([key, r]) => [r.color_key!, JSON.stringify(["desk-pin", key])]),
  );
  // A tab can outlive all its terminals. Appearance may close first, but
  // the pin keeps its own binding and witness until the tab's confirmed close.
  for (const row of db
    .query(
      "SELECT r.key AS pin_key,l.key,b.body FROM board_desk_pins r JOIN world_bindings b ON b.id=r.binding_id JOIN world_binding_legacy l ON l.binding_id=b.id",
    )
    .all() as { pin_key: string; key: string; body: string }[]) {
    if (!next.layout.desk_pins[row.pin_key] || deskPins.has(row.pin_key))
      continue;
    const {
      record_id,
      slot,
      policy,
      adapter,
      instance,
      kind,
      native_id,
      evidence,
    } = JSON.parse(row.body) as SourceBinding;
    captures.push({
      key: row.key,
      input: {
        record_id,
        slot,
        policy,
        adapter,
        instance,
        kind,
        native_id,
        evidence,
      },
    });
    deskPins.set(row.pin_key, row.key);
  }
  const readBound = () =>
    new Map(
      (
        db
          .query(
            "SELECT l.key,b.id,b.record_id FROM world_binding_legacy l JOIN world_bindings b ON b.id=l.binding_id",
          )
          .all() as { key: string; id: string; record_id: string }[]
      ).map((row) => [row.key, row]),
    );
  let bound = readBound();
  // An existing SQLite Board may predate a capture policy (notably desk-pin).
  // Equal document signatures cannot establish that every binding was saved.
  if (
    !previous ||
    signature(next) !== signature(previous) ||
    captures.some((capture) => !bound.has(capture.key))
  ) {
    bindings.execute({ type: "legacy", operation: { type: "begin" } }, at);
    for (let i = 0; i < captures.length; i += 64)
      bindings.execute(
        {
          type: "legacy",
          operation: { type: "prepare", captures: captures.slice(i, i + 64) },
        },
        at,
      );
    bindings.execute({ type: "legacy", operation: { type: "plan" } }, at);
    for (let i = 0; i < captures.length; i += 64)
      bindings.execute(
        {
          type: "legacy",
          operation: {
            type: "put",
            keys: captures.slice(i, i + 64).map((c) => c.key),
          },
        },
        at,
      );
    bindings.execute({ type: "legacy", operation: { type: "finish" } }, at);
    bound = readBound();
  }
  const captureKeys = new Set(captures.map((c) => c.key));
  const owned = (capture: string | undefined) =>
    capture ? bound.get(capture) : undefined;
  const colours = new Map(
    Object.entries(next.appearance ?? {})
      .filter(([, r]) => r.kind === "tab" && r.color_key)
      .map(([key, r]) => [r.color_key!, JSON.stringify(["tab-colour", key])]),
  );
  function save(
    family: Family,
    entries: readonly (readonly [string, unknown])[],
  ) {
    const keep = new Set(entries.map(([key]) => key));
    for (const row of db.query(`SELECT key FROM board_${family}`).all() as {
      key: string;
    }[])
      if (!keep.has(row.key) && !isClosedBoardKey(row.key))
        db.query(`DELETE FROM board_${family} WHERE key=?`).run(row.key);
    const put =
      db.query(`INSERT INTO board_${family}(key,position,row_revision,body,record_id,binding_id) VALUES(?,?,?,?,?,?)
   ON CONFLICT(key) DO UPDATE SET position=excluded.position,row_revision=excluded.row_revision,body=excluded.body,record_id=excluded.record_id,binding_id=excluded.binding_id
   WHERE board_${family}.position<>excluded.position OR board_${family}.body<>excluded.body OR board_${family}.record_id IS NOT excluded.record_id OR board_${family}.binding_id IS NOT excluded.binding_id`);
    entries.forEach(([key, value], position) => {
      const capture =
        family === "appearance"
          ? JSON.stringify(["appearance", key])
          : family === "interest" &&
              captureKeys.has(JSON.stringify(["interest", key]))
            ? JSON.stringify(["interest", key])
            : family === "colors"
              ? colours.get(key)
              : family === "desk_pins"
                ? deskPins.get(key)
                : undefined;
      const binding = owned(capture);
      if (
        capture &&
        (family !== "colors" || (next.layout.colors as any)[key]) &&
        !binding
      )
        throw new Error("Board binding capture is missing");
      const record = [
        "notes",
        "strings",
        "shapes",
        "groups",
        "group_interest",
        "elements",
      ].includes(family)
        ? key
        : (binding?.record_id ?? null);
      put.run(
        key,
        position,
        next.revision,
        JSON.stringify(value),
        record,
        binding?.id ?? null,
      );
    });
  }
  save(
    "elements",
    (next.elements ?? []).map((element) => [element.id, element]),
  );
  save(
    "notes",
    next.notes.map((note) => [note.id, note]),
  );
  save(
    "strings",
    next.strings.map((string) => [string.id, string]),
  );
  save(
    "shapes",
    (next.shapes ?? []).map((shape) => [shape.id, shape]),
  );
  save("appearance", Object.entries(next.appearance ?? {}));
  for (const family of maps)
    save(family, Object.entries(next.layout[family] ?? {}));
  save(
    "folded",
    next.layout.folded.map((key) => [key, true]),
  );
  save(
    "spawns",
    next.relations.spawns.map((row) => [
      JSON.stringify([row.child.connection_id, row.child.terminal_id]),
      row,
    ]),
  );
  save(
    "groups",
    next.relations.groups.map((row) => [row.id, row]),
  );
  save(
    "group_changes",
    (next.relations.group_changes ?? []).map((row, index) => [
      String(index),
      row,
    ]),
  );
  db.query(
    `INSERT INTO board_meta VALUES(1,?,?,?,?) ON CONFLICT(singleton) DO UPDATE SET revision=excluded.revision,appearance=excluded.appearance,group_interest=excluded.group_interest,group_changes=excluded.group_changes`,
  ).run(
    next.revision,
    Number(next.appearance !== undefined),
    Number(next.layout.group_interest !== undefined),
    Number(next.relations.group_changes !== undefined),
  );
}
export type BoardOperation = { ops: readonly BoardOp[]; revision?: number };
export type BoardCommit = { document: BoardDocument | null; conflict?: string };
export function executeBoardOperation(
  db: Database,
  operation: BoardOperation,
  bindings: ReturnType<typeof createBindingWriter>,
  at: number,
): BoardCommit {
  const before = readBoard(db);
  if (!before) throw new Error("World Board was not initialized");
  if (
    operation.revision !== undefined &&
    operation.revision !== before.revision
  )
    return { document: null };
  const model = new BoardStore(
    {
      read: () => before,
      commit: (next) =>
        writeBoard(
          db,
          next,
          bindings,
          at,
          before,
          closingRows(before, operation.ops),
        ),
    },
    { now: () => at },
  );
  try {
    return { document: model.patch(operation.ops) };
  } catch (error) {
    if (error instanceof BoardConflictError)
      return { document: error.document, conflict: error.message };
    throw error;
  }
}
