import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { expect, test } from "bun:test";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { AgentActivityCache } from "./agent-activity-cache";
import { hostReader, readHostList } from "./host-read";
import type { RuntimeLease } from "./snapshot-types";

const activity = () =>
  new AgentActivityCache({ clock: { now: () => 0, monotonic: () => 0 } });
const lease = <Runtime>(runtime: Runtime): RuntimeLease<Runtime> => ({
  connectionId: "alpha",
  generation: 1,
  runtime,
  isCurrent: () => true,
});

/** A Windows TUI host: no local session or Git enrichment to stub. */
function tuiHost(
  call: (method: string, params: Record<string, unknown>) => Promise<unknown>,
) {
  return {
    remotePlatform: "windows",
    ...herdrRuntimeFixture({ call }),
    terminalBridge: {
      navigationMode: async () => "browser-local",
      tabMoveSupported: async () => true,
      endpointAvailability: () => ({ "terminal-a": { methods: ["attach"] } }),
    },
  } as unknown as LegacyConnectionRuntime;
}

const panes = [
  { pane_id: "p-1", tab_id: "t-split", terminal_id: "terminal-1" },
  { pane_id: "p-2", tab_id: "t-split", terminal_id: "terminal-2" },
  { pane_id: "p-3", tab_id: "t-single", terminal_id: "terminal-3" },
];
const layout = (tabId: string, width = 80) => ({
  workspace_id: "w-1",
  tab_id: tabId,
  area: { x: 0, y: 0, width, height: 24 },
  panes: panes
    .filter((pane) => pane.tab_id === tabId)
    .map((pane) => ({ pane_id: pane.pane_id })),
  splits: [],
});

test("a failed list waits for sibling reads before releasing its observation slot", async () => {
  const pending = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const connection = tuiHost(async (method) => {
    if (method === "pane.list") {
      entered.resolve();
      await pending.promise;
    }
    throw new Error(`synthetic ${method} failure`);
  });
  let settled = false;
  const reading = hostReader({ tui: () => true, activity: activity() })(
    lease(connection),
    null,
  ).then(
    () => {
      settled = true;
      return null;
    },
    (error: unknown) => {
      settled = true;
      return error;
    },
  );
  await entered.promise;
  expect(settled).toBeFalse();
  pending.resolve();
  expect(await reading).toEqual(new Error("synthetic workspace.list failure"));
  expect(settled).toBeTrue();
});

test("Windows agent lists never use local activity enrichment", async () => {
  const connection = {
    remotePlatform: "windows",
    ...herdrRuntimeFixture({
      async call() {
        return { agents: [{ pane_id: "synthetic-pane" }] };
      },
    }),
    agentSessions: {
      listWithActivity() {
        throw new Error("must not read local sessions");
      },
    },
  } as unknown as LegacyConnectionRuntime;
  expect(await readHostList(connection, "agent.list")).toEqual({
    agents: [{ pane_id: "synthetic-pane" }],
  });
});

test("a TUI host read carries navigation and the geometry of split and active tabs, reused until an event", async () => {
  const layoutReads: unknown[] = [];
  let width = 80;
  const connection = tuiHost(async (method, params) => {
    if (method === "workspace.list")
      return {
        workspaces: [
          { workspace_id: "w-1", active_tab_id: "t-single" },
          { workspace_id: "w-2" },
        ],
      };
    if (method === "tab.list")
      return {
        tabs: [
          { tab_id: "t-split", workspace_id: "w-1" },
          { tab_id: "t-single", workspace_id: "w-1" },
          { tab_id: "t-idle", workspace_id: "w-2" },
        ],
      };
    if (method === "pane.list")
      return {
        panes: [
          ...panes,
          { pane_id: "p-4", tab_id: "t-idle", terminal_id: "terminal-4" },
        ],
      };
    if (method === "agent.list") return { agents: [] };
    if (method === "pane.layout") {
      layoutReads.push(params.pane_id);
      const tabId = params.pane_id === "p-3" ? "t-single" : "t-split";
      return { layout: layout(tabId, width) };
    }
    throw new Error(`unexpected ${method}`);
  });
  const read = hostReader({ tui: () => true, activity: activity() });
  const first = await read(lease(connection), null);
  expect(first[4]).toEqual({
    navigation: {
      mode: "browser-local",
      tab_move_supported: true,
      endpoint_availability: { "terminal-a": { methods: ["attach"] } },
    },
    // The active tab first; a single-pane tab nobody shows is not read.
    layouts: [layout("t-single"), layout("t-split")],
  });
  expect(layoutReads).toEqual(["p-3", "p-1"]);
  // Only activity since: the same panes keep their geometry without a read.
  width = 120;
  const quiet = await read(lease(connection), first);
  expect(quiet[4]?.layouts).toEqual([layout("t-single"), layout("t-split")]);
  expect(layoutReads).toEqual(["p-3", "p-1"]);
  // After an event there is no previous read to reuse.
  const moved = await read(lease(connection), null);
  expect(moved[4]?.layouts).toEqual([
    layout("t-single", 120),
    layout("t-split", 120),
  ]);
  expect(layoutReads).toEqual(["p-3", "p-1", "p-3", "p-1"]);
});

