import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { interestKey } from "../../../shared/interest";
import { afterHerdrClose } from "./board-closing";
import { BoardStore } from "./board-store";

let root: string;
beforeEach(() => {
  root = join(tmpdir(), `board-closing-${crypto.randomUUID()}`);
  mkdirSync(root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("a closed tab drops its colour and pin; a closed pane drops gone terminals' interest", async () => {
  const board = new BoardStore(join(root, "board.json"));
  board.patch([
    { op: "card.color", key: "conn-a:tab:w1", color: "green" },
    { op: "desk.pin", key: "conn-a:tab:w1", cell: null },
    {
      op: "interest.set",
      key: interestKey("conn-a", "term_1"),
      interest: "muted",
    },
  ]);
  const revisions: number[] = [];
  const host = {
    call: async (method: string) => {
      if (method === "tab.get") throw new Error("tab_not_found: closed");
      return { panes: [] };
    },
    isCurrent: () => true,
    changed: (revision: number) => revisions.push(revision),
  };
  await afterHerdrClose(
    board,
    "conn-a",
    "tab_closed",
    { data: { tab_id: "w1" } },
    host,
  );
  const layout = board.get().layout;
  expect(layout.colors).toEqual({});
  expect(layout.desk_pins).toEqual({});
  expect(layout.interest).toEqual({});
  expect(revisions.length).toBe(2);

  await afterHerdrClose(board, "conn-a", "pane_agent_status_changed", {}, host);
  expect(revisions.length).toBe(2);
});

test("a delayed close cannot erase a reused tab's current colour or pin", async () => {
  const board = new BoardStore(join(root, "board.json"));
  board.patch([
    { op: "card.color", key: "conn-a:tab:w1", color: "teal" },
    { op: "desk.pin", key: "conn-a:tab:w1", cell: null },
  ]);
  const before = board.get();
  await afterHerdrClose(
    board,
    "conn-a",
    "tab_closed",
    { data: { tab_id: "w1" } },
    {
      call: async (method: string) =>
        method === "tab.get" ? { tab: { tab_id: "w1" } } : { panes: [] },
      isCurrent: () => true,
      changed: () => {
        throw new Error("a reused tab must retain its settings");
      },
    },
  );
  expect(board.get()).toEqual(before);
});

for (const concurrentRead of ["tab.get", "workspace.get"])
  test(`closed tab cleanup rechecks after an unrelated write during ${concurrentRead}`, async () => {
    const board = new BoardStore(join(root, "board.json"));
    const key = concurrentRead === "tab.get" ? "conn-a:tab:w1" : "conn-a:w1";
    board.patch([
      { op: "card.color", key, color: "green" },
      { op: "desk.pin", key, cell: null },
    ]);
    let wrote = false;
    await afterHerdrClose(
      board,
      "conn-a",
      "tab_closed",
      { data: { tab_id: "w1" } },
      {
        call: async (method) => {
          if (method === concurrentRead && !wrote) {
            wrote = true;
            board.patch([
              { op: "desk.pin", key: "conn-a:tab:other", cell: null },
            ]);
          }
          if (method === "tab.get") throw new Error("tab_not_found: closed");
          if (method === "workspace.get")
            throw new Error("workspace_not_found: closed");
          return { panes: [] };
        },
        isCurrent: () => true,
        changed: () => {},
      },
    );
    expect(wrote).toBe(true);
    expect(board.get().layout.colors[key]).toBeUndefined();
    expect(board.get().layout.desk_pins[key]).toBeUndefined();
    expect(board.get().layout.desk_pins["conn-a:tab:other"]).toBeDefined();
  });

test("a close retry preserves a replacement tab and its newer settings", async () => {
  const board = new BoardStore(join(root, "board.json"));
  const key = "conn-a:tab:w1";
  board.patch([
    { op: "card.color", key, color: "green" },
    { op: "desk.pin", key, cell: null },
  ]);
  let reads = 0;
  await afterHerdrClose(
    board,
    "conn-a",
    "tab_closed",
    { data: { tab_id: "w1" } },
    {
      call: async (method) => {
        if (method === "tab.get") {
          reads++;
          if (reads === 1) {
            board.patch([{ op: "card.color", key, color: "teal" }]);
            throw new Error("tab_not_found: closed");
          }
          return { tab: { tab_id: "w1" } };
        }
        return { panes: [] };
      },
      isCurrent: () => true,
      changed: () => {},
    },
  );
  expect(reads).toBe(2);
  expect(board.get().layout.colors[key]).toBe("teal");
  expect(board.get().layout.desk_pins[key]).toBeDefined();
});

for (const mode of ["contention", "retirement"])
  test(`close retries stay bounded and preserve settings on ${mode}`, async () => {
    const board = new BoardStore(join(root, "board.json"));
    const key = "conn-a:tab:w1";
    board.patch([
      { op: "card.color", key, color: "green" },
      { op: "desk.pin", key, cell: null },
    ]);
    let reads = 0,
      current = true;
    await afterHerdrClose(
      board,
      "conn-a",
      "tab_closed",
      { data: { tab_id: "w1" } },
      {
        call: async (method) => {
          if (method === "tab.get") {
            reads++;
            board.patch([
              { op: "desk.pin", key: `conn-a:tab:other-${reads}`, cell: null },
            ]);
            if (mode === "retirement") current = false;
            throw new Error("tab_not_found: closed");
          }
          return { panes: [] };
        },
        isCurrent: () => current,
        changed: () => {},
      },
    );
    expect(reads).toBe(mode === "contention" ? 3 : 1);
    expect(board.get().layout.colors[key]).toBe("green");
    expect(board.get().layout.desk_pins[key]).toBeDefined();
  });

test("a room or tab the runtime proves closed ends World's place; one still there keeps it", async () => {
  const board = new BoardStore(join(root, "board.json"));
  const closed: string[] = [];
  const host = (present: boolean) => ({
    call: async (method: string) => {
      if (present) return {};
      if (method === "tab.get") throw new Error("tab_not_found: closed");
      if (method === "workspace.get")
        throw new Error("workspace_not_found: closed");
      return { panes: [] };
    },
    isCurrent: () => true,
    changed: () => undefined,
    placeClosed: async (kind: "room" | "tab", id: string) =>
      closed.push(`${kind}:${id}`),
  });
  await afterHerdrClose(
    board,
    "conn-a",
    "tab_closed",
    { data: { tab_id: "t1" } },
    host(false),
  );
  await afterHerdrClose(
    board,
    "conn-a",
    "workspace_closed",
    { data: { workspace_id: "w1" } },
    host(false),
  );
  // A stale close event for a tab Herdr still shows ends nothing.
  await afterHerdrClose(
    board,
    "conn-a",
    "tab_closed",
    { data: { tab_id: "t2" } },
    host(true),
  );
  expect(closed).toEqual(["tab:t1", "room:w1"]);
});
