import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { harnessSessionFixtures } from "../agent/testing/harness-session-fixtures";
import { createAgentsPort } from "../storage/agent-store";
import type { StorageRequest } from "../storage/world-protocol";
import { openWorldWriter } from "../storage/world-writer";
import { createAgentRecords } from "./agent-records";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

/** The real writer and agent port, with a gate that holds every write. */
function world() {
  const root = mkdtempSync(join(tmpdir(), "agent-records-"));
  roots.push(root);
  const writer = openWorldWriter(
    join(root, "world.sqlite"),
    join(root, "ledger.json"),
    1_000,
    "synthetic",
  );
  let now = 1_000;
  let gate: Promise<void> | null = null;
  let open = () => {};
  const writes: Promise<unknown>[] = [];
  const port = createAgentsPort(
    writer.read().agents ?? [],
    async <T>(request: StorageRequest) => {
      if (gate) await gate;
      const [result] = writer.batch([{ ticket: 0, request }], (now += 1));
      if (result!.error) throw new Error(result!.error);
      return result!.result as T;
    },
  );
  const inner = port.observe;
  port.observe = (adapter, observation) => {
    const write = inner(adapter, observation);
    writes.push(write);
    return write;
  };
  const records = createAgentRecords({
    port: () => port,
    adapter: () => "herdr",
    isCurrent: () => true,
    publish: () => {},
    log: (message) => {
      throw new Error(message);
    },
  });
  return {
    database: join(root, "world.sqlite"),
    port,
    observe: (connection: string, panes: Record<string, unknown>[]) =>
      records.observeComplete(connection, 1, panes),
    hold() {
      gate = new Promise((resolve) => (open = resolve));
    },
    release() {
      gate = null;
      open();
    },
    /** Every write the records started, including ones started meanwhile. */
    async settled() {
      for (let seen = -1; seen !== writes.length; ) {
        seen = writes.length;
        await Promise.all(writes);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    },
    close() {
      port.close();
      writer.close();
    },
  };
}

for (const fixture of harnessSessionFixtures)
  test(`${fixture.harness}: conversation reports by path and ID share history; no report stays unknown`, async () => {
    const w = world();
    let id: string;
    let unknownId: string;
    try {
      const known = {
        ...pane("t1", fixture.reported),
        agent_session: { kind: "path", value: fixture.path, source: "runtime" },
      };
      w.observe("studio", [known, pane("t2", fixture.reported)]);
      await w.settled();
      const first = w.port
        .list()
        .find((row) => row.seat?.terminal_id === "t1")!;
      id = first.id;
      expect(first.harness).toBe(fixture.harness);
      expect(first.conversation).toBe(`${fixture.harness}/${fixture.id}`);
      const unknown = w.port
        .list()
        .find((row) => row.seat?.terminal_id === "t2")!;
      unknownId = unknown.id;
      expect(unknown.conversation).toBeNull();
      w.observe("studio", [
        {
          ...known,
          agent_session: { kind: "id", value: fixture.id, source: "runtime" },
        },
        pane("t2", fixture.reported),
      ]);
      await w.settled();
      expect(w.port.list().find((row) => row.id === id)!.conversation).toBe(
        `${fixture.harness}/${fixture.id}`,
      );
      w.observe("studio", [
        pane("t1", fixture.reported, "next-session"),
        pane("t2", fixture.reported),
      ]);
      await w.settled();
      expect(w.port.list().find((row) => row.id === id)!.conversation).toBe(
        `${fixture.harness}/next-session`,
      );
      w.observe("studio", []);
      await w.settled();
      expect(w.port.list().find((row) => row.id === id)).toMatchObject({
        seat: null,
        ended_at: null,
      });
      expect(w.port.list().find((row) => row.id === unknownId)).toBeUndefined();
    } finally {
      w.close();
    }
    const db = new Database(w.database, { readonly: true });
    try {
      const items = db
        .query(
          "SELECT item FROM facts WHERE entity_id=? AND field='conversation' ORDER BY item",
        )
        .all(id!) as { item: string }[];
      expect(items.map((row) => row.item)).toEqual(
        [
          `${fixture.harness}/${fixture.id}`,
          `${fixture.harness}/next-session`,
        ].sort(),
      );
      expect(
        (
          db
            .query("SELECT ended_at FROM entities WHERE id=?")
            .get(unknownId!) as { ended_at: number }
        ).ended_at,
      ).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  });

const pane = (terminal: string, agent?: string, session?: string) => ({
  terminal_id: terminal,
  cwd: "/work/synthetic",
  ...(agent ? { agent } : {}),
  ...(session
    ? {
        agent_session: { kind: "id", value: session, source: `herdr:${agent}` },
      }
    : {}),
});

test("a pending write never hides an observed harness replacement", async () => {
  const w = world();
  try {
    w.observe("studio", [pane("t1", "claude", "c1")]);
    await w.settled();
    const [claude] = w.port.list();
    expect(claude!.harness).toBe("claude");

    // Another connection's write is held; meanwhile Codex replaces Claude in
    // t1, then Claude is back there. Both transitions must resolve in order.
    w.hold();
    w.observe("annex", [pane("t9", "pi")]);
    w.observe("studio", [pane("t1", "codex", "x1")]);
    w.observe("studio", [pane("t1", "claude", "c2")]);
    w.release();
    await w.settled();

    const agents = w.port.list();
    const codex = agents.find((agent) => agent.harness === "codex");
    expect(codex).toBeDefined();
    expect(codex!.conversation).toBe("codex/x1");
    // Codex held t1 and left it: it is not the seat's agent any more.
    expect(codex!.seat).toBeNull();
    // The Claude in t1 now is a new agent: World saw t1 run another harness.
    const seated = agents.filter((agent) => agent.seat?.terminal_id === "t1");
    expect(seated.map((agent) => agent.harness)).toEqual(["claude"]);
    expect(seated[0]!.id).not.toBe(claude!.id);
    expect(seated[0]!.conversation).toBe("claude/c2");
  } finally {
    w.close();
  }
});

test("a pending write keeps an observed empty seat and a passing conversation", async () => {
  const w = world();
  try {
    w.observe("studio", [pane("t1", "claude", "c1")]);
    await w.settled();
    const [first] = w.port.list();

    w.hold();
    w.observe("annex", [pane("t9", "pi")]);
    w.observe("studio", [pane("t1")]);
    w.observe("studio", [pane("t1", "claude", "c1")]);
    w.release();
    await w.settled();

    // The empty seat released the first agent; the Claude after it is new.
    const seated = w.port
      .list()
      .filter((agent) => agent.seat?.terminal_id === "t1");
    expect(seated).toHaveLength(1);
    expect(seated[0]!.id).not.toBe(first!.id);
  } finally {
    w.close();
  }
});

test("repeats of the newest waiting listing fold into one write", async () => {
  const w = world();
  try {
    w.hold();
    w.observe("annex", [pane("t9", "pi")]);
    for (let i = 0; i < 50; i += 1)
      w.observe("studio", [pane("t1", "claude", "c1")]);
    w.release();
    await w.settled();
    expect(
      w.port.list().filter((agent) => agent.seat?.terminal_id === "t1"),
    ).toHaveLength(1);
  } finally {
    w.close();
  }
});
