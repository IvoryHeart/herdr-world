import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openWorldLedger, type WorldLedgerStorage } from "./world-storage";
import type { OutboxEffect } from "./world-protocol";

// Each open starts a SQLite worker; slow Windows runners take over a second
// per open, so two opens and their writes can pass Bun's 5 s default.
setDefaultTimeout(30_000);

const roots: string[] = [];
const opened: WorldLedgerStorage[] = [];
const ports = {
  clock: { now: () => 1000, monotonic: () => performance.now() },
  scheduler: {
    schedule(callback: () => void, delayMs: number) {
      const timer = setTimeout(callback, delayMs);
      return { cancel: () => clearTimeout(timer) };
    },
  },
};
const paths = () => {
  const root = mkdtempSync(join(tmpdir(), "world-sqlite-"));
  roots.push(root);
  return {
    database: join(root, "world.sqlite"),
    ledger: join(root, "ledger.json"),
  };
};
// A test that times out mid-open leaves its open running: cleanup abandons it,
// which closes the database before its folder is removed.
const opening = new Map<AbortController, Promise<unknown>>();
const open = async (target = paths()) => {
  const abandon = new AbortController();
  const storage = openWorldLedger(target, ports, abandon.signal);
  opening.set(abandon, storage);
  try {
    const ready = await storage;
    opened.push(ready);
    return ready;
  } finally {
    opening.delete(abandon);
  }
};
// Import diagnostics originate inside the SQLite worker, so capture the case's
// process output; a failing child still reports every assertion and diagnostic.
async function capturedImportCase(name: string): Promise<boolean> {
  if (process.env.HERDR_TEST_STORAGE_IMPORT_CASE === name) return false;
  const child = Bun.spawn(
    [
      process.execPath,
      "test",
      import.meta.path,
      "--test-name-pattern",
      `^${name}$`,
    ],
    {
      env: { ...process.env, HERDR_TEST_STORAGE_IMPORT_CASE: name },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  if (code !== 0) throw new Error(stdout + stderr);
  expect(stdout + stderr).toContain("1 pass");
  expect(stdout + stderr).toContain("Imported missing legacy ledger records:");
  if (name.startsWith("malformed"))
    expect(stdout + stderr).toContain("Legacy ledger left untouched");
  return true;
}

const ask = (id: string) => ({
  id,
  at: 1000,
  actor: { label: "Synthetic agent", verified: false },
  question: "Ship the fixture?",
  options: ["Yes", "No"],
  owner_only: true,
});
const effect = (id: string): OutboxEffect[] => [
  {
    kind: "ask.created",
    recovery: "repeatable",
    record_id: id,
    target: { connection_id: "studio" },
  },
];
afterEach(async () => {
  const abandoned = [...opening];
  opening.clear();
  for (const [abandon] of abandoned) abandon.abort();
  await Promise.allSettled(abandoned.map(([, storage]) => storage));
  await Promise.all(opened.splice(0).map((storage) => storage.close()));
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

test("committed answers survive reopen without an unconsumed pane-send backlog", async () => {
  const target = paths();
  const first = await open(target);
  await first.ledger.update(
    (doc) => doc.asks.push(ask("q-test")),
    effect("q-test"),
  );
  await first.ledger.update((doc) => {
    doc.asks[0]!.answer = { text: "Yes", at: 1001, by: "owner" };
  });
  await first.close();
  const second = await open(target);
  expect(second.ledger.ask("q-test")?.answer?.text).toBe("Yes");
  expect(
    (await second.outbox.forRecord("q-test")).map((entry) => [
      entry.kind,
      entry.state,
    ]),
  ).toEqual([["ask.created", "cancelled"]]);
  expect(await second.outbox.list()).toEqual([]);
  const info = await second.inspect();
  expect(info).toMatchObject({
    journal_mode: "wal",
    synchronous: 2,
    locking_mode: "exclusive",
    integrity: "ok",
  });
});

test("one worker owns a database; independent roots and close/reopen share nothing", async () => {
  const target = paths();
  const first = await open(target);
  // Let the worker deliver its rejection before entering Bun's synchronous
  // rejection matcher, which can otherwise starve MessagePort delivery.
  const refusal = await openWorldLedger(target, ports).then(
    (unexpected) => {
      opened.push(unexpected);
      return null;
    },
    (error: unknown) => error,
  );
  expect(refusal).toBeInstanceOf(Error);
  expect((refusal as Error).message).toMatch(/locked|writer/i);
  const other = await open();
  await first.ledger.update((doc) => doc.asks.push(ask("q-owned")));
  expect(other.ledger.get().asks).toEqual([]);
  await first.close();
  expect((await open(target)).ledger.get().asks).toHaveLength(1);
});

test("abandoning a pending open closes its database before the open settles", async () => {
  const target = paths();
  const abandon = new AbortController();
  const pending = openWorldLedger(target, ports, abandon.signal);
  abandon.abort();
  const refusal = await pending.then(
    (unexpected) => {
      opened.push(unexpected);
      return null;
    },
    (error: unknown) => error,
  );
  expect(refusal).toBeInstanceOf(Error);
  expect((refusal as Error).message).toMatch(/abort/i);
  // The exclusive writer lock is free again, so the worker closed the file.
  const reopened = await open(target);
  await reopened.ledger.update((doc) => doc.asks.push(ask("q-after-abandon")));
  expect(reopened.ledger.get().revision).toBe(1);
  const settled = new AbortController();
  settled.abort();
  expect(
    await openWorldLedger(paths(), ports, settled.signal).then(
      () => null,
      (error: unknown) => error,
    ),
  ).toBeInstanceOf(Error);
});

test("import is exact, hash-backed and idempotent; changed legacy input only merges missing IDs", async () => {
  if (
    await capturedImportCase(
      "import is exact, hash-backed and idempotent; changed legacy input only merges missing IDs",
    )
  )
    return;
  const target = paths();
  const original = JSON.stringify({
    version: 1,
    revision: 7,
    asks: [
      {
        ...ask("q-import"),
        delivery: {
          notification: {
            state: "delivered",
            reason: "Legacy annotation is not dispatch evidence",
          },
        },
      },
    ],
    changes: [],
    results: [],
  });
  writeFileSync(target.ledger, original);
  const first = await open(target);
  const backup = `${target.ledger}.${createHash("sha256").update(original).digest("hex")}.sqlite-import.bak`;
  expect(readFileSync(backup, "utf8")).toBe(original);
  expect(first.ledger.get().revision).toBe(8);
  expect(first.ledger.ask("q-import")?.delivery).toBeUndefined();
  expect(await first.outbox.list()).toEqual([]);
  await first.ledger.update((doc) => {
    doc.asks[0]!.answer = { text: "Recorded", at: 1001, by: "owner" };
  });
  await first.close();
  const unchanged = await open(target);
  expect(unchanged.ledger.get().revision).toBe(9);
  await unchanged.close();
  writeFileSync(
    target.ledger,
    JSON.stringify({
      version: 1,
      revision: 10,
      asks: [ask("q-import"), ask("q-legacy-new")],
      changes: [],
      results: [],
    }),
  );
  const merged = await open(target);
  expect(merged.ledger.ask("q-import")?.answer?.text).toBe("Recorded");
  expect(merged.ledger.ask("q-legacy-new")).toBeDefined();
  expect(merged.ledger.get().revision).toBe(11);
  expect(await merged.outbox.list()).toEqual([]);
  expect(
    readdirSync(roots.at(-1)!).filter((name) =>
      name.endsWith(".sqlite-import.bak"),
    ),
  ).toHaveLength(2);
});

test("malformed retired JSON stays untouched and can be repaired without blocking current state", async () => {
  if (
    await capturedImportCase(
      "malformed retired JSON stays untouched and can be repaired without blocking current state",
    )
  )
    return;
  const target = paths();
  writeFileSync(target.ledger, "malformed retired file");
  const first = await open(target);
  await first.ledger.update((doc) => doc.asks.push(ask("q-current")));
  await first.close();
  expect(readFileSync(target.ledger, "utf8")).toBe("malformed retired file");
  writeFileSync(
    target.ledger,
    JSON.stringify({
      version: 1,
      revision: 1,
      asks: [ask("q-repaired")],
      changes: [],
      results: [],
    }),
  );
  const repaired = await open(target);
  expect(repaired.ledger.get().asks.map((row) => row.id)).toEqual([
    "q-current",
    "q-repaired",
  ]);
});

test("interrupted owner dispatch is visible uncertain with a persisted retry deadline", async () => {
  const target = paths();
  const first = await open(target);
  await first.ledger.update(
    (doc) => doc.asks.push(ask("q-interrupted")),
    effect("q-interrupted"),
  );
  const entry = (await first.outbox.list())[0]!;
  expect((await first.outbox.claim(entry.id))?.state).toBe("dispatching");
  await first.close();
  const second = await open(target);
  const recovered = (await second.outbox.list())[0]!;
  expect(recovered.state).toBe("uncertain");
  expect(recovered.due_at).toBe(31_000);
  expect(
    second.ledger.ask("q-interrupted")?.delivery?.notification?.state,
  ).toBe("uncertain");
  expect(await second.outbox.claim(entry.id)).toBeNull();
});

test("a rejected mutation leaves later writes usable; results declare no alerts", async () => {
  const storage = await open();
  await expect(
    storage.ledger.update(() => {
      throw new Error("fixture refusal");
    }),
  ).rejects.toThrow("fixture refusal");
  await storage.ledger.update((doc) =>
    doc.results.push({
      id: "r-result",
      at: 1000,
      actor: { label: "Fixture", verified: false },
      task: "fixture",
      status: "done",
      summary: "Done",
    }),
  );
  expect(storage.ledger.get().revision).toBe(1);
  expect(await storage.outbox.list()).toEqual([]);
});

test("a declared intent without a domain edit is still committed", async () => {
  const storage = await open();
  await storage.ledger.update(() => {}, [
    {
      kind: "synthetic.intent",
      recovery: "opaque",
      record_id: "intent-fixture",
      target: null,
    },
  ]);
  expect(storage.ledger.get().revision).toBe(1);
  expect(await storage.outbox.forRecord("intent-fixture")).toMatchObject([
    { kind: "synthetic.intent", state: "pending" },
  ]);
});

test("a cursor from before close/reopen always resets, even at an in-range sequence", async () => {
  const target = paths();
  const first = await open(target);
  await first.ledger.update((doc) => doc.asks.push(ask("q-cursor")));
  const page = await first.replay(null);
  await first.close();
  const second = await open(target);
  const resumed = await second.replay({
    incarnation: page.incarnation,
    seq: page.watermark,
  });
  expect(resumed.reset).toBe(true);
  expect(resumed.incarnation).not.toBe(page.incarnation);
  expect(await second.ledger.nextId("q")).toMatch(
    /^q-[0123456789abcdefghjkmnpqrstvwxyz]{8}$/,
  );
});

test("history is never trimmed: every change survives reopen", async () => {
  const target = paths();
  const first = await open(target);
  const count = 2_050;
  await first.ledger.update((doc) => {
    for (let index = 0; index < count; index++)
      doc.changes.push({
        id: `c-${index}`,
        at: 1000 + index,
        actor: { label: "Synthetic agent", verified: false },
        command: "room order",
        summary: `Synthetic change ${index}`,
        undo: null,
      });
  });
  await first.close();
  const changes = (await open(target)).ledger.get().changes;
  expect(changes).toHaveLength(count);
  expect(changes[0]?.id).toBe("c-0");
});
