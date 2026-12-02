import { expect, test } from "bun:test";
import type { PublishedCommand } from "./commands";
import { clearHistory, historyPage, undoRefusal } from "./world-history";
import type { LedgerChange, LedgerDocument, LedgerStore } from "./world-ledger";

const DAY = 24 * 60 * 60 * 1000;

const change = (
  id: string,
  at: number,
  extra: Partial<LedgerChange> = {},
): LedgerChange => ({
  id,
  at,
  actor: { label: "World", verified: false },
  command: "world command",
  summary: `change ${id}`,
  undo: null,
  ...extra,
});

const command = (extra: Partial<PublishedCommand>): PublishedCommand => ({
  id: "o-1",
  entity: { kind: "host", connection_id: "tui", generation: 1 },
  field: "order",
  expected: "[]",
  value: '["w1"]',
  state: "observed",
  observed: '["w1"]',
  at: 1,
  ...extra,
});

function ledger(changes: LedgerChange[]): LedgerStore {
  const document: LedgerDocument = {
    version: 1,
    revision: 1,
    changes,
    asks: [],
    results: [],
  };
  return {
    nextId: () => "c0",
    get: () => document,
    ask: () => undefined,
    change: (id) => document.changes.find((each) => each.id === id),
    openAsks: () => ({ revision: document.revision, asks: [] }),
    update: (apply) => {
      apply(document);
      return ++document.revision;
    },
  };
}

test("undo refusals: the panel and herdr-world undo give the same reasons", () => {
  expect(undoRefusal(change("c1", 1, { world_command: command({}) }))).toBe(
    null,
  );
  expect(undoRefusal(change("c1", 1, { undone_by: "c2" }))).toBe(
    "c1 was already undone by c2",
  );
  expect(
    undoRefusal(change("c1", 1, { world_command: command({ state: "sent" }) })),
  ).toContain("has not seen c1 take effect");
  expect(
    undoRefusal(
      change("c1", 1, { world_command: command({ state: "refused" }) }),
    ),
  ).toBe("c1 did not change anything");
  expect(
    undoRefusal(
      change("c1", 1, { world_command: command({ observed: "[]" }) }),
    ),
  ).toContain("did not hold");
  expect(
    undoRefusal(
      change("c1", 1, { world_command: command({ field: "ended" }) }),
    ),
  ).toContain("which is final");
  expect(undoRefusal(change("c1", 1))).toContain("changed Herdr");
  expect(undoRefusal(change("c1", 1, { undo: [] }))).toBe(null);
});

test("the page lists the newest entries first and counts them all", () => {
  const page = historyPage(
    Array.from({ length: 205 }, (_, index) => change(`c${index}`, index)),
  );
  expect(page.total).toBe(205);
  expect(page.entries).toHaveLength(200);
  expect(page.entries[0]).toMatchObject({ id: "c204", by: "World" });
  expect(page.entries.at(-1)?.id).toBe("c5");
});

test("clearing is the user's: older entries go, a command on its way stays", async () => {
  const now = 40 * DAY;
  const store = ledger([
    change("old", now - 10 * DAY),
    change("pending", now - 10 * DAY, {
      world_command: command({ state: "accepted" }),
    }),
    change("recent", now - DAY / 2),
  ]);
  expect((await clearHistory(store, 30, now)).removed).toBe(0);
  expect((await clearHistory(store, 7, now)).removed).toBe(1);
  expect(store.get().changes.map((each) => each.id)).toEqual([
    "pending",
    "recent",
  ]);
  expect((await clearHistory(store, 0, now)).removed).toBe(1);
  expect(store.get().changes.map((each) => each.id)).toEqual(["pending"]);
  await expect(clearHistory(store, 3, now)).rejects.toThrow("older than");
});
