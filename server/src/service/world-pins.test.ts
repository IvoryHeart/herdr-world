import { describe, expect, test } from "bun:test";
import type { BoardDocument, BoardOp } from "../world/board-store";
import { WorldCommandRefused, type WorldCommandInput } from "../world/commands";
import {
  parseWorldPins,
  publishedPins,
  type PinsConnection,
} from "../../../shared/worldPins";
import { createWorldPins, savedDeskPins } from "./world-pins";

// Synthetic hosts, rooms and terminals only.
type Row = Record<string, unknown>;
const pane = (
  tab: string,
  terminal: string,
  extra: { agent?: string; favourite?: boolean } = {},
): Row => ({
  workspace_id: "w1",
  tab_id: tab,
  pane_id: terminal,
  terminal_id: terminal,
  ...extra,
});
const tabsOf = (panes: readonly Row[]) =>
  [...new Set(panes.map((row) => row.tab_id))].map((tab_id) => ({
    workspace_id: "w1",
    tab_id,
  }));
const view = (
  connection_id: string,
  panes: Row[],
  runtime?: "herdr-core",
): PinsConnection => ({
  connection_id,
  ...(runtime ? { runtime } : {}),
  snapshot: {
    workspaces: [{ workspace_id: "w1" }],
    tabs: tabsOf(panes),
    panes,
  },
});

describe("the pins World publishes", () => {
  test("a core tab is pinned while any terminal's label is; a Herdr tab and every room by World's own store", () => {
    const pins = publishedPins(
      [
        view(
          "box-core",
          [
            pane("t1", "a1", { agent: "claude" }),
            pane("t1", "s1", { favourite: true }),
            pane("t2", "a2", { agent: "codex" }),
          ],
          "herdr-core",
        ),
        view("tui", [pane("t1", "p1"), pane("t2", "p2")]),
      ],
      {
        // A saved pin never pins a core tab: its label does.
        "box-core:t2": { rank: 0 },
        // The rank of a pinned core desk is World's.
        "box-core:t1": { rank: 3 },
        "tui:t2": { rank: 1 },
        "tui:w1": {},
        "box-core:w1": {},
        "tui:gone": {},
      },
    );
    expect(pins).toEqual({
      tabs: {
        "box-core:t1": { rank: 3 },
        "tui:t2": { rank: 1 },
      },
      rooms: ["box-core:w1", "tui:w1"],
    });
  });

  test("two views of one endpoint show the pin kept under its anchor", () => {
    const anchors = new Map([["tui-default", "tui-profile"]]);
    const pins = publishedPins(
      [
        view("tui-default", [pane("t1", "p1")]),
        view("tui-profile", [pane("t1", "p1")]),
      ],
      { "tui-profile:t1": { rank: 0 }, "tui-profile:w1": {} },
      anchors,
    );
    expect(pins).toEqual({
      tabs: { "tui-default:t1": { rank: 0 }, "tui-profile:t1": { rank: 0 } },
      rooms: ["tui-default:w1", "tui-profile:w1"],
    });
  });

  test("a browser reads only well-formed, bounded pins", () => {
    expect(parseWorldPins(null)).toBeNull();
    expect(parseWorldPins({ tabs: [], rooms: [] })).toBeNull();
    expect(parseWorldPins({ tabs: {}, rooms: {} })).toBeNull();
    expect(
      parseWorldPins({
        tabs: { a: { rank: 2 }, b: { rank: "x" }, c: null },
        rooms: ["r", 3, ""],
      }),
    ).toEqual({
      tabs: { a: { rank: 2 }, b: { rank: null }, c: { rank: null } },
      rooms: ["r"],
    });
    const many = Object.fromEntries(
      Array.from({ length: 5000 }, (_, n) => [`k${n}`, { rank: n }]),
    );
    expect(
      Object.keys(parseWorldPins({ tabs: many, rooms: [] })!.tabs),
    ).toHaveLength(4096);
  });
});