test("a host with more split tabs than any old bound publishes geometry for every one", async () => {
  // 600 split tabs, 1,200 panes: within the tab and pane caps World admits.
  const many = Array.from({ length: 600 }, (_, tab) =>
    [0, 1].map((pane) => ({
      pane_id: `p-${tab}-${pane}`,
      tab_id: `t-${tab}`,
      terminal_id: `terminal-${tab}-${pane}`,
    })),
  ).flat();
  let reads = 0;
  const connection = tuiHost(async (method, params) => {
    if (method === "workspace.list")
      return { workspaces: [{ workspace_id: "w-1", active_tab_id: "t-599" }] };
    if (method === "tab.list")
      return {
        tabs: Array.from({ length: 600 }, (_, tab) => ({
          tab_id: `t-${tab}`,
          workspace_id: "w-1",
        })),
      };
    if (method === "pane.list") return { panes: many };
    if (method === "agent.list") return { agents: [] };
    reads++;
    const tabId = String(params.pane_id).replace(/^p-(\d+)-\d+$/, "t-$1");
    return {
      layout: {
        workspace_id: "w-1",
        tab_id: tabId,
        area: { x: 0, y: 0, width: 80, height: 24 },
        panes: many
          .filter((pane) => pane.tab_id === tabId)
          .map((pane) => ({ pane_id: pane.pane_id })),
        splits: [],
      },
    };
  });
  const read = hostReader({ tui: () => true, activity: activity() });
  const tabsOf = (raw: Awaited<ReturnType<typeof read>>) =>
    new Set((raw[4]?.layouts ?? []).map((each) => String(each.tab_id)));
  const first = await read(lease(connection), null);
  expect(tabsOf(first).size).toBe(600);
  expect(first[4]?.layouts?.[0]?.tab_id).toBe("t-599");
  expect(reads).toBe(600);
  // The repeated read reuses all 600 without another geometry read.
  const again = await read(lease(connection), first);
  expect(tabsOf(again).size).toBe(600);
  expect(reads).toBe(600);
});

test("a layout that answers for another tab is left out", async () => {
  const connection = tuiHost(async (method) => {
    if (method === "workspace.list") return { workspaces: [] };
    if (method === "tab.list") return { tabs: [] };
    if (method === "pane.list") return { panes };
    if (method === "agent.list") return { agents: [] };
    return { layout: layout("t-other") };
  });
  const raw = await hostReader({ tui: () => true, activity: activity() })(
    lease(connection),
    null,
  );
  expect(raw[4]?.layouts).toEqual([]);
});

test("other runtimes are read with their four lists", async () => {
  const methods: string[] = [];
  const connection = tuiHost(async (method) => {
    methods.push(method);
    return {};
  });
  const raw = await hostReader({ tui: () => false, activity: activity() })(
    lease(connection),
    null,
  );
  expect(raw).toHaveLength(4);
  expect(methods.sort()).toEqual([
    "agent.list",
    "pane.list",
    "tab.list",
    "workspace.list",
  ]);
});

