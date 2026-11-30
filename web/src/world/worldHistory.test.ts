import { expect, test } from "bun:test";
import type { BridgeControlMsg } from "../api";
import type { HistoryEntry, HistoryPage } from "../../../shared/worldHistory";
import { WorldHistoryStore } from "./worldHistory";

const entry = (
  id: string,
  extra: Partial<HistoryEntry> = {},
): HistoryEntry => ({
  id,
  at: 1,
  by: "World",
  command: "world command",
  summary: `change ${id}`,
  refusal: null,
  ...extra,
});

function world(initial: HistoryPage) {
  let page = initial;
  let control: (msg: BridgeControlMsg) => void = () => {};
  const calls: { method: string; params?: unknown }[] = [];
  const replies: Promise<unknown>[] = [];
  const store = new WorldHistoryStore({
    call: (method, params) => {
      calls.push({ method, params });
      const reply = (async () => {
        if (method === "world.history.undo") {
          const id = (params as { id: string }).id;
          const done = page.entries.find((each) => each.id === id);
          if (done?.refusal) throw new Error(done.refusal);
          page = {
            total: page.total + 1,
            entries: [
              entry("c9"),
              ...page.entries.map((each) =>
                each.id === id
                  ? { ...each, undone_by: "c9", refusal: "already undone" }
                  : each,
              ),
            ],
          };
        }
        if (method === "world.history.clear") page = { total: 0, entries: [] };
        return page;
      })();
      replies.push(reply);
      return reply;
    },
    onControl: (callback) => {
      control = callback;
      return () => {
        control = () => {};
      };
    },
    onStatus: () => () => {},
  });
  return {
    store,
    calls,
    /** World's history changed elsewhere; resolves once the read landed. */
    async changed(next: HistoryPage) {
      page = next;
      control({ type: "world_ledger_changed", revision: 2 });
      await replies[replies.length - 1];
    },
    settled: () => Promise.all(replies),
  };
}

test("the panel reads World's history, follows its changes and undoes through World", async () => {
  const fake = world({ total: 1, entries: [entry("c1")] });
  fake.store.start();
  await fake.settled();
  expect(fake.store.get().page?.entries.map((each) => each.id)).toEqual(["c1"]);
  // A change from another view or the CLI: the panel reads World again.
  await fake.changed({ total: 2, entries: [entry("c2"), entry("c1")] });
  expect(fake.store.get().page?.total).toBe(2);

  expect(await fake.store.undo("c1")).toBeNull();
  expect(fake.calls).toContainEqual({
    method: "world.history.undo",
    params: { id: "c1" },
  });
  const undone = fake.store.get().page?.entries.find((e) => e.id === "c1");
  expect(undone?.undone_by).toBe("c9");
  expect(fake.store.get().undoing).toBeNull();
  // World's refusal comes back to the panel; the page keeps World's entries.
  expect(await fake.store.undo("c1")).toBe("already undone");
  expect(fake.store.get().error).toBe("already undone");
  expect(fake.store.get().page?.total).toBe(3);

  expect(await fake.store.clear(7)).toBeNull();
  expect(fake.calls).toContainEqual({
    method: "world.history.clear",
    params: { older_than_days: 7 },
  });
  expect(fake.store.get().page).toEqual({ total: 0, entries: [] });

  // Closed: World's changes are no longer read.
  fake.store.stop();
  const reads = fake.calls.length;
  await fake.changed({ total: 1, entries: [entry("c10")] });
  expect(fake.calls.length).toBe(reads);
});
