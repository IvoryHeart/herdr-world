import { afterEach, expect, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldWriter } from "./world-writer";
import { worldMigrations } from "./world-schema";
import type { AgentStoreOperation, AgentWriteResult } from "./agent-store";
import { agentFields, createAgentsPort, setAgentFact } from "./agent-store";
import * as apartmentsModule from "./apartments";
import {
  type ApartmentMoveIn,
  applyApartmentChanges,
  readApartments,
} from "./apartments";
import { createApartmentsPort } from "./apartments-port";
import {
  AGENT_RESUME_START_MS,
  type AgentObservation,
  type AgentOccupant,
} from "../world/agent-resolver";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function fresh() {
  const root = mkdtempSync(join(tmpdir(), "agent-store-"));
  roots.push(root);
  const database = join(root, "world.sqlite");
  const open = () =>
    openWorldWriter(database, join(root, "ledger.json"), 1000, "synthetic");
  return { database, open };
}
type Writer = ReturnType<ReturnType<typeof fresh>["open"]>;
function write(writer: Writer, operation: AgentStoreOperation, at = 2000) {
  const before = writer.read().apartments ?? [];
  const [result] = writer.batch(
    [{ ticket: 0, request: { type: "agents", operation } }],
    at,
  );
  expect(result!.error).toBeUndefined();
  const written = result!.result as AgentWriteResult;
  // The residents it returned are every change it made to Apartments
  // (#1740: never the whole list).
  expect(
    written.apartments
      ? applyApartmentChanges(before, written.apartments)
      : before,
  ).toEqual(writer.read().apartments ?? []);
  return written.changed;
}
const occupant = (
  terminal_id: string,
  conversation: string | null = null,
): AgentOccupant => ({
  terminal_id,
  harness: "claude",
  folder: "/work/synthetic",
  conversation,
  source: conversation ? "herdr:claude" : null,
});
const observe = (
  writer: Writer,
  terminals: string[],
  occupants: AgentOccupant[],
  at = 2000,
  generation = 1,
) =>
  write(
    writer,
    {
      type: "observe",
      adapter: "herdr",
      observation: {
        connection_id: "studio",
        generation,
        terminals,
        occupants,
      } satisfies AgentObservation,
    },
    at,
  );
const query = <T>(database: string, sql: string) => {
  const db = new Database(database, { readonly: true });
  try {
    return db.query(sql).all() as T[];
  } finally {
    db.close();
  }
};

test("the migration adds only entities and facts, at the next version", () => {
  const { database, open } = fresh();
  open().close();
  const tables = query<{ name: string }>(
    database,
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('entities','facts','agent_conversations')",
  ).map((row) => row.name);
  expect(tables.sort()).toEqual(["entities", "facts"]);
  expect(
    query<{ user_version: number }>(database, "PRAGMA user_version")[0]!
      .user_version,
  ).toBe(worldMigrations.length);
  expect(
    query<{ name: string }>(
      database,
      "SELECT name FROM sqlite_master WHERE type='index' AND name='facts_field_item'",
    ),
  ).toHaveLength(1);
});

test("an observed agent keeps its ID across a writer restart and a new conversation", () => {
  const { database, open } = fresh();
  let writer = open();
  const [created] = observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  expect(created!.id).toMatch(/^a-[0-9a-z]{8}$/);
  expect(created!.seat).toMatchObject({
    connection_id: "studio",
    terminal_id: "t1",
  });
  writer.close();

  writer = open();
  expect(writer.read().agents!.map((agent) => agent.id)).toEqual([created!.id]);
  // Seen again after the restart: nothing to write.
  expect(observe(writer, ["t1"], [occupant("t1", "claude/c1")], 3000)).toEqual(
    [],
  );
  // /clear in place: same agent, the old conversation goes to history.
  const [same] = observe(writer, ["t1"], [occupant("t1", "claude/c2")], 4000);
  expect(same!.id).toBe(created!.id);
  expect(same!.conversation).toBe("claude/c2");
  writer.close();

  const history = query<{ item: string; value: string }>(
    database,
    "SELECT item,value FROM facts WHERE field='conversation' ORDER BY item",
  ).map((row) => ({ item: row.item, ...JSON.parse(row.value) }));
  expect(history).toEqual([
    {
      item: "claude/c1",
      connection_id: "studio",
      source: "herdr:claude",
      first_seen: 2000,
      last_seen: 4000,
    },
    {
      item: "claude/c2",
      connection_id: "studio",
      source: "herdr:claude",
      first_seen: 4000,
      last_seen: null,
    },
  ]);
  const seat = query<{ body: string }>(
    database,
    "SELECT body FROM world_bindings",
  ).map((row) => JSON.parse(row.body));
  expect(seat).toMatchObject([
    { policy: "seat", record_id: created!.id, state: "attached" },
  ]);
});

