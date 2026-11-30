import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldWriter } from "./world-writer";
import type { AgentStoreOperation, AgentWriteResult } from "./agent-store";
import {
  copiedAgentFields,
  linkAgentRows,
  type AgentCopy,
} from "./agent-copy-store";
import type { ApartmentMoveIn } from "./apartments";
import { terminalMarkInput } from "./testing/terminal-mark-input";
import { migrateWorldDatabase, worldMigrations } from "./world-schema";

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

/** Seats agents on one connection, each with its conversation item. */
function seatOn(
  writer: Writer,
  connection_id: string,
  seats: [terminal: string, conversation: string | null][],
) {
  const result = write(writer, {
    type: "observe",
    adapter: "herdr",
    observation: {
      connection_id,
      generation: 1,
      terminals: seats.map(([terminal]) => terminal),
      occupants: seats.map(([terminal_id, conversation]) => ({
        terminal_id,
        harness: "claude",
        folder: "/work/synthetic",
        conversation,
        source: conversation ? "herdr:claude" : null,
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
const resident = (name: string): ApartmentMoveIn => ({
  name,
  harness: "claude",
  cwd: "/work/synthetic",
  room: "alpha",
  tab: "builder",
  connection_id: "alpha",
  connection_label: "This computer",
  runtime: "herdr",
  terminal_id: `t-${name}`,
  first_seen_at: 1000,
  moved_out_at: 1500,
  move_out: "ended",
  summary: `Synthetic summary for ${name}`,
  last_report: null,
  links: [],
  session_id: `session-${name}`,
  appearance: null,
});
const moveIn = (writer: Writer, name: string) => {
  const [result] = writer.batch(
    [
      {
        ticket: 0,
        request: {
          type: "apartments",
          operation: { type: "move-in", resident: resident(name) },
        },
      },
    ],
    2000,
  );
  expect(result!.error).toBeUndefined();
  return (result!.result as { id: string }).id;
};
const putMark = (
  writer: Writer,
  kind: "desk" | "watchlist",
  terminal: string,
) => {
  const [result] = writer.batch(
    [
      {
        ticket: 0,
        request: {
          type: "terminal-mark",
          operation: { type: "put", input: terminalMarkInput(kind, terminal) },
        },
      },
    ],
    2000,
  );
  expect(result!.error).toBeUndefined();
  return (result!.result as { row: { id: string } }).row.id;
};
/** Every link fact, as `field:item` → [agent, value]. */
const links = (database: string) =>
  Object.fromEntries(
    facts(database)
      .filter((row) => ["desk.mark", "resident", "usage"].includes(row.field))
      .map((row) => [
        `${row.field}:${row.item}`,
        [row.entity_id, JSON.parse(row.value)],
      ]),
  );

test("Desk marks, residents and usage keys gain the one agent that proves them, without changing their rows", () => {
  const { database, open } = fresh();
  const writer = open();
  // Written before any agent: pending until one proves it.
  const desk = putMark(writer, "desk", "terminal-a");
  const watch = putMark(writer, "watchlist", "terminal-a");
  const lonely = putMark(writer, "desk", "terminal-b");
  const ada = moveIn(writer, "ada");
  const bob = moveIn(writer, "bob");
  const marksBefore = writer.read().terminalMarks;
  const residentsBefore = writer.read().apartments;
  const agents = seatOn(writer, "alpha", [
    ["terminal-a", "claude/session-ada"],
  ]);
  const seated = agents.get("terminal-a")!;
  // It moves on to a second conversation and ends; a resident of that
  // conversation moving in later still links to its history.
  seatOn(writer, "alpha", [["terminal-a", "claude/session-cy"]]);
  expect(write(writer, { type: "end", agent: seated }).error).toBeUndefined();
  const later = moveIn(writer, "cy");
  const usage = seatOn(writer, "alpha", [["terminal-c", null]]).get(
    "terminal-c",
  )!;
  copy(writer, [
    {
      agent: usage,
      facts: {},
      groups: {},
      seat: { connection_id: "alpha", terminal_id: "terminal-c" },
      usage: "alpha:1:terminal-c",
    },
  ]);
  expect(writer.read().terminalMarks).toEqual(marksBefore);
  expect(
    writer.read().apartments.filter((row) => row.id === ada || row.id === bob),
  ).toEqual(residentsBefore);
  writer.close();
  expect(links(database)).toEqual({
    [`desk.mark:${desk}`]: [seated, "desk"],
    [`desk.mark:${watch}`]: [seated, "watchlist"],
    [`resident:${ada}`]: [seated, "claude/session-ada"],
    [`resident:${later}`]: [seated, "claude/session-cy"],
    "usage:alpha:1:terminal-c": [usage, "terminal-c"],
  });
  // No agent proves these: they stay pending where they are.
  expect(links(database)[`desk.mark:${lonely}`]).toBeUndefined();
  expect(links(database)[`resident:${bob}`]).toBeUndefined();
});

test("a session two agents claim links to neither, and a held link never moves", () => {
  const root = mkdtempSync(join(tmpdir(), "agent-links-"));
  roots.push(root);
  const path = join(root, "world.sqlite");
  const db = new Database(path);
  try {
    migrateWorldDatabase(db, path, worldMigrations, 0);
    const fact = db.query(
      "INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,1)",
    );
    for (const agent of ["a-one", "a-two", "a-three"])
      db.query(
        "INSERT INTO entities(id,kind,created_at) VALUES(?,'agent',1)",
      ).run(agent);
    fact.run("a-one", "conversation", "claude/shared", "{}");
    fact.run("a-two", "conversation", "claude/shared", "{}");
    fact.run("a-three", "conversation", "claude/own", "{}");
    fact.run("a-one", "resident", "r-held", '"claude/own"');
    const resident = db.query(
      "INSERT INTO apartment_residents(id,body,moved_out_at,session_key) VALUES(?,'{}',1,?)",
    );
    resident.run("r-shared", "claude/shared");
    resident.run("r-held", "claude/own");
    resident.run("r-own", "claude/own");
    linkAgentRows(db, 2);
    expect(
      db
        .query(
          "SELECT entity_id,item FROM facts WHERE field='resident' ORDER BY item",
        )
        .all(),
    ).toEqual([
      { entity_id: "a-one", item: "r-held" },
      { entity_id: "a-three", item: "r-own" },
    ]);
  } finally {
    db.close();
  }
});

test("a folded table retires only with no pending row, keeps every row, and restores", () => {
  const { database, open } = fresh();
  let writer = open();
  const ada = moveIn(writer, "ada");
  const retire = () =>
    write(writer, { type: "retire", table: "apartment_residents" });
  // Any pending row keeps the table and its reader.
  expect(retire().error).toContain("apartment_residents keeps 1 pending rows");
  seatOn(writer, "alpha", [["terminal-a", "claude/session-ada"]]);
  const before = writer.read().apartments;
  const done = retire();
  expect(done.error).toBeUndefined();
  expect((done.result as AgentWriteResult).retirement).toEqual({
    rows: 1,
    pending: 0,
    retired: true,
  });
  const restored = write(writer, {
    type: "restore-retired",
    table: "apartment_residents",
  });
  expect((restored.result as AgentWriteResult).retirement).toEqual({
    rows: 1,
    pending: 0,
    retired: false,
  });
  expect(writer.read().apartments).toEqual(before);
  expect(before.map((row) => row.id)).toEqual([ada]);
  expect(retire().error).toBeUndefined();
  writer.close();
  const db = new Database(database, { readonly: true });
  try {
    expect(
      db.query("SELECT id FROM retired_apartment_residents").all(),
    ).toEqual([{ id: ada }]);
    expect(
      db
        .query("SELECT 1 FROM sqlite_master WHERE name='apartment_residents'")
        .get(),
    ).toBeNull();
  } finally {
    db.close();
  }
  writer = undefined as never;
});

test("a colour, look or status command's value becomes the agent's own and reaches its record", () => {
  const { open } = fresh();
  const writer = open();
  const agent = seat(writer, ["t1"]).get("t1")!;
  const set = (field: "colour" | "look" | "status_text", value: unknown) =>
    write(writer, { type: "appearance", agent, field, value } as never);
  const changed = (result: ReturnType<typeof set>) =>
    (result.result as AgentWriteResult).changed.map(
      (record) => record.appearance,
    );
  expect(changed(set("colour", "pink"))).toEqual([{ colour: "pink" }]);
  expect(changed(set("status_text", "Reviewing"))).toEqual([
    { colour: "pink", status_text: "Reviewing" },
  ]);
  // The same value again changes nothing; a cleared one stays as null.
  expect(changed(set("colour", "pink"))).toEqual([]);
  expect(changed(set("colour", null))).toEqual([
    { colour: null, status_text: "Reviewing" },
  ]);
  expect(set("colour", "chartreuse").error).toBeDefined();
  expect(write(writer, { type: "end", agent }).error).toBeUndefined();
  expect(set("look", "builder").error).toContain("unknown agent");
  writer.close();
});
