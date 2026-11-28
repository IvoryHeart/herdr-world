import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldWriter } from "./world-writer";
import type { BoardOperation } from "./world-board";
import { appearanceKey } from "../../../shared/appearance";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function fresh() {
  const root = mkdtempSync(join(tmpdir(), "board-closed-"));
  roots.push(root);
  const database = join(root, "world.sqlite");
  const open = () =>
    openWorldWriter(
      database,
      join(root, "ledger.json"),
      1000,
      "synthetic-incarnation",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { path: join(root, "board.json") },
    );
  return { database, open };
}
type Writer = ReturnType<ReturnType<typeof fresh>["open"]>;
function board(writer: Writer, ops: BoardOperation["ops"]) {
  const [result] = writer.batch(
    [{ ticket: 0, request: { type: "board", operation: { ops } } }],
    1000,
  );
  expect(result!.error).toBeUndefined();
}
const rows = (database: string, family: string) => {
  const db = new Database(database, { readonly: true });
  try {
    return db
      .query(`SELECT key,body FROM board_${family} ORDER BY key`)
      .all() as { key: string; body: string }[];
  } finally {
    db.close();
  }
};

type Binding = {
  state: string;
  policy: string;
  native_id: string;
  evidence: { terminals: string[] };
};
/** Closed Board rows joined to the binding each keeps, by family then key. */
const closedBindings = (database: string) => {
  const db = new Database(database, { readonly: true });
  try {
    return (["appearance", "colors", "desk_pins"] as const).flatMap((family) =>
      (
        db
          .query(
            `SELECT r.key,b.body FROM board_${family} r LEFT JOIN world_bindings b ON b.id=r.binding_id WHERE r.key LIKE '["closed",%' ORDER BY r.key`,
          )
          .all() as { key: string; body: string | null }[]
      )
        .filter((row) => row.body)
        .map((row) => ({
          family,
          key: row.key,
          binding: JSON.parse(row.body!) as Binding,
        })),
    );
  } finally {
    db.close();
  }
};
const liveBindingCount = (database: string) => {
  const db = new Database(database, { readonly: true });
  try {
    return (
      db
        .query(
          "SELECT count(*) AS n FROM world_binding_legacy l JOIN world_bindings b ON b.id=l.binding_id WHERE json_extract(b.body,'$.state')<>'ended'",
        )
        .get() as { n: number }
    ).n;
  } finally {
    db.close();
  }
};

/** Run ops in a fresh writer session, then read rows once its lock is gone. */
function session(
  open: () => Writer,
  ops: BoardOperation["ops"],
): import("../world/board-store").BoardDocument {
  const writer = open();
  try {
    board(writer, ops);
    return writer.read().board!;
  } finally {
    writer.close();
  }
}

test("a closed tab's colour and pin stay under a closed key; a reused ID starts fresh", () => {
  const { database, open } = fresh();
  const key = "studio:tab:t1";
  session(open, [
    { op: "card.color", key, color: "red" },
    { op: "desk.pin", key, cell: null },
  ]);
  const closed = session(open, [{ op: "tab.close", keys: [key] }]);
  expect(closed.layout.colors[key]).toBeUndefined();
  expect(closed.layout.desk_pins[key]).toBeUndefined();
  const closedKey = JSON.stringify(["closed", closed.revision, key]);
  expect(rows(database, "colors")).toEqual([{ key: closedKey, body: '"red"' }]);
  expect(rows(database, "desk_pins").map((row) => row.key)).toEqual([
    closedKey,
  ]);
  // The same native ID comes back on a new tab, which the user colours and pins.
  const reused = session(open, [
    { op: "card.color", key, color: "blue" },
    { op: "desk.pin", key, cell: null },
  ]);
  expect(reused.layout.colors).toEqual({ [key]: "blue" });
  expect(Object.keys(reused.layout.desk_pins)).toEqual([key]);
  expect(rows(database, "colors")).toEqual([
    { key: closedKey, body: '"red"' },
    { key, body: '"blue"' },
  ]);
  // A user's own removal is not a close: the live row goes, the closed one stays.
  session(open, [{ op: "card.color", key, color: null }]);
  expect(rows(database, "colors")).toEqual([{ key: closedKey, body: '"red"' }]);
});