test("a closed terminal leaves an agent away, or ends it with nothing to resume; rows stay", () => {
  const { database, open } = fresh();
  const writer = open();
  const created = observe(
    writer,
    ["t1", "t2"],
    [occupant("t1", "claude/c1"), occupant("t2")],
  );
  expect(created).toHaveLength(2);
  const changed = observe(writer, [], [], 3000);
  const byTerminal = new Map(
    created.map((agent) => [agent.seat!.terminal_id, agent.id]),
  );
  const away = changed.find((agent) => agent.id === byTerminal.get("t1"))!;
  const ended = changed.find((agent) => agent.id === byTerminal.get("t2"))!;
  expect(away).toMatchObject({ ended_at: null, seat: null });
  // Apartments lists its conversation where it ran, for Resume agents (7.5).
  expect(writer.read().apartments).toMatchObject([
    {
      id: `${away.id}/claude/c1`,
      name: "claude",
      harness: "claude",
      session_id: "c1",
      cwd: "/work/synthetic",
      connection_id: created[0]!.seat!.connection_id,
      runtime: "herdr",
      terminal_id: "t1",
      first_seen_at: 2000,
      moved_out_at: 3000,
      move_out: "found",
    },
  ]);
  expect(ended).toMatchObject({ ended_at: 3000, seat: null });
  expect(writer.read().agents!.map((agent) => agent.id)).toEqual([away.id]);
  // An ended agent never returns: the same terminal gets a new agent.
  const [next] = observe(writer, ["t2"], [occupant("t2")], 4000);
  expect(next!.id).not.toBe(ended.id);
  writer.close();
  expect(
    query<{ n: number }>(database, "SELECT count(*) AS n FROM entities")[0]!.n,
  ).toBe(3);
  expect(
    query<{ state: string }>(
      database,
      "SELECT json_extract(body,'$.state') AS state FROM world_bindings ORDER BY id",
    )
      .map((row) => row.state)
      .sort(),
  ).toEqual(["attached", "ended", "ended"]);
});

test("a duplicate listing binds, moves and ends nothing", () => {
  const { open } = fresh();
  const writer = open();
  observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  expect(observe(writer, ["t1", "t1"], [], 3000)).toEqual([]);
  expect(writer.read().agents![0]!.seat).not.toBeNull();
  writer.close();
});

test("End is final and keeps the record", () => {
  const { database, open } = fresh();
  const writer = open();
  const [created] = observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  const [ended] = write(writer, { type: "end", agent: created!.id }, 3000);
  expect(ended).toMatchObject({ ended_at: 3000, seat: null });
  expect(writer.read().agents).toEqual([]);
  // Still running in its terminal: World admits a new agent, never the ended one.
  const [next] = observe(writer, ["t1"], [occupant("t1", "claude/c1")], 4000);
  expect(next!.id).not.toBe(created!.id);
  writer.close();
  expect(
    query<{ id: string }>(
      database,
      "SELECT id FROM entities ORDER BY created_at",
    ).length,
  ).toBe(2);
});