test("receipt timestamps refresh on a new source read even when native status is unchanged", async () => {
  const session = {
    source: "runtime",
    agent: "synthetic",
    kind: "id",
    value: "example",
  };
  const pane = {
    pane_id: "p",
    terminal_id: "terminal",
    workspace_id: "w",
    tab_id: "t",
    agent: "synthetic",
    agent_session: session,
  };
  let ended = "2026-01-01T00:00:00Z";
  const connection = {
    ...tuiHost(async (method) => {
      if (method === "workspace.list")
        return { workspaces: [{ workspace_id: "w" }] };
      if (method === "tab.list")
        return { tabs: [{ tab_id: "t", workspace_id: "w" }] };
      if (method === "pane.list") return { panes: [pane] };
      if (method === "agent.list") return { agents: [] };
      if (method === "pane.get") return { pane };
      throw new Error(`unexpected ${method}`);
    }),
    agentSessions: {
      readTurn: async (params: Record<string, unknown>) => {
        expect(params.metadata_only).toBe(true);
        return {
          turn: {
            started_at: null,
            ended_at: ended,
            ask: "PRIVATE-RECEIPT-TEXT",
            report: "PRIVATE-RECEIPT-TEXT",
          },
        };
      },
    },
  } as unknown as LegacyConnectionRuntime;
  const reader = hostReader({ tui: () => true, activity: activity() });
  const first = await reader(lease(connection), null);
  ended = "2026-01-01T00:01:00Z";
  const next = await reader(lease(connection), first);
  expect(
    (next[2] as { panes: { desk_receipt: unknown }[] }).panes[0]!.desk_receipt,
  ).toEqual({ started_at: null, ended_at: ended });
  expect(JSON.stringify(next[2])).not.toContain("PRIVATE-RECEIPT-TEXT");
});

test("a moved agent's desk is read without waiting for any transcript, and keeps its turn times", async () => {
  const pane = {
    pane_id: "p",
    terminal_id: "terminal",
    workspace_id: "debug",
    tab_id: "debug:t",
    agent: "synthetic",
    agent_session: {
      source: "runtime",
      agent: "synthetic",
      kind: "id",
      value: "example",
    },
  };
  let turn: Promise<unknown> = Promise.resolve({
    turn: { started_at: null, ended_at: "2026-01-01T00:00:00Z" },
  });
  const connection = {
    ...tuiHost(async (method) => {
      if (method === "workspace.list")
        return { workspaces: [{ workspace_id: pane.workspace_id }] };
      if (method === "tab.list")
        return {
          tabs: [{ tab_id: pane.tab_id, workspace_id: pane.workspace_id }],
        };
      if (method === "pane.list") return { panes: [{ ...pane }] };
      if (method === "agent.list") return { agents: [] };
      if (method === "pane.get") return { pane: { ...pane } };
      throw new Error(`unexpected ${method}`);
    }),
    agentSessions: { readTurn: () => turn },
  } as unknown as LegacyConnectionRuntime;
  const due = new Set<() => void>();
  const waiting = Promise.withResolvers<void>();
  let slow = false;
  const late: string[] = [];
  const reader = hostReader({
    tui: () => true,
    activity: activity(),
    scheduler: {
      schedule(run) {
        due.add(run);
        if (slow) waiting.resolve();
        return { cancel: () => void due.delete(run) };
      },
    },
    late: (id) => late.push(id),
  });
  const first = await reader(lease(connection), null);
  // The desk moves: a new pane in another room, and its transcript is slow.
  Object.assign(pane, {
    pane_id: "p-2",
    workspace_id: "controls",
    tab_id: "controls:t",
  });
  const gate = Promise.withResolvers<unknown>();
  turn = gate.promise;
  slow = true;
  const reading = reader(lease(connection), first);
  await waiting.promise;
  for (const run of due) run();
  const [moved] = ((await reading)[2] as { panes: unknown[] }).panes;
  expect(moved).toMatchObject({
    pane_id: "p-2",
    workspace_id: "controls",
    desk_receipt: { ended_at: "2026-01-01T00:00:00Z" },
  });
  expect(late).toEqual([]);
});