/** World's pin writer over a fake Board document and a fake core runtime. */
function harness(options: {
  panes: Row[];
  core?: boolean;
  saved?: Record<string, { cell: null; rank?: number }>;
  anchors?: Map<string, string>;
  generation?: number;
}) {
  let panes = options.panes;
  let pins = { ...options.saved };
  const patches: BoardOp[][] = [];
  const labels: Array<{ terminal: string; want: boolean }> = [];
  const document = () =>
    ({ revision: patches.length, layout: { desk_pins: pins } }) as never;
  const board = {
    get: (): BoardDocument => document(),
    patch: async (ops: BoardOp[]) => {
      patches.push(ops);
      pins = { ...pins };
      for (const op of ops)
        if (op.op === "desk.pin") pins[op.key] = { cell: null };
        else if (op.op === "desk.unpin") delete pins[op.key];
      return document();
    },
  };
  const published: number[] = [];
  const runtime = {
    core: {
      actionable: true,
      epoch: { coreId: "core-a", pid: 10, startedMs: 1 },
      terminal: () => ({ state: "live", pid: 20, remote: false }),
      occupancy: () => 1,
    },
    shareLabel: async (
      fence: { occupant: { address: string } | null },
      decide: (record: unknown) => unknown,
    ) => {
      const terminal = fence.occupant!.address;
      const record = panes.find((row) => row.terminal_id === terminal);
      const want = (
        decide({
          address: terminal,
          state: "live",
          labels: record?.favourite ? { "herdr.pinned": "1" } : {},
        }) as Record<string, string> | null
      )?.["herdr.pinned"];
      if (want === undefined) return "unchanged";
      labels.push({ terminal, want: want === "1" });
      panes = panes.map((row) =>
        row.terminal_id === terminal
          ? { ...row, favourite: want === "1" }
          : row,
      );
      return "written";
    },
  };
  const id = options.core ? "box-core" : "tui";
  const pinsPort = createWorldPins({
    core: () =>
      ({
        manager: {
          readyRuntimeLease: (connectionId: string) =>
            connectionId === "box-core"
              ? {
                  connectionId,
                  generation: 3,
                  runtime,
                  isCurrent: () => true,
                }
              : null,
        },
      }) as never,
    snapshots: {
      topology: (connectionId: string) =>
        ({
          rooms: [{ workspace_id: "w1" }],
          tabs: tabsOf(panes),
          panes,
          connection_id: connectionId,
        }) as never,
    },
    board: () => board,
    publishBoard: (revision) => published.push(revision),
    anchors: () => options.anchors ?? new Map(),
    isCore: (connectionId) => connectionId === "box-core",
  });
  const command = (
    entity: { kind: "tab"; tab_id: string } | { kind: "room"; room_id: string },
    value: boolean,
    connection_id = id,
  ): WorldCommandInput =>
    ({
      id: "c1",
      entity: {
        ...entity,
        connection_id,
        generation: options.generation ?? 3,
      },
      field: "pinned",
      expected: String(!value),
      value: String(value),
    }) as never;
  return {
    pins: pinsPort,
    command,
    patches,
    labels,
    published,
    saved: () => pins,
    panes: () => panes,
  };
}

