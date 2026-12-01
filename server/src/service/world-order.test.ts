import { expect, test } from "bun:test";
import { WorldCommandRefused, type WorldCommandInput } from "../world/commands";
import { createWorldOrder } from "./world-order";

/**
 * One synthetic Herdr TUI "alpha" at generation 1: rooms w1–w3, room w1's
 * tabs t1–t3, as Herdr lists them now and as World published them.
 */
function harness(
  options: { tabMove?: boolean; listed?: { rooms?: string[] } } = {},
) {
  const calls: [string, Record<string, unknown>][] = [];
  let current = true;
  const rooms = options.listed?.rooms ?? ["w1", "w2", "w3"];
  const tui = {
    call: async (method: string, params: Record<string, unknown>) => {
      calls.push([method, params]);
      if (method === "workspace.list")
        return {
          workspaces: rooms.map((workspace_id, index) => ({
            workspace_id,
            number: index + 1,
          })),
        };
      if (method === "tab.list")
        return {
          tabs: ["t1", "t2", "t3"].map((tab_id, index) => ({
            tab_id,
            workspace_id: "w1",
            number: index + 1,
          })),
          ...(options.tabMove === false ? { tab_move_supported: false } : {}),
        };
      return { type: "ok" };
    },
  };
  const board = {
    document: {
      revision: 7,
      layout: {
        room_pins: {
          "alpha:w1": { x: 1, y: 0 },
          "alpha:w2": { x: 2, y: 0 },
          "alpha:w3": { x: 3, y: 0 },
          "other:w1": { x: 9, y: 9 },
        },
      },
    },
    patches: [] as unknown[],
  };
  const published: number[] = [];
  const order = createWorldOrder({
    connectionManager: {
      has: (id: string) => id === "alpha",
      readyRuntimeLease: (id: string) =>
        id === "alpha"
          ? {
              connectionId: id,
              generation: 1,
              runtime: { tui },
              isCurrent: () => current,
            }
          : undefined,
    } as never,
    snapshots: {
      topology: (id: string, generation: number) =>
        id === "alpha" && generation === 1
          ? ({
              rooms: ["w1", "w2", "w3"].map((workspace_id, index) => ({
                workspace_id,
                number: index + 1,
              })),
              tabs: ["t1", "t2", "t3"].map((tab_id, index) => ({
                tab_id,
                workspace_id: "w1",
                number: index + 1,
              })),
            } as never)
          : null,
    },
    board: () => ({
      get: () => board.document as never,
      patch: async (ops) => {
        board.patches.push(...ops);
        return { ...board.document, revision: 8 } as never;
      },
    }),
    publishBoard: (revision) => void published.push(revision),
  });
  return {
    order,
    calls,
    board,
    published,
    reconnect: () => void (current = false),
  };
}

const host = { kind: "host", connection_id: "alpha", generation: 1 } as const;
const room = { ...host, kind: "room", room_id: "w1" } as const;
const command = (
  entity: WorldCommandInput["entity"],
  expected: string[],
  value: string[],
  options?: WorldCommandInput["options"],
): WorldCommandInput => ({
  id: "c",
  entity,
  field: "order",
  expected: JSON.stringify(expected),
  value: JSON.stringify(value),
  ...(options ? { options } : {}),
});

test("World's published order is the one a view compares with", () => {
  const { order } = harness();
  expect(order.ordered(host)).toBe('["w1","w2","w3"]');
  expect(order.ordered(room)).toBe('["t1","t2","t3"]');
  expect(order.ordered({ ...room, room_id: "w9" })).toBeUndefined();
  expect(order.ordered({ ...host, generation: 2 })).toBeInstanceOf(
    WorldCommandRefused,
  );
});

test("rooms move on their own host with Herdr's insert-before moves", async () => {
  const h = harness();
  await h.order.send(command(host, ["w1", "w2", "w3"], ["w3", "w1", "w2"]));
  expect(h.calls).toEqual([
    ["workspace.list", {}],
    ["workspace.move", { workspace_id: "w3", insert_index: 0 }],
  ]);
  // No Town spots asked to follow: the Board is untouched.
  expect(h.board.patches).toEqual([]);
});