test("Same agent: the away agent takes the newcomer's seat, the newcomer ends; only while offered", () => {
  const { database, open } = fresh();
  const writer = open();
  const [earlier] = observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  observe(writer, [], [], 3000);
  // Resumed by hand in another terminal: a new agent, never merged.
  const [newcomer] = observe(
    writer,
    ["t2"],
    [occupant("t2", "claude/c1")],
    4000,
  );
  expect(newcomer!.id).not.toBe(earlier!.id);
  const refuse = (operation: AgentStoreOperation) => {
    const [result] = writer.batch(
      [{ ticket: 0, request: { type: "agents", operation } }],
      4500,
    );
    expect(String(result!.error)).toContain("no longer offers");
  };
  // Not offered: the newcomer as its own earlier agent, or an unknown one.
  refuse({ type: "same", agent: newcomer!.id, earlier: newcomer!.id });
  refuse({ type: "same", agent: newcomer!.id, earlier: "a-unknown" });
  const changed = write(
    writer,
    { type: "same", agent: newcomer!.id, earlier: earlier!.id },
    5000,
  );
  expect(changed.find((agent) => agent.id === newcomer!.id)).toMatchObject({
    ended_at: 5000,
    seat: null,
  });
  expect(writer.read().agents).toMatchObject([
    {
      id: earlier!.id,
      conversation: "claude/c1",
      seat: { connection_id: "studio", terminal_id: "t2" },
    },
  ]);
  // The next listing keeps it there; nothing new is created.
  expect(observe(writer, ["t2"], [occupant("t2", "claude/c1")], 6000)).toEqual(
    [],
  );
  // Settled once: a second confirmation is refused.
  refuse({ type: "same", agent: newcomer!.id, earlier: earlier!.id });
  writer.close();
  expect(
    query<{ last_seen: number | null }>(
      database,
      `SELECT json_extract(value,'$.last_seen') AS last_seen FROM facts WHERE entity_id='${earlier!.id}' AND field='conversation'`,
    ),
  ).toEqual([{ last_seen: null }]);
});

/** One listing read from `readAt` (World's clock), committed at `at`. */
const observeRead = (
  writer: Writer,
  terminals: string[],
  occupants: AgentOccupant[],
  at: number,
  readAt: number,
) =>
  write(
    writer,
    {
      type: "observe",
      adapter: "herdr",
      observation: {
        connection_id: "studio",
        generation: 2,
        terminals,
        occupants,
        read_at: readAt,
      } satisfies AgentObservation,
    },
    at,
  );
const resume = (agent: string, terminal_id: string, launched_at: number) =>
  ({
    type: "resume",
    agent,
    adapter: "herdr",
    connection_id: "studio",
    terminal_id,
    launched_at,
  }) satisfies AgentStoreOperation;

test("World's resume: the away agent takes the terminal its launch named and waits for its harness there", () => {
  const { database, open } = fresh();
  const writer = open();
  const [agent] = observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  // The runtime restarts: no terminal runs it now.
  observe(writer, [], [], 3000, 2);
  const [resumed] = write(writer, resume(agent!.id, "t5", 3500), 4000);
  expect(resumed).toMatchObject({
    id: agent!.id,
    conversation: "claude/c1",
    seat: { connection_id: "studio", terminal_id: "t5" },
    resume: { terminal_id: "t5", since: 4000 },
  });
  // A listing read before the result cannot show it: it waits.
  expect(observeRead(writer, [], [], 4100, 3900)).toEqual([]);
  // Listed, its harness not started yet: it waits.
  expect(observeRead(writer, ["t5"], [], 4300, 4200)).toEqual([]);
  // Its harness runs there: witnessed, the same agent, nothing new.
  const [witnessed] = observeRead(
    writer,
    ["t5"],
    [occupant("t5", "claude/c1")],
    4500,
    4400,
  );
  expect(witnessed!.id).toBe(agent!.id);
  expect(witnessed!.resume).toBeUndefined();
  expect(writer.read().agents!.map((each) => each.id)).toEqual([agent!.id]);
  // Its conversation is open again.
  writer.close();
  expect(
    query<{ last_seen: number | null }>(
      database,
      `SELECT json_extract(value,'$.last_seen') AS last_seen FROM facts WHERE entity_id='${agent!.id}' AND field='conversation'`,
    ),
  ).toEqual([{ last_seen: null }]);
});