test("a pruned appearance and its tab colour are kept closed, hidden from the document", () => {
  const { database, open } = fresh();
  const target = {
    connection_id: "studio",
    kind: "tab" as const,
    native_id: "tab-a",
    witness: ["terminal-a"],
    color_key: "studio:tab:tab-a",
  };
  session(open, [
    {
      op: "appearance.set",
      target,
      fields: { color: "pink", status: "Reviewing" },
    },
  ]);
  const after = session(open, [
    { op: "appearance.prune", keys: [appearanceKey(target)] },
  ]);
  expect(after.appearance ?? {}).toEqual({});
  expect(after.layout.colors).toEqual({});
  const closedKey = (key: string) =>
    JSON.stringify(["closed", after.revision, key]);
  const appearance = rows(database, "appearance");
  expect(appearance.map((row) => row.key)).toEqual([
    closedKey(appearanceKey(target)),
  ]);
  expect(JSON.parse(appearance[0]!.body).status).toBe("Reviewing");
  expect(rows(database, "colors")).toEqual([
    { key: closedKey(target.color_key), body: '"pink"' },
  ]);
  // Both closed rows keep their binding: ended, with its terminal witness.
  const kept = closedBindings(database);
  expect(kept.map((row) => [row.family, row.key])).toEqual([
    ["appearance", closedKey(appearanceKey(target))],
    ["colors", closedKey(target.color_key)],
  ]);
  for (const row of kept) {
    expect(row.binding.state).toBe("ended");
    expect(row.binding.evidence.terminals).toEqual(["terminal-a"]);
    expect(row.binding.native_id).toBe("tab-a");
  }
  expect(kept.map((row) => row.binding.policy).sort()).toEqual([
    "appearance",
    "tab-colour",
  ]);
  // The same tab coming back gets new live bindings; the closed ones stay ended.
  session(open, [{ op: "appearance.set", target, fields: { color: "teal" } }]);
  const again = closedBindings(database);
  expect(again.map((row) => row.binding.state)).toEqual(["ended", "ended"]);
  expect(liveBindingCount(database)).toBe(2);
});

test("closing a coloured tab keeps the colour's binding while its appearance stays live", () => {
  const { database, open } = fresh();
  const target = {
    connection_id: "studio",
    kind: "tab" as const,
    native_id: "tab-b",
    witness: ["terminal-b"],
    color_key: "studio:tab:tab-b",
  };
  session(open, [{ op: "appearance.set", target, fields: { color: "green" } }]);
  const after = session(open, [{ op: "tab.close", keys: [target.color_key] }]);
  expect(after.layout.colors).toEqual({});
  const kept = closedBindings(database);
  expect(
    kept.map((row) => [row.family, row.binding.policy, row.binding.state]),
  ).toEqual([["colors", "tab-colour", "ended"]]);
  expect(kept[0]!.binding.evidence.terminals).toEqual(["terminal-b"]);
  expect(liveBindingCount(database)).toBe(1);
});

test("a witnessed desk pin keeps its ended binding across close, restart and tab ID reuse", () => {
  const { database, open } = fresh();
  const target = {
    connection_id: "studio",
    kind: "tab" as const,
    native_id: "pinned-tab",
    witness: ["pinned-terminal"],
    color_key: "studio:tab:pinned-tab",
  };
  session(open, [
    { op: "desk.pin", key: target.color_key, cell: null },
    { op: "appearance.set", target, fields: {} },
  ]);
  expect(liveBindingCount(database)).toBe(2);
  const after = session(open, [{ op: "tab.close", keys: [target.color_key] }]);
  expect(after.layout.desk_pins).toEqual({});
  const kept = closedBindings(database);
  expect(
    kept.map((row) => [row.family, row.binding.policy, row.binding.state]),
  ).toEqual([["desk_pins", "desk-pin", "ended"]]);
  expect(kept[0]!.binding.evidence.terminals).toEqual(["pinned-terminal"]);
  expect(kept[0]!.binding.native_id).toBe(target.native_id);
  session(open, [
    { op: "appearance.prune", keys: [appearanceKey(target)] },
    { op: "desk.pin", key: target.color_key, cell: null },
    {
      op: "appearance.set",
      target: { ...target, witness: ["new-terminal"] },
      fields: {},
    },
  ]);
  expect(closedBindings(database)).toEqual(kept);
  expect(liveBindingCount(database)).toBe(2);
});

test("pruning appearance leaves a live desk pin's witness available until the tab closes", () => {
  const { database, open } = fresh();
  const target = {
    connection_id: "studio",
    kind: "tab" as const,
    native_id: "empty-tab",
    witness: ["old-terminal"],
    color_key: "studio:tab:empty-tab",
  };
  session(open, [
    { op: "desk.pin", key: target.color_key, cell: null },
    { op: "appearance.set", target, fields: {} },
  ]);
  session(open, [{ op: "appearance.prune", keys: [appearanceKey(target)] }]);
  expect(liveBindingCount(database)).toBe(1);
  // A rank update after the prune still uses that binding.
  session(open, [{ op: "desk.rank", key: target.color_key, rank: 2 }]);
  session(open, [{ op: "tab.close", keys: [target.color_key] }]);
  const pin = closedBindings(database).find(
    (row) => row.family === "desk_pins",
  );
  expect(pin?.binding).toMatchObject({
    policy: "desk-pin",
    state: "ended",
    evidence: { terminals: ["old-terminal"] },
  });
});
