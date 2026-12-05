import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveDataPaths } from "../config/data-paths";
import { openStorage, type WorldStorage } from "../service/storage";
import { systemClock, systemScheduler } from "../service/ports";
import {
  apartmentFields,
  applyApartmentChanges,
  parseApartmentMoveIn,
  readApartments,
  writeApartments as storeWrite,
  type ApartmentMoveIn,
} from "./apartments";
import { createApartmentsPort } from "./apartments-port";
import { createWorldIds } from "./world-ids";
import { migrateWorldDatabase, worldMigrations } from "./world-schema";
import type { StorageRequest } from "./world-protocol";
import { memoryApartmentsPort } from "./testing/apartments";

const roots: string[] = [];
const stores: WorldStorage[] = [];
afterEach(async () => {
  for (const store of stores.splice(0)) await store.close();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function folder() {
  const root = mkdtempSync(join(tmpdir(), "hcw-apartments-"));
  roots.push(root);
  return root;
}
/**
 * A write and the whole list after it, checked against the residents the
 * write returned: applied to the list before, they make the list after
 * (#1740: a write returns only what it changed).
 */
function writeApartments(
  db: Database,
  operation: Parameters<typeof storeWrite>[1],
  at: number,
) {
  const before = readApartments(db);
  const result = storeWrite(db, operation, at);
  const residents = readApartments(db);
  expect(applyApartmentChanges(before, result.changes)).toEqual(residents);
  return { ...result, residents };
}
function database() {
  const path = join(folder(), "world.sqlite");
  const db = new Database(path);
  migrateWorldDatabase(db, path, worldMigrations, 0);
  return db;
}

const DAY = 24 * 60 * 60 * 1000;
const resident = (
  name: string,
  movedOut: number,
  extra: Partial<ApartmentMoveIn> = {},
): ApartmentMoveIn => ({
  name,
  harness: "claude",
  cwd: "/srv/example/project-alpha",
  room: "alpha",
  tab: "builder",
  connection_id: "local",
  connection_label: "This computer",
  runtime: "herdr",
  terminal_id: `t-${name}`,
  first_seen_at: movedOut - 60_000,
  moved_out_at: movedOut,
  move_out: "ended",
  summary: `Synthetic summary for ${name}`,
  last_report: null,
  links: [{ kind: "pr", number: 42, repo: "example/repo" }],
  session_id: `session-${name}`,
  appearance: null,
  ...extra,
});
const found = (
  name: string,
  movedOut: number,
  extra: Partial<ApartmentMoveIn> = {},
) =>
  resident(name, movedOut, {
    move_out: "found",
    room: null,
    tab: null,
    links: [],
    terminal_id: `session:session-${name}`,
    ...extra,
  });

describe("apartment residents live on World's agent records", () => {
  test("a resident survives a round trip with its links bounded and deduplicated", () => {
    const db = database();
    try {
      const links = [
        { kind: "pr", number: 7 },
        { kind: "pr", number: 7 },
        ...Array.from({ length: 30 }, (_, index) => ({
          kind: "issue",
          number: index + 1,
        })),
      ] as ApartmentMoveIn["links"];
      const { residents } = writeApartments(
        db,
        { type: "move-in", resident: resident("ada", 10 * DAY, { links }) },
        10 * DAY,
      );
      expect(residents).toHaveLength(1);
      // No agent ran it: it is a new ended agent holding its conversation.
      const [agent] = db
        .query("SELECT id,created_at,ended_at FROM entities WHERE kind='agent'")
        .all() as { id: string; created_at: number; ended_at: number }[];
      expect(agent).toMatchObject({
        created_at: 10 * DAY - 60_000,
        ended_at: 10 * DAY,
      });
      expect(residents[0]!.id).toBe(`${agent!.id}/claude/session-ada`);
      expect(
        db
          .query(
            "SELECT field,item FROM facts WHERE entity_id=? ORDER BY field,item",
          )
          .all(agent!.id),
      ).toEqual([
        { field: "apartment", item: "claude/session-ada" },
        { field: "apartment.links", item: "claude/session-ada" },
        { field: "apartment.report", item: "claude/session-ada" },
        { field: "apartment.summary", item: "claude/session-ada" },
        { field: "conversation", item: "claude/session-ada" },
        { field: "folder", item: "" },
        { field: "harness", item: "" },
      ]);
      expect(residents[0]!.links).toHaveLength(20);
      expect(residents[0]!.links[0]).toEqual({ kind: "pr", number: 7 });
      expect(readApartments(db)).toEqual(residents);
    } finally {
      db.close();
    }
  });

  test("every resident is listed, however old; evict removes by ID", () => {
    const db = database();
    try {
      const at = 4000 * DAY;
      for (const [name, day] of [
        ["ancient", -3000],
        ["a", 1],
        ["b", 2],
      ] as const)
        writeApartments(
          db,
          { type: "move-in", resident: resident(name, at + day * DAY) },
          at,
        );
      const listed = writeApartments(
        db,
        { type: "move-in", resident: resident("c", at + 3 * DAY) },
        at,
      ).residents;
      expect(listed.map((row) => row.name)).toEqual(["ancient", "a", "b", "c"]);
      expect(readApartments(db)).toEqual(listed);
      const b = listed[2]!.id;
      const { residents } = writeApartments(
        db,
        { type: "evict", ids: [b, "r-unknown"] },
        at,
      );
      expect(residents.map((row) => row.name)).toEqual(["ancient", "a", "c"]);
    } finally {
      db.close();
    }
  });

  test("more than 5,000 found residents survive the real store oldest-first", async () => {
    const at = 100 * DAY;
    const port = memoryApartmentsPort([], () => at);
    try {
      const past = 5_001;
      const residents = Array.from({ length: past }, (_, index) =>
        found(`past-${index}`, at - index),
      );
      // The real port writes APARTMENT_FOUND_BATCH residents at a time, keeping
      // the full-store boundary without the census's many smaller writes.
      await port.found(residents);
      const listed = port.list();
      expect(listed).toHaveLength(past);
      expect(listed.map((row) => row.session_id)).toEqual(
        residents.map((row) => row.session_id).reverse(),
      );
      expect(listed[0]).toMatchObject({
        session_id: `session-past-${past - 1}`,
        moved_out_at: at - past + 1,
      });
      expect(readApartments(port.db)).toEqual([...listed]);
    } finally {
      await port.close();
      port.db.close();
    }
  });

  test("one session is one resident: found, ended again, evicted for good", () => {
    const db = database();
    try {
      const at = 100 * DAY;
      const write = (operation: Parameters<typeof writeApartments>[1]) =>
        writeApartments(db, operation, at).residents;
      // Found in a history: asleep, once, however often it is found.
      write({ type: "found", residents: [found("ada", at - 5 * DAY)] });
      write({ type: "found", residents: [found("ada", at - 5 * DAY)] });
      expect(readApartments(db).map((row) => row.move_out)).toEqual(["found"]);
      // Its transcript was written since: the record follows, summary kept.
      write({
        type: "found",
        residents: [found("ada", at - DAY, { summary: "Another summary" })],
      });
      expect(readApartments(db)).toMatchObject([
        { moved_out_at: at - DAY, summary: "Synthetic summary for ada" },
      ]);
      // Resumed at a desk and ended there: the seen end replaces it.
      write({ type: "move-in", resident: resident("ada", at) });
      expect(readApartments(db)).toMatchObject([
        { move_out: "ended", moved_out_at: at },
      ]);
      // A history never overwrites a seen end.
      write({ type: "found", residents: [found("ada", at + DAY)] });
      expect(readApartments(db)).toMatchObject([{ move_out: "ended" }]);
      // Evicted: the next census does not bring it back.
      const id = readApartments(db)[0]!.id;
      write({ type: "evict", ids: [id] });
      write({ type: "found", residents: [found("ada", at + 2 * DAY)] });
      expect(readApartments(db)).toEqual([]);
      // Unless it runs again and its end is seen.
      write({ type: "move-in", resident: resident("ada", at + 3 * DAY) });
      write({ type: "evict", ids: [] });
      expect(readApartments(db)).toHaveLength(1);
      // Found records without a session, or not marked found, are refused.
      write({
        type: "found",
        residents: [
          found("nobody", at, { session_id: null }),
          found("seen", at, { move_out: "ended" }),
        ],
      });
      expect(readApartments(db).map((row) => row.name)).toEqual(["ada"]);
    } finally {
      db.close();
    }
  });

  test("a resident keeps its usage agent IDs, bounded, across a resumed run", async () => {
    const at = 100 * DAY;
    const a = (n: number) => `agent_${String(n).padStart(64, "0")}`;
    // Old records have none; bad entries are dropped; the newest 8 are kept.
    expect(parseApartmentMoveIn(resident("old", at)).usage_agent_ids).toEqual(
      [],
    );
    expect(
      parseApartmentMoveIn(
        resident("bad", at, {
          usage_agent_ids: [a(1), 7, "", "x".repeat(101), a(1), a(2)] as never,
        }),
      ).usage_agent_ids,
    ).toEqual([a(1), a(2)]);
    expect(
      parseApartmentMoveIn(
        resident("many", at, {
          usage_agent_ids: Array.from({ length: 12 }, (_, i) => a(i)),
        }),
      ).usage_agent_ids,
    ).toEqual(Array.from({ length: 8 }, (_, i) => a(i + 4)));
    // Resumed and ended again: one resident, counted under both runs.
    const db = database();
    try {
      const write = (operation: Parameters<typeof writeApartments>[1]) =>
        writeApartments(db, operation, at);
      write({
        type: "move-in",
        resident: resident("ada", at - DAY, { usage_agent_ids: [a(1)] }),
      });
      write({
        type: "move-in",
        resident: resident("ada", at, { usage_agent_ids: [a(2)] }),
      });
      expect(readApartments(db)).toMatchObject([
        { name: "ada", usage_agent_ids: [a(1), a(2)] },
      ]);
    } finally {
      db.close();
    }
    // A found record's later refresh keeps the usage World counted for it.
    const found2 = database();
    try {
      writeApartments(
        found2,
        {
          type: "found",
          residents: [found("bo", at - DAY, { usage_agent_ids: [a(3)] })],
        },
        at,
      );
      writeApartments(
        found2,
        { type: "found", residents: [found("bo", at)] },
        at,
      );
      expect(readApartments(found2)).toMatchObject([
        { name: "bo", moved_out_at: at, usage_agent_ids: [a(3)] },
      ]);
    } finally {
      found2.close();
    }
    const port = memoryApartmentsPort([], () => at);
    await port.found([found("bo", at - DAY, { usage_agent_ids: [a(3)] })]);
    await port.found([found("bo", at)]);
    expect(port.list().map((row) => row.usage_agent_ids)).toEqual([[a(3)]]);
    await port.evict(port.list().map((row) => row.id));
    await port.moveIn(resident("ada", at - DAY, { usage_agent_ids: [a(1)] }));
    await port.moveIn(resident("ada", at, { usage_agent_ids: [a(2)] }));
    expect(port.list().map((row) => row.usage_agent_ids)).toEqual([
      [a(1), a(2)],
    ]);
  });

  test("an older database's residents and evictions move onto agent records, and both tables go", () => {
    const path = join(folder(), "world.sqlite");
    const db = new Database(path);
    try {
      const before = worldMigrations.indexOf(
        worldMigrations[worldMigrations.length - 1]!,
      );
      migrateWorldDatabase(db, path, worldMigrations.slice(0, before), 0);
      const ids = createWorldIds(db);
      // A World agent that ran grace's conversation, then ended.
      const agent = ids.issue("a");
      db.query(
        "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,?)",
      ).run(agent, 9 * DAY, 10 * DAY);
      const fact = (field: string, item: string, value: unknown) =>
        db
          .query(
            "INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,0)",
          )
          .run(agent, field, item, JSON.stringify(value));
      fact("harness", "", "codex");
      fact("name", "", { name: "Grace", mirror: false });
      fact("conversation", "codex/session-grace", {
        connection_id: "local",
        source: null,
        first_seen: 9 * DAY,
        last_seen: 10 * DAY,
      });
      fact("resident", "r-grace", "codex/session-grace");
      const row = (id: string, value: ApartmentMoveIn) =>
        db
          .query(
            "INSERT INTO apartment_residents(id,moved_out_at,body,session_key) VALUES(?,?,?,?)",
          )
          .run(
            id,
            value.moved_out_at,
            JSON.stringify(value),
            value.session_id
              ? `${value.harness ?? ""}/${value.session_id}`
              : null,
          );
      row(
        "r-grace",
        resident("grace", 10 * DAY, {
          harness: "codex",
          last_report: "Opened PR #42",
        }),
      );
      // Pre-agent residents: one with a session, one without. The first
      // keeps its full multibyte summary and twenty long links.
      const wide = "\u8a9e".repeat(2000);
      const links = Array.from({ length: 20 }, (_, index) => ({
        kind: "issue" as const,
        number: index + 1,
        repo: "example/project-alpha",
        url: `https://example.test/${"q".repeat(400)}/${index}`,
        title: "\u8a9e".repeat(200),
      }));
      row("r-old", resident("old", 5 * DAY, { summary: wide, links }));
      row("r-bare", resident("bare", 6 * DAY, { session_id: null }));
      db.query("INSERT INTO apartment_evictions VALUES(?,?)").run(
        "claude/session-gone",
        7 * DAY,
      );
      migrateWorldDatabase(db, path, worldMigrations, 20 * DAY);
      expect(
        db
          .query(
            "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'apartment%'",
          )
          .all(),
      ).toEqual([]);
      const listed = readApartments(db);
      expect(listed.map((each) => [each.name, each.move_out])).toEqual([
        ["old", "ended"],
        ["bare", "ended"],
        ["grace", "ended"],
      ]);
      expect(listed[0]).toMatchObject({ summary: wide, links });
      // The resident link names the agent that ran it: no second record.
      expect(listed[2]).toMatchObject({
        id: `${agent}/codex/session-grace`,
        last_report: "Opened PR #42",
        summary: "Synthetic summary for grace",
        room: "alpha",
      });
      expect(
        (
          db
            .query("SELECT count(*) n FROM entities WHERE kind='agent'")
            .get() as {
            n: number;
          }
        ).n,
      ).toBe(4);
      // The evicted session stays out, also when a census finds it again.
      writeApartments(
        db,
        { type: "found", residents: [found("gone", 30 * DAY)] },
        30 * DAY,
      );
      expect(readApartments(db)).toHaveLength(3);
    } finally {
      db.close();
    }
  });

  test("a resident ends on the agent that ran its conversation, else the one seated in its terminal", () => {
    const db = database();
    try {
      const ids = createWorldIds(db);
      const agentAt = (terminal: string, item?: string) => {
        const id = ids.issue("a");
        db.query(
          "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,NULL)",
        ).run(id, DAY);
        db.query(
          "INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,'harness','',?,1,0)",
        ).run(id, JSON.stringify("claude"));
        if (item)
          db.query(
            "INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,'conversation',?,?,1,0)",
          ).run(
            id,
            item,
            JSON.stringify({
              connection_id: "local",
              source: null,
              first_seen: DAY,
              last_seen: null,
            }),
          );
        const binding = ids.issue("b");
        db.query(
          "INSERT INTO world_bindings(id,record_id,slot,body) VALUES(?,?,?,?)",
        ).run(
          binding,
          id,
          `seat:${binding}`,
          JSON.stringify({
            id: binding,
            policy: "seat",
            state: "ended",
            instance: "local",
            native_id: terminal,
            adapter: "herdr",
          }),
        );
        return id;
      };
      const ran = agentAt("t-ada", "claude/session-ada");
      const seated = agentAt("t-bo");
      const at = 10 * DAY;
      const ada = writeApartments(
        db,
        { type: "move-in", resident: resident("ada", at) },
        at,
      ).id;
      const bo = writeApartments(
        db,
        { type: "move-in", resident: resident("bo", at) },
        at,
      ).id;
      expect(ada).toBe(`${ran}/claude/session-ada`);
      expect(bo).toBe(`${seated}/claude/session-bo`);
      expect(
        (
          db
            .query("SELECT count(*) n FROM entities WHERE kind='agent'")
            .get() as {
            n: number;
          }
        ).n,
      ).toBe(2);
    } finally {
      db.close();
    }
  });

  test("a conversation an agent record holds is listed without a move-out, as found or ended", () => {
    const db = database();
    try {
      const ids = createWorldIds(db);
      const agent = ids.issue("a");
      db.query(
        "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,?)",
      ).run(agent, DAY, 3 * DAY);
      const fact = (field: string, item: string, value: unknown) =>
        db
          .query(
            "INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,0)",
          )
          .run(agent, field, item, JSON.stringify(value));
      fact("harness", "", "codex");
      fact("folder", "", "/srv/example/project-alpha");
      fact("name", "", { name: "Grace", mirror: false });
      for (const [session, first, last] of [
        ["one", DAY, 2 * DAY],
        ["two", 2 * DAY, 3 * DAY],
      ] as const)
        fact("conversation", `codex/${session}`, {
          connection_id: "local",
          source: null,
          first_seen: first,
          last_seen: last,
        });
      expect(readApartments(db)).toMatchObject([
        {
          id: `${agent}/codex/one`,
          name: "Grace",
          harness: "codex",
          session_id: "one",
          cwd: "/srv/example/project-alpha",
          connection_id: "local",
          connection_label: "local",
          terminal_id: "session:one",
          moved_out_at: 2 * DAY,
          move_out: "ended",
        },
        { id: `${agent}/codex/two`, moved_out_at: 3 * DAY },
      ]);
      // An eviction keeps a recorded conversation out too.
      writeApartments(
        db,
        { type: "evict", ids: [`${agent}/codex/one`] },
        4 * DAY,
      );
      expect(readApartments(db).map((each) => each.session_id)).toEqual([
        "two",
      ]);
    } finally {
      db.close();
    }
  });

  test("bounded multibyte texts and twenty long links are kept whole", () => {
    const db = database();
    try {
      // Three bytes per character: the `facts` check counts characters.
      const wide = (n: number) => "\u8a9e".repeat(n);
      const links = Array.from({ length: 20 }, (_, index) => ({
        kind: "pr" as const,
        number: index + 1,
        repo: `example/${wide(190)}`,
        url: `https://example.test/${"p".repeat(470)}/${index}`,
        title: wide(200),
      }));
      const whole = resident("ada", DAY, {
        name: wide(100),
        connection_label: wide(200),
        cwd: `/srv/${wide(1019)}`,
        summary: wide(2000),
        links,
      });
      const { residents } = writeApartments(
        db,
        { type: "move-in", resident: whole },
        DAY,
      );
      expect(residents).toHaveLength(1);
      expect(residents[0]).toMatchObject({
        name: wide(100),
        connection_label: wide(200),
        cwd: `/srv/${wide(1019)}`,
        summary: wide(2000),
        links,
      });
      // Fewer links later leave no stale chunk behind.
      const again = writeApartments(
        db,
        {
          type: "move-in",
          resident: {
            ...whole,
            moved_out_at: 2 * DAY,
            links: links.slice(0, 1),
          },
        },
        2 * DAY,
      ).residents;
      expect(again[0]!.links).toEqual(links.slice(0, 1));
      // Only a record of escaped quotes passes the limit; it loses the end
      // of its longest text.
      const quoted = writeApartments(
        db,
        {
          type: "move-in",
          resident: resident("bob", 3 * DAY, {
            cwd: `/${'"'.repeat(1023)}`,
            room: '"'.repeat(200),
            tab: '"'.repeat(200),
            connection_label: '"'.repeat(200),
            terminal_id: '"'.repeat(200),
            connection_id: '"'.repeat(200),
          }),
        },
        3 * DAY,
      ).residents.find((each) => each.name === "bob")!;
      expect(quoted.room).toBe('"'.repeat(200));
      expect(quoted.cwd!.endsWith("…")).toBe(true);
      expect(() =>
        apartmentFields.apartment.validate({ move_out: "x" }),
      ).toThrow();
    } finally {
      db.close();
    }
  });

  test("records repeating one conversation list it once", () => {
    const db = database();
    try {
      writeApartments(
        db,
        {
          type: "move-in",
          resident: resident("old", DAY, { session_id: "old" }),
        },
        DAY,
      );
      const ids = createWorldIds(db);
      // Five newer agent records all hold one conversation.
      for (let index = 0; index < 5; index++) {
        const agent = ids.issue("a");
        db.query(
          "INSERT INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,?)",
        ).run(agent, 2 * DAY, 3 * DAY);
        db.query(
          "INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,'conversation','claude/again',?,1,0)",
        ).run(
          agent,
          JSON.stringify({
            connection_id: "local",
            source: null,
            first_seen: 2 * DAY,
            last_seen: 2 * DAY + index,
          }),
        );
      }
      expect(readApartments(db).map((each) => each.session_id)).toEqual([
        "old",
        "again",
      ]);
    } finally {
      db.close();
    }
  });

  test("a report read after the move-in is added to that resident only", () => {
    const db = database();
    try {
      const at = 10 * DAY;
      const { residents } = writeApartments(
        db,
        { type: "move-in", resident: resident("ada", at) },
        at,
      );
      const id = residents[0]!.id;
      const after = writeApartments(
        db,
        { type: "report", id, last_report: "Opened PR #42" },
        at,
      ).residents;
      expect(after).toEqual([
        { ...residents[0]!, last_report: "Opened PR #42" },
      ]);
      // A resident evicted meanwhile is not brought back.
      writeApartments(db, { type: "evict", ids: [id] }, at);
      expect(
        writeApartments(db, { type: "report", id, last_report: "late" }, at)
          .residents,
      ).toEqual([]);
    } finally {
      db.close();
    }
  });

  test("concurrent move-ins each get their own resident, so reports land on the right one", async () => {
    const db = database();
    try {
      let at = 10 * DAY;
      const port = createApartmentsPort([], async <T>(op: StorageRequest) => {
        if (op.type !== "apartments") throw new Error("unexpected request");
        at += 1;
        return writeApartments(db, op.operation, at) as T;
      });
      // Both start before either write: a list diff would hand Bob Alice's row.
      const [alice, bob] = await Promise.all([
        port.moveIn(resident("alice", at + 1)),
        port.moveIn(resident("bob", at + 2)),
      ]);
      expect([alice.name, bob.name]).toEqual(["alice", "bob"]);
      expect(alice.id).not.toBe(bob.id);
      await Promise.all([
        port.report(alice.id, "Report for alice"),
        port.report(bob.id, "Report for bob"),
      ]);
      expect(
        readApartments(db).map(({ name, last_report }) => [name, last_report]),
      ).toEqual([
        ["alice", "Report for alice"],
        ["bob", "Report for bob"],
      ]);
      const memory = memoryApartmentsPort([], () => at);
      const both = await Promise.all([
        memory.moveIn(resident("carol", at)),
        memory.moveIn(resident("dan", at)),
      ]);
      expect(both.map((item) => item.name)).toEqual(["carol", "dan"]);
    } finally {
      db.close();
    }
  });

  test("malformed residents are refused and text is bounded", () => {
    expect(() =>
      parseApartmentMoveIn({ ...resident("x", DAY), runtime: "other" }),
    ).toThrow(/runtime/);
    expect(() =>
      parseApartmentMoveIn({ ...resident("x", DAY), name: "  " }),
    ).toThrow(/name/);
    expect(() =>
      parseApartmentMoveIn({
        ...resident("x", DAY),
        links: [{ kind: "pr", number: 1, url: "javascript:alert(1)" }],
      }),
    ).toThrow(/url/);
    const long = parseApartmentMoveIn({
      ...resident("x", DAY),
      summary: `a\u0007b${"z".repeat(5000)}`,
    });
    expect(long.summary!.length).toBe(2000);
    expect(long.summary!.startsWith("a b")).toBe(true);
  });

  test("the memory port follows the same rules", async () => {
    const port = memoryApartmentsPort([], () => 50 * DAY);
    await port.found([found("z", 40 * DAY)]);
    expect([...port.sessionKeys()]).toEqual(["claude/session-z"]);
    await port.moveIn(resident("a", 49 * DAY));
    await port.evict([port.list()[1]!.id]);
    await port.found([found("a", 49 * DAY)]);
    expect(port.list().map((row) => row.name)).toEqual(["z"]);
    const b = await port.moveIn(resident("b", 50 * DAY));
    await port.found([found("y", 45 * DAY)]);
    expect(port.list().map((row) => row.name)).toEqual(["z", "y", "b"]);
    await port.report(b.id, "Opened PR #42");
    expect(port.get(b.id)?.last_report).toBe("Opened PR #42");
    await port.evict([b.id]);
    expect(port.list().map((row) => row.name)).toEqual(["z", "y"]);
  });

  test("the real storage worker keeps residents across a reopen", async () => {
    const paths = resolveDataPaths({ HERDR_WORLD_DATA_DIR: folder() });
    const options = { clock: systemClock, scheduler: systemScheduler };
    const first = await openStorage(paths, options);
    const moved = await first.apartments!.moveIn(resident("grace", Date.now()));
    await first.apartments!.report(moved.id, "Opened PR #42");
    const saved = first.apartments!.get(moved.id)!;
    expect(saved.last_report).toBe("Opened PR #42");
    await first.close();
    const second = await openStorage(paths, options);
    stores.push(second);
    expect(second.apartments!.list()).toEqual([saved]);
    await second.apartments!.evict([saved.id]);
    expect(second.apartments!.list()).toEqual([]);
  });
});