test("World's resume ends a newcomer its launch made before the result, and refuses anything else", () => {
  const { open } = fresh();
  const writer = open();
  const [agent] = observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  const [other] = observe(
    writer,
    ["t1", "t2"],
    [occupant("t1", "claude/c1"), occupant("t2", "claude/c2")],
  );
  observe(writer, ["t2"], [occupant("t2", "claude/c2")], 3000);
  const refuse = (operation: AgentStoreOperation, reason: string) => {
    const [result] = writer.batch(
      [{ ticket: 0, request: { type: "agents", operation } }],
      3200,
    );
    expect(String(result!.error)).toContain(reason);
  };
  // A seated agent is not away; an agent already in that terminal stays.
  refuse(resume(other!.id, "t9", 3100), "no longer away");
  refuse(resume(agent!.id, "t2", 3100), "Another agent already sits");
  // A listing between the launch (3500) and its result admitted the new
  // terminal's harness as a newcomer: the result names the same process.
  const [newcomer] = observe(
    writer,
    ["t2", "t5"],
    [occupant("t2", "claude/c2"), occupant("t5", "claude/c1")],
    3600,
  );
  const changed = write(writer, resume(agent!.id, "t5", 3500), 4000);
  expect(changed.find((each) => each.id === newcomer!.id)).toMatchObject({
    ended_at: 4000,
    seat: null,
  });
  expect(
    writer.read().agents!.find((each) => each.id === agent!.id),
  ).toMatchObject({ seat: { terminal_id: "t5" } });
  writer.close();
});

test("a resumed seat whose harness never starts leaves the agent away again", () => {
  const { open } = fresh();
  const writer = open();
  const [agent] = observe(writer, ["t1"], [occupant("t1", "claude/c1")]);
  observe(writer, [], [], 3000, 2);
  write(writer, resume(agent!.id, "t5", 3500), 4000);
  expect(observeRead(writer, ["t5"], [], 5000, 4900)).toEqual([]);
  const [away] = observeRead(
    writer,
    ["t5"],
    [],
    4000 + AGENT_RESUME_START_MS + 100,
    4000 + AGENT_RESUME_START_MS,
  );
  expect(away).toMatchObject({ id: agent!.id, ended_at: null, seat: null });
  expect(away!.resume).toBeUndefined();
  writer.close();
});

test("facts refuse undeclared fields and values over the limit", () => {
  const { database, open } = fresh();
  const writer = open();
  const [created] = observe(writer, ["t1"], [occupant("t1")]);
  writer.close();
  const db = new Database(database);
  try {
    expect(() =>
      setAgentFact(db, created!.id, "colour" as never, "", "red", 1),
    ).toThrow("undeclared agent field");
    expect(() =>
      setAgentFact(db, created!.id, "folder", "", "x".repeat(5000), 1),
    ).toThrow("larger than");
  } finally {
    db.close();
  }
  expect(Object.values(agentFields).map((field) => field.owner)).toEqual([
    "observed",
    "observed",
    "observed",
    "observed",
    // The agent's name: World's own, mirrored both ways (world-one-object 5.2).
    "world",
    // World's own resume result, pending until witnessed (task 9.2).
    "world",
    // A herdr-core turn World's own reads saw, kept across a restart (#1756).
    "world",
    // A file the agent shared with the owner (#1837).
    "world",
  ]);
  expect(Object.keys(agentFields).slice(-4)).toEqual([
    "name",
    "resume",
    "turn",
    "share",
  ]);
});

