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