describe("a pin through World", () => {
  test("pinning a core desk writes its agents' label (its terminals' without agents); unpinning clears every terminal", async () => {
    const mixed = harness({
      core: true,
      panes: [
        pane("t1", "a1", { agent: "claude" }),
        pane("t1", "s1"),
        pane("t1", "a2", { agent: "codex", favourite: true }),
      ],
    });
    expect(
      await mixed.pins.send(mixed.command({ kind: "tab", tab_id: "t1" }, true)),
    ).toBeUndefined();
    // Settled by the next read, not stored: no World-only pin is saved.
    expect(mixed.labels).toEqual([{ terminal: "a1", want: true }]);
    expect(mixed.patches).toEqual([]);

    const shells = harness({
      core: true,
      panes: [pane("t1", "s1"), pane("t1", "s2")],
    });
    await shells.pins.send(shells.command({ kind: "tab", tab_id: "t1" }, true));
    expect(shells.labels.map((each) => each.terminal)).toEqual(["s1", "s2"]);

    const app = harness({
      core: true,
      panes: [
        pane("t1", "a1", { agent: "claude" }),
        pane("t1", "s1", { favourite: true }),
      ],
      saved: { "box-core:t1": { cell: null, rank: 2 } },
    });
    await app.pins.send(app.command({ kind: "tab", tab_id: "t1" }, false));
    expect(app.labels).toEqual([{ terminal: "s1", want: false }]);
    // Its place among the pinned desks goes with it.
    expect(app.patches).toEqual([[{ op: "desk.unpin", key: "box-core:t1" }]]);
  });

  test("a core pin is sent only on the command's own connection and generation", async () => {
    const stale = harness({
      core: true,
      generation: 2,
      panes: [pane("t1", "a1", { agent: "claude" })],
    });
    await expect(
      stale.pins.send(stale.command({ kind: "tab", tab_id: "t1" }, true)),
    ).rejects.toBeInstanceOf(WorldCommandRefused);
    expect(stale.labels).toEqual([]);
    expect(stale.patches).toEqual([]);
  });

  // Every combination of labels and wishes, as the core tab rule allows.
  test("every observation: the desk ends pinned exactly as asked", async () => {
    for (const labels of [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ])
      for (const want of [true, false]) {
        const h = harness({
          core: true,
          panes: [
            pane("t1", "a1", { agent: "claude", favourite: labels[0] }),
            pane("t1", "s1", { favourite: labels[1] }),
          ],
        });
        expect(
          h.pins.pinned({
            kind: "tab",
            connection_id: "box-core",
            generation: 3,
            tab_id: "t1",
          }),
        ).toBe(String(labels.some(Boolean)));
        await h.pins.send(h.command({ kind: "tab", tab_id: "t1" }, want));
        const after = h.panes().some((row) => row.favourite === true);
        expect(after, JSON.stringify({ labels, want })).toBe(want);
        expect(
          h.pins.observedPin(
            {
              kind: "tab",
              connection_id: "box-core",
              generation: 3,
              tab_id: "t1",
            },
            { tabs: tabsOf(h.panes()), panes: h.panes() } as never,
          ),
        ).toBe(String(want));
      }
  });

  test("a Herdr tab's and a room's pin are World's own: stored under the endpoint's anchor", async () => {
    const anchors = new Map([["tui", "tui-profile"]]);
    const h = harness({ panes: [pane("t1", "p1")], anchors });
    expect(
      await h.pins.send(h.command({ kind: "tab", tab_id: "t1" }, true)),
    ).toBe("stored");
    expect(
      await h.pins.send(h.command({ kind: "room", room_id: "w1" }, true)),
    ).toBe("stored");
    expect(h.patches).toEqual([
      [{ op: "desk.pin", key: "tui-profile:t1", cell: null }],
      [{ op: "desk.pin", key: "tui-profile:w1", cell: null }],
    ]);
    expect(h.published).toEqual([1, 2]);
    expect(
      h.pins.pinned({
        kind: "tab",
        connection_id: "tui",
        generation: 3,
        tab_id: "t1",
      }),
    ).toBe("true");
    // Pinned again: nothing to change.
    await h.pins.send(h.command({ kind: "tab", tab_id: "t1" }, true));
    expect(h.patches).toHaveLength(2);
    // Unpinning also clears an older pin saved under the view itself.
    h.patches.length = 0;
    await h.pins.send(h.command({ kind: "room", room_id: "w1" }, false));
    expect(h.saved()["tui-profile:w1"]).toBeUndefined();
    const own = harness({
      panes: [pane("t1", "p1")],
      anchors,
      saved: { "tui:t1": { cell: null }, "tui-profile:t1": { cell: null } },
    });
    await own.pins.send(own.command({ kind: "tab", tab_id: "t1" }, false));
    expect(own.patches).toEqual([
      [
        { op: "desk.unpin", key: "tui-profile:t1" },
        { op: "desk.unpin", key: "tui:t1" },
      ],
    ]);
    expect(own.saved()).toEqual({});
  });

  test("a tab or room World has not read is refused", async () => {
    const h = harness({ panes: [pane("t1", "p1")] });
    await expect(
      h.pins.send(h.command({ kind: "tab", tab_id: "gone" }, true)),
    ).rejects.toBeInstanceOf(WorldCommandRefused);
    expect(
      h.pins.pinned({
        kind: "room",
        connection_id: "tui",
        generation: 3,
        room_id: "gone",
      }),
    ).toBeUndefined();
    expect(h.patches).toEqual([]);
  });
});

test("World republishes only when its saved pins change", async () => {
  let document = { layout: { desk_pins: {} as Record<string, unknown> } };
  const saved = savedDeskPins(() => ({ get: () => document as never }));
  expect(saved.saved()).toEqual({});
  expect(saved.refresh()).toBe(false);
  document = { layout: { desk_pins: { "tui:t1": { cell: null } } } };
  expect(saved.refresh()).toBe(true);
  expect(saved.saved() as Record<string, unknown>).toEqual({
    "tui:t1": { cell: null },
  });
  expect(saved.refresh()).toBe(false);
});
