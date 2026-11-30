import { describe, expect, test } from "bun:test";
import type { BoardDocumentStore, BoardOp } from "./board/boardDocument";
import { corePinsOf, coreTabPinOf, type CorePins } from "./corePins";
import type { WorldRuntimeConnection } from "./runtimeStore";
import { keepDeskPins } from "./deskPins";
import { saveDeskPinOrder } from "./useDeskPins";

// Synthetic hosts and terminals only.
const pane = (
  tab: string,
  terminal: string,
  extra: { agent?: string; favourite?: boolean } = {},
) => ({
  workspace_id: "w1",
  tab_id: tab,
  pane_id: terminal,
  terminal_id: terminal,
  runtime: "herdr-core",
  ...extra,
});

const core = (
  panes: ReturnType<typeof pane>[],
  extra: Partial<WorldRuntimeConnection> = {},
) =>
  ({
    connectionId: "box-core",
    runtime: "herdr-core",
    state: "ready",
    stale: false,
    generation: 3,
    snapshot: {
      workspaces: [{ workspace_id: "w1" }],
      tabs: [...new Set(panes.map((p) => p.tab_id))].map((tab_id) => ({
        workspace_id: "w1",
        tab_id,
      })),
      panes,
    },
    ...extra,
  }) as unknown as WorldRuntimeConnection;

const tui = {
  connectionId: "tui",
  state: "ready",
  stale: false,
  generation: 1,
  snapshot: {
    workspaces: [{ workspace_id: "w1" }],
    tabs: [{ workspace_id: "w1", tab_id: "t1" }],
    panes: [{ ...pane("t1", "p1", { agent: "claude" }), runtime: undefined }],
  },
} as unknown as WorldRuntimeConnection;

// Whether a core desk is pinned, and how pinning writes its label, is
// World's (server/src/service/world-pins.test.ts); this finds a core
// agent's desk for its peek.
describe("one pin for herdr-core agents", () => {
  test("a core desk is pinned while any of its terminals is; Herdr tabs have no runtime pin", () => {
    const pins = corePinsOf([
      tui,
      core([
        pane("t1", "a1", { agent: "claude", favourite: true }),
        pane("t1", "s1"),
        pane("t2", "a2", { agent: "codex" }),
      ]),
    ]);
    expect([...pins.keys()]).toEqual(["box-core:t1", "box-core:t2"]);
    expect(pins.get("box-core:t1")).toMatchObject({
      connectionId: "box-core",
      generation: 3,
      live: true,
      pinned: true,
    });
    expect(pins.get("box-core:t2")!.pinned).toBe(false);
    expect(coreTabPinOf(pins, "box-core", "s1")).toBe(pins.get("box-core:t1")!);
    expect(coreTabPinOf(pins, "tui", "p1")).toBeNull();
    // A stale host keeps its last pins for display, not to act on.
    const stale = corePinsOf([
      core([pane("t1", "a1", { favourite: true })], { stale: true }),
    ]);
    expect(stale.get("box-core:t1")).toMatchObject({
      live: false,
      pinned: true,
    });
  });
});

describe("a room's pinned order", () => {
  const boardStore = (desk_pins: Record<string, unknown>) => {
    const patches: BoardOp[][] = [];
    return {
      patches,
      store: {
        get: () => ({ document: { layout: { desk_pins } } }),
        patch: async (ops: BoardOp[]) => {
          patches.push(ops);
          return null;
        },
      } as unknown as BoardDocumentStore,
    };
  };
  test("a room's pinned order is World's own: a core desk gets a record for its place", async () => {
    const pins: CorePins = corePinsOf([
      core([pane("t1", "a1", { agent: "claude" })]),
    ]);
    const coreKey = [...pins.keys()][0]!;
    const { store, patches } = boardStore({});
    await saveDeskPinOrder([coreKey, "tui:t1"], store, pins);
    expect(patches).toEqual([
      [
        { op: "desk.rank", key: coreKey, rank: 0, create: true },
        { op: "desk.rank", key: "tui:t1", rank: 1 },
      ],
    ]);
  });
});

test("desk pins keep their identity until a desk or its saved place changes", () => {
  const last = { a: { cell: null }, b: { cell: null, rank: 0 } };
  expect(
    keepDeskPins(last, { a: { cell: null }, b: { cell: null, rank: 0 } }),
  ).toBe(last);
  const moved = { a: { cell: null, rank: 0 }, b: { cell: null, rank: 1 } };
  expect(keepDeskPins(last, moved)).toBe(moved);
});
