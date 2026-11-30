import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldWriter } from "./world-writer";
import type { AgentStoreOperation, AgentWriteResult } from "./agent-store";
import { copiedAgentFields, type AgentCopy } from "./agent-copy-store";

// Synthetic connections, terminals and agents only.
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function fresh() {
  const root = mkdtempSync(join(tmpdir(), "agent-copy-store-"));
  roots.push(root);
  const database = join(root, "world.sqlite");
  const open = () =>
    openWorldWriter(database, join(root, "ledger.json"), 1000, "synthetic");
  return { database, open };
}
type Writer = ReturnType<ReturnType<typeof fresh>["open"]>;
function write(writer: Writer, operation: AgentStoreOperation, at = 2000) {
  const [result] = writer.batch(
    [{ ticket: 0, request: { type: "agents", operation } }],
    at,
  );
  return result!;
}
/** Seats one agent in each terminal and returns their IDs by terminal. */
function seat(writer: Writer, terminals: string[]) {
  const result = write(writer, {
    type: "observe",
    adapter: "herdr",
    observation: {
      connection_id: "studio",
      generation: 1,
      terminals,
      occupants: terminals.map((terminal_id) => ({
        terminal_id,
        harness: "claude",
        folder: "/work/synthetic",
        conversation: null,
        source: null,
      })),
    },
  });
  expect(result.error).toBeUndefined();
  return new Map(
    (result.result as AgentWriteResult).changed.map((agent) => [
      agent.seat!.terminal_id,
      agent.id,
    ]),
  );
}
const copy = (writer: Writer, copies: AgentCopy[], at = 2000) => {
  const result = write(writer, { type: "agent-copy", copies }, at);
  expect(result.error).toBeUndefined();
};
/** Each copied fact as the store holds it, read between writer sessions. */
const facts = (database: string) => {
  const db = new Database(database, { readonly: true });
  try {
    return db
      .query(
        `SELECT entity_id,field,item,value,revision FROM facts
         WHERE field NOT IN ('name') ORDER BY entity_id,field,item`,
      )
      .all() as {
      entity_id: string;
      field: string;
      item: string;
      value: string;
      revision: number;
    }[];
  } finally {
    db.close();
  }
};
const copied = (database: string, agent: string) =>
  Object.fromEntries(
    facts(database)
      .filter(
        (row) =>
          row.entity_id === agent &&
          (row.field in copiedAgentFields || row.field === "group"),
      )
      .map((row) => [
        row.item ? `${row.field}:${row.item}` : row.field,
        JSON.parse(row.value),
      ]),
  );

test("an agent's values are copied onto it; a cleared value and an ended membership stay as null", () => {
  const { database, open } = fresh();
  let writer = open();
  const agents = seat(writer, ["t1", "t2"]);
  const one = agents.get("t1")!;
  const two = agents.get("t2")!;
  copy(writer, [
    {
      agent: one,
      facts: {
        colour: "red",
        status_text: "Reviewing",
        "town.desk": { rank: 2 },
        "board.card": { pinned: { x: 1, y: 2 }, folded: true },
        interest: "muted",
        profile: { id: "builder", name: "Builder" },
        "town.master": 3,
        look: null,
      },
      groups: { crew: { roles: [] } },
    },
    // Nothing held and nothing new: no row at all.
    { agent: two, facts: { colour: null }, groups: {} },
  ]);
  writer.close();
  expect(copied(database, one)).toEqual({
    colour: "red",
    status_text: "Reviewing",
    "town.desk": { rank: 2 },
    "board.card": { pinned: { x: 1, y: 2 }, folded: true },
    interest: "muted",
    profile: { id: "builder", name: "Builder" },
    "town.master": 3,
    "group:crew": { roles: [] },
  });
  expect(copied(database, two)).toEqual({});

  // The same copy again changes no revision; a cleared colour and a left
  // group keep their rows as null.
  const before = facts(database);
  writer = open();
  copy(writer, [
    {
      agent: one,
      facts: {
        colour: "red",
        status_text: "Reviewing",
        "town.desk": { rank: 2 },
        "board.card": { pinned: { x: 1, y: 2 }, folded: true },
        interest: "muted",
        profile: { id: "builder", name: "Builder" },
        "town.master": 3,
        look: null,
      },
      groups: { crew: { roles: [] } },
    },
  ]);
  writer.close();
  expect(facts(database)).toEqual(before);
  writer = open();
  copy(writer, [{ agent: one, facts: { colour: null }, groups: {} }], 3000);
  writer.close();
  expect(copied(database, one)).toMatchObject({
    colour: null,
    "group:crew": null,
    status_text: "Reviewing",
  });
});

test("an ended agent or one World never held takes no copy", () => {
  const { database, open } = fresh();
  const writer = open();
  const agent = seat(writer, ["t1"]).get("t1")!;
  expect(write(writer, { type: "end", agent }).error).toBeUndefined();
  copy(writer, [
    { agent, facts: { colour: "red" }, groups: {} },
    { agent: "a-zzzzzzzz", facts: { colour: "red" }, groups: {} },
  ]);
  writer.close();
  expect(copied(database, agent)).toEqual({});
  expect(facts(database).some((row) => row.entity_id === "a-zzzzzzzz")).toBe(
    false,
  );
});

test("a copy holds only valid values; one bad value writes nothing", () => {
  const bad: [keyof typeof copiedAgentFields, unknown][] = [
    ["colour", "chartreuse"],
    ["status_text", "x".repeat(161)],
    ["look", ""],
    ["town.desk", { rank: "first" }],
    ["board.card", { anchor: { x: 1 } }],
    ["interest", "loud"],
    ["group", { roles: [7] }],
    ["profile", { id: "builder" }],
    ["town.master", 0],
  ];
  for (const [field, value] of bad)
    expect(() => copiedAgentFields[field].validate(value)).toThrow();
  for (const field of Object.keys(copiedAgentFields))
    expect(
      copiedAgentFields[field as keyof typeof copiedAgentFields].validate(null),
    ).toBeNull();

  const { database, open } = fresh();
  const writer = open();
  const agent = seat(writer, ["t1"]).get("t1")!;
  const result = write(writer, {
    type: "agent-copy",
    copies: [{ agent, facts: { colour: "red", interest: "loud" }, groups: {} }],
  });
  expect(result.error).toBeDefined();
  writer.close();
  expect(copied(database, agent)).toEqual({});
});
