import { expect, test } from "bun:test";
import { emptyBoardDocument, BoardStore, clientBoardOps } from "./board-store";
import { coreLayoutRemapper } from "./core-layout-remap";
import { cardKey } from "../../../shared/terminalColor";

test("committed layout import carries room references, pins and desk presentation to new IDs idempotently", async () => {
  const document = emptyBoardDocument();
  const oldRoom = "hc:room:r1",
    room = "hc:space:world-r1";
  const oldTab = `${oldRoom}:tab:b1`,
    tab = `${room}:tab:world-b1`;
  document.layout.room_pins[cardKey("core", oldRoom)] = { x: 3, y: 4 };
  document.layout.desk_pins[cardKey("core", oldTab)] = { cell: null, rank: 2 };
  document.layout.colors[cardKey("core", oldTab)] = "teal";
  document.strings.push({
    id: "s1",
    from: {
      anchor: {
        connection_id: "core",
        kind: "workspace",
        native_id: oldRoom,
        witness: ["t1"],
      },
    },
    to: {
      anchor: {
        connection_id: "core",
        kind: "tab",
        native_id: oldTab,
        witness: ["t1"],
      },
    },
  });
  const store = new BoardStore({ read: () => document, commit: () => {} });
  const op = {
    op: "core.layout.remap" as const,
    connection_id: "core",
    mappings: [
      { kind: "workspace" as const, from: oldRoom, to: room },
      { kind: "tab" as const, from: oldTab, to: tab },
    ],
  };
  expect(() => clientBoardOps([op])).toThrow("unknown operation");
  await store.patch([op]);
  const first = store.get();
  expect(first.layout.room_pins).toEqual({
    [cardKey("core", room)]: { x: 3, y: 4 },
  });
  expect(first.layout.desk_pins).toEqual({
    [cardKey("core", tab)]: { cell: null, rank: 2 },
  });
  expect(first.layout.colors).toEqual({ [cardKey("core", tab)]: "teal" });
  expect(first.strings[0]!.from).toEqual({
    anchor: {
      connection_id: "core",
      kind: "workspace",
      native_id: room,
      witness: ["t1"],
    },
  });
  await store.patch([op]);
  const second = store.get();
  expect({ ...second, revision: first.revision }).toEqual(first);
});

test("a retired migration generation cannot remap or publish Board references", async () => {
  const store = new BoardStore({ read: emptyBoardDocument, commit: () => {} });
  const published: number[] = [];
  const remap = coreLayoutRemapper({
    generation: () => 2,
    board: () => store,
    publish: (revision) => {
      published.push(revision);
    },
  });
  await expect(
    remap("core", 1, [
      { kind: "workspace", from: "hc:room:r1", to: "hc:space:shared" },
    ]),
  ).rejects.toThrow("retired");
  expect(published).toEqual([]);
  expect(store.get().revision).toBe(0);
});