test("Apartments lists every recorded conversation: earlier ones, an away agent's and an ended agent's (7.5)", async () => {
  const { database, open } = fresh();
  const writer = open();
  const [first, second] = observe(
    writer,
    ["t1", "t2"],
    [occupant("t1", "claude/c1"), occupant("t2", "claude/d1")],
  );
  // t1 moves on to a new conversation; c1 stays in its history.
  observe(
    writer,
    ["t1", "t2"],
    [occupant("t1", "claude/c2"), occupant("t2", "claude/d1")],
    3000,
  );
  // The user ends the second agent: its conversation stays recorded.
  write(writer, { type: "end", agent: second!.id }, 4000);
  const listed = writer.read().apartments!;
  // Oldest move-out first; the service hides a running one while it runs.
  expect(
    listed.map((each) => [each.id, each.move_out, each.moved_out_at]),
  ).toEqual([
    [`${first!.id}/claude/c1`, "found", 3000],
    [`${first!.id}/claude/c2`, "found", 3000],
    [`${second!.id}/claude/d1`, "ended", 4000],
  ]);
  // A write's result carries only the residents it changed (#1740), and
  // the port hands them to Apartments' port.
  const [result] = writer.batch(
    [
      {
        ticket: 0,
        request: {
          type: "agents",
          operation: {
            type: "rename",
            agent: first!.id,
            name: { name: "ada", mirror: null },
          },
        },
      },
    ],
    5000,
  );
  const renamed = result!.result as AgentWriteResult;
  expect(renamed.apartments!.slots.sort()).toEqual([
    `/${first!.id}`,
    "claude/c1",
    "claude/c2",
  ]);
  expect(
    renamed.apartments!.residents.map((each) => [each.session_id, each.name]),
  ).toEqual([
    ["c1", "ada"],
    ["c2", "ada"],
  ]);
  const handed: unknown[] = [];
  const port = createAgentsPort(
    [],
    async <T>() => renamed as T,
    (changes) => handed.push(changes),
  );
  await port.rename(first!.id, { name: "ada", mirror: null });
  expect(handed).toEqual([renamed.apartments]);
  // A write that changed no agent hands nothing.
  const quiet = createAgentsPort(
    [],
    async <T>() => ({ changed: [] }) as T,
    (changes) => handed.push(changes),
  );
  await quiet.rename(first!.id, { name: "ada", mirror: null });
  expect(handed).toHaveLength(1);
  writer.close();
  // A fresh read lists every resident: nothing bounds the listing.
  const db = new Database(database, { readonly: true });
  try {
    expect(readApartments(db).map((each) => each.session_id)).toEqual([
      "c1",
      "c2",
      "d1",
    ]);
  } finally {
    db.close();
  }
});

test("with 5,500 residents an agent's end returns only its own resident and never reads the whole list (#1740)", () => {
  const { open } = fresh();
  const writer = open();
  const at = 100 * 24 * 60 * 60 * 1000;
  const past = Array.from(
    { length: 5_500 },
    (_, index): ApartmentMoveIn => ({
      name: "claude",
      harness: "claude",
      cwd: "/srv/example/project-alpha",
      room: null,
      tab: null,
      connection_id: "studio",
      connection_label: "Studio",
      runtime: "herdr",
      terminal_id: `session:past-${index}`,
      first_seen_at: at - index - 60_000,
      moved_out_at: at - index,
      move_out: "found",
      summary: `Synthetic summary ${index}`,
      last_report: null,
      links: [],
      session_id: `past-${index}`,
      appearance: null,
    }),
  );
  for (let from = 0; from < past.length; from += 500)
    writer.batch(
      [
        {
          ticket: 0,
          request: {
            type: "apartments",
            operation: {
              type: "found",
              residents: past.slice(from, from + 500),
            },
          },
        },
      ],
      at,
    );
  const before = writer.read().apartments!;
  expect(before).toHaveLength(5_500);
  const [agent] = observe(
    writer,
    ["t1"],
    [occupant("t1", "claude/c1")],
    at + 1000,
  );
  const reads = spyOn(apartmentsModule, "readApartments");
  try {
    // The agent's terminal closes: it ends with nothing to resume.
    const [result] = writer.batch(
      [
        {
          ticket: 0,
          request: {
            type: "agents",
            operation: { type: "end", agent: agent!.id },
          },
        },
      ],
      at + 2000,
    );
    const written = result!.result as AgentWriteResult;
    expect(reads).not.toHaveBeenCalled();
    // Only the agent's own resident travels, not 5,500.
    expect(
      written.apartments!.residents.map((each) => each.session_id),
    ).toEqual(["c1"]);
    expect(JSON.stringify(written).length).toBeLessThan(4096);
    // Apartments' port takes it slot by slot: every other resident keeps its
    // object, so the service re-reads only what changed.
    const port = createApartmentsPort(before, async <T>() => ({}) as T);
    const listed = port.list();
    port.take(written.apartments!);
    const after = port.list();
    expect(after).toHaveLength(5_501);
    expect(
      after
        .filter((each) => !listed.includes(each))
        .map((each) => each.session_id),
    ).toEqual(["c1"]);
  } finally {
    reads.mockRestore();
    writer.close();
  }
});