test("a room step moves the rooms' Town spots with them in World's Board", async () => {
  const h = harness();
  await h.order.send(
    command(host, ["w1", "w2", "w3"], ["w2", "w1", "w3"], {
      spots_follow: true,
    }),
  );
  expect(h.board.patches).toEqual([
    {
      op: "room.place",
      connection_id: "alpha",
      spots: {
        "alpha:w1": { x: 2, y: 0 },
        "alpha:w2": { x: 1, y: 0 },
        "alpha:w3": { x: 3, y: 0 },
      },
    },
  ]);
  expect(h.published).toEqual([8]);
});

test("a room's desks move with tab.move", async () => {
  const h = harness();
  await h.order.send(command(room, ["t1", "t2", "t3"], ["t2", "t3", "t1"]));
  expect(h.calls).toEqual([
    ["tab.list", {}],
    ["tab.move", { tab_id: "t2", insert_index: 0 }],
    ["tab.move", { tab_id: "t3", insert_index: 1 }],
  ]);
});

test("Herdr's order changed since the view looked: refused, nothing moved", async () => {
  const h = harness({ listed: { rooms: ["w2", "w1", "w3"] } });
  await expect(
    h.order.send(command(host, ["w1", "w2", "w3"], ["w3", "w2", "w1"])),
  ).rejects.toThrow("The host's rooms changed since you looked");
  expect(h.calls.map(([method]) => method)).toEqual(["workspace.list"]);
});

test("Herdr's order not read: refused as unavailable, nothing moved", async () => {
  const h = harness();
  const order = createWorldOrder({
    connectionManager: {
      has: () => true,
      readyRuntimeLease: () => ({
        generation: 1,
        runtime: {
          tui: {
            call: async () => {
              throw new Error("socket closed");
            },
          },
        },
        isCurrent: () => true,
      }),
    } as never,
    snapshots: { topology: () => null },
    board: () => ({
      get: () => h.board.document as never,
      patch: () => ({}) as never,
    }),
    publishBoard: () => {},
  });
  const refusal = await order
    .send(command(room, ["t1", "t2"], ["t2", "t1"]))
    .catch((error: unknown) => error);
  expect(refusal).toBeInstanceOf(WorldCommandRefused);
  expect(refusal).toMatchObject({
    message: "Herdr did not list the room's desks: socket closed",
    result: { reason: "unavailable" },
  });
});

test("an old Herdr without tab.move is refused in plain words", async () => {
  const h = harness({ tabMove: false });
  await expect(
    h.order.send(command(room, ["t1", "t2", "t3"], ["t3", "t2", "t1"])),
  ).rejects.toThrow(
    "This host's Herdr cannot reorder tabs. Herdr 0.7.2 or later can.",
  );
  expect(h.calls.map(([method]) => method)).toEqual(["tab.list"]);
});

test("herdr-core, another generation or a reconnect is refused before a move", async () => {
  const h = harness();
  await expect(
    h.order.send(
      command({ ...host, connection_id: "core-a" }, ["a", "b"], ["b", "a"]),
    ),
  ).rejects.toThrow("herdr-core keeps no room or desk order");
  await expect(
    h.order.send(command({ ...host, generation: 2 }, ["w1"], ["w1"])),
  ).rejects.toThrow("The host reconnected");
  h.reconnect();
  await expect(
    h.order.send(command(host, ["w1", "w2", "w3"], ["w3", "w2", "w1"])),
  ).rejects.toThrow("The host reconnected");
  expect(h.calls.some(([method]) => method.endsWith(".move"))).toBe(false);
});

test("one order change per host at a time: each reads the order the last left", async () => {
  const h = harness();
  const listed: string[] = [];
  const first = h.order.send(
    command(host, ["w1", "w2", "w3"], ["w3", "w1", "w2"]),
  );
  const second = h.order
    .send(command(room, ["t1", "t2", "t3"], ["t3", "t1", "t2"]))
    .then(() => listed.push("second"));
  await first.then(() => listed.push("first"));
  await second;
  expect(listed).toEqual(["first", "second"]);
  expect(h.calls.map(([method]) => method)).toEqual([
    "workspace.list",
    "workspace.move",
    "tab.list",
    "tab.move",
  ]);
});
