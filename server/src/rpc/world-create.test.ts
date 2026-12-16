import { afterEach, expect, test } from "bun:test";
import { coreWorld } from "../herdr-core/testing/core-world";
import type { CoreHost } from "../herdr-core/host";
import type { BridgeRpcContext } from "./context";
import {
  createdIds,
  createSummary,
  handleWorldCreate,
  numberedTab,
} from "./world-create";

/**
 * world.create (world-one-object 11.2): one creation route for every view.
 * The service makes the room or tab on the named connection's own runtime,
 * herdr-core or Herdr, never another; the reply names what it made on that
 * connection and generation, and the outcome is one history entry.
 */

type World = Awaited<ReturnType<typeof coreWorld>>;
const worlds: World[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});

const host: CoreHost = {
  windows: false,
  run: async () => ({ code: 0, stdout: "/bin/sh\n" }),
};

/**
 * A Herdr TUI connection `alpha` at generation 3 recording its calls. Like the
 * real client, a call runs its pre-dispatch check once its socket opens
 * (`opening` runs first, as anything else may while the socket opens) and is
 * recorded only if that check lets it through.
 */
function tuiRegistry(
  answer: (method: string, params: Record<string, unknown>) => unknown,
  opening: (method: string) => void = () => {},
) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const manual: string[] = [];
  const events: string[] = [];
  const registry = {
    defaultId: () => "alpha",
    has: (id: string) => id === "alpha",
    readyRuntimeLease: (id: string) =>
      id === "alpha"
        ? {
            connectionId: "alpha",
            generation: 3,
            isCurrent: () => true,
            runtime: {
              tui: {
                call: async (
                  method: string,
                  params: Record<string, unknown>,
                  _timeout?: number,
                  beforeSend?: () => void,
                ) => {
                  opening(method);
                  beforeSend?.();
                  calls.push({ method, params });
                  events.push(`call ${method}`);
                  const result = answer(method, params);
                  events.push(`ack ${method}`);
                  return result;
                },
              },
              tabAutoRenamer: {
                markManualRename: (tabId: string) => manual.push(tabId),
              },
              sshHost: () => undefined,
            },
          }
        : null,
  };
  return { registry, calls, manual, events };
}

async function create(
  params: Record<string, unknown>,
  options: {
    w?: World;
    tui?: ReturnType<typeof tuiRegistry>;
    requestIsCurrent?: () => boolean;
  } = {},
) {
  const replies: Record<string, unknown>[] = [];
  const errors: string[] = [];
  const invalidated: string[] = [];
  const history: { command: string; summary: string; connection_id: string }[] =
    [];
  const tui = options.tui ?? tuiRegistry(() => ({}));
  await handleWorldCreate({
    id: "1",
    method: "world.create",
    params,
    requestIsCurrent: options.requestIsCurrent ?? (() => true),
    sendReply: (message: Record<string, unknown>) => {
      replies.push(message);
      return true;
    },
    sendError: (_context: string, error: unknown) => {
      errors.push(error instanceof Error ? error.message : String(error));
    },
    services: {
      connectionManager: tui.registry,
      coreControl: options.w
        ? {
            manager: options.w.core.manager,
            topology: options.w.topology,
            host: () => host,
            // Not a shared container: no token is asked for.
            sharedHost: () => false,
            sharedRunToken: () => undefined,
            hostRuntime: () => ({}),
          }
        : undefined,
      profiles: () => ({ profile: () => null }),
      publishWorldInvalidation: (id: string, generation: number) => {
        invalidated.push(`${id} ${generation}`);
        tui.events.push("fence");
      },
      logger: { warn: () => {} },
      worldCli: {
        recordRuntimeChange: async (entry: (typeof history)[number]) => {
          history.push(entry);
          return `c${history.length}`;
        },
      },
    },
  } as unknown as BridgeRpcContext);
  return {
    reply: replies[0]?.result as Record<string, unknown> | undefined,
    error: errors[0],
    history,
    invalidated,
  };
}

test("a core room and a core tab are made on that core, each one history entry", async () => {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const generation = w.lease().generation;
  const room = await create(
    {
      connection_id: "box",
      connection_generation: generation,
      kind: "room",
      label: "Plans",
    },
    { w },
  );
  expect(room.error).toBeUndefined();
  const workspaceId = String(room.reply?.workspace_id);
  expect(room.reply?.created).toEqual({
    connection_id: "box",
    connection_generation: generation,
    workspace_id: workspaceId,
  });
  expect(room.history).toEqual([
    {
      command: "room create",
      connection_id: "box",
      summary: "Created room “Plans”",
    },
  ]);
  // A core tab is a plain shell in that room: the reply names its terminal.
  const tab = await create(
    {
      connection_id: "box",
      connection_generation: generation,
      kind: "tab",
      workspace_id: "hc:unplaced",
    },
    { w },
  );
  expect(tab.error).toBeUndefined();
  const created = tab.reply?.created as Record<string, unknown>;
  expect(created).toMatchObject({
    connection_id: "box",
    connection_generation: generation,
  });
  expect(typeof created.terminal_id).toBe("string");
  expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(true);
  expect(tab.history).toEqual([
    { command: "tab create", connection_id: "box", summary: "Created a tab" },
  ]);
});

test("a Herdr tab is made on that connection, named for its number, and fences the next read", async () => {
  const tui = tuiRegistry((method) =>
    method === "tab.create"
      ? {
          type: "tab_created",
          tab: { tab_id: "w1:t4", workspace_id: "w1", number: 4 },
          root_pane: {
            pane_id: "w1:p9",
            tab_id: "w1:t4",
            workspace_id: "w1",
            terminal_id: "term-9",
          },
        }
      : {},
  );
  const result = await create(
    {
      connection_id: "alpha",
      connection_generation: 3,
      kind: "tab",
      workspace_id: "w1",
      numbered_label: true,
    },
    { tui },
  );
  expect(result.error).toBeUndefined();
  expect(tui.calls).toEqual([
    { method: "tab.create", params: { workspace_id: "w1", focus: true } },
    { method: "tab.rename", params: { tab_id: "w1:t4", label: "Tab 4" } },
  ]);
  expect(tui.manual).toEqual(["w1:t4"]);
  // Each write is fenced after its acknowledgement, the naming last: no read
  // begun before the rename was acknowledged publishes the unnamed label.
  expect(tui.events).toEqual([
    "call tab.create",
    "ack tab.create",
    "fence",
    "call tab.rename",
    "ack tab.rename",
    "fence",
  ]);
  expect(result.invalidated).toEqual(["alpha 3", "alpha 3"]);
  expect(result.reply?.created).toEqual({
    connection_id: "alpha",
    connection_generation: 3,
    workspace_id: "w1",
    tab_id: "w1:t4",
    pane_id: "w1:p9",
    terminal_id: "term-9",
  });
  expect(result.reply?.naming_failed).toBeUndefined();
  expect(result.history).toEqual([
    { command: "tab create", connection_id: "alpha", summary: "Created a tab" },
  ]);
});

test("a failed naming keeps the created tab and says so", async () => {
  const tui = tuiRegistry((method) => {
    if (method === "tab.rename") throw new Error("Synthetic rename failure");
    return { type: "tab_created", tab: { tab_id: "w1:t2", number: 2 } };
  });
  const result = await create(
    {
      connection_id: "alpha",
      connection_generation: 3,
      kind: "tab",
      workspace_id: "w1",
      label: "Notes",
      focus: false,
      numbered_label: true,
    },
    { tui },
  );
  expect(tui.calls[0]).toEqual({
    method: "tab.create",
    params: { workspace_id: "w1", label: "Notes", focus: false },
  });
  expect(result.reply?.naming_failed).toBe("Synthetic rename failure");
  expect(result.history.map((entry) => entry.summary)).toEqual([
    "Created tab “Notes”",
  ]);
});

test("authority revoked while the rename's socket opens keeps the tab, sends no rename and says so", async () => {
  let current = true;
  const tui = tuiRegistry(
    (method) =>
      method === "tab.create"
        ? { type: "tab_created", tab: { tab_id: "w1:t3", number: 3 } }
        : {},
    (method) => {
      if (method === "tab.rename") current = false;
    },
  );
  const result = await create(
    {
      connection_id: "alpha",
      connection_generation: 3,
      kind: "tab",
      workspace_id: "w1",
      numbered_label: true,
    },
    { tui, requestIsCurrent: () => current },
  );
  expect(tui.calls.map((call) => call.method)).toEqual(["tab.create"]);
  expect(result.error).toBeUndefined();
  expect(result.reply?.created).toMatchObject({ tab_id: "w1:t3" });
  expect(result.reply?.naming_failed).toBe(
    "Creation connection changed. Reconnect and retry.",
  );
  // The refused naming still settles behind a fence.
  expect(tui.events).toEqual([
    "call tab.create",
    "ack tab.create",
    "fence",
    "fence",
  ]);
});

test("a Herdr room's failure is one history entry", async () => {
  const tui = tuiRegistry(() => {
    throw new Error("Synthetic refusal");
  });
  const result = await create(
    {
      connection_id: "alpha",
      connection_generation: 3,
      kind: "room",
      label: "Ops",
    },
    { tui },
  );
  expect(tui.calls).toEqual([
    { method: "workspace.create", params: { label: "Ops", focus: true } },
  ]);
  expect(result.error).toBe("Synthetic refusal");
  expect(result.invalidated).toEqual([]);
  expect(result.history).toEqual([
    {
      command: "room create",
      connection_id: "alpha",
      summary: "Creating room “Ops” failed: Synthetic refusal",
    },
  ]);
});

test("a changed generation or an unknown host is refused, nothing made or recorded", async () => {
  const tui = tuiRegistry(() => ({}));
  const stale = await create(
    {
      connection_id: "alpha",
      connection_generation: 4,
      kind: "tab",
      workspace_id: "w1",
    },
    { tui },
  );
  expect(stale.error).toContain("generation changed");
  const unknown = await create(
    { connection_id: "elsewhere", connection_generation: 1, kind: "room" },
    { tui },
  );
  expect(unknown.error).toContain("unknown connection");
  expect(tui.calls).toEqual([]);
  expect([...stale.history, ...unknown.history]).toEqual([]);
});

test("a core host's changed generation is refused before anything is made", async () => {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const result = await create(
    {
      connection_id: "box",
      connection_generation: w.lease().generation + 1,
      kind: "room",
      label: "Late",
    },
    { w },
  );
  expect(result.error).toContain("reconnected");
  expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(false);
});

test("the IDs a runtime's reply names, the number that names a tab and the history line", () => {
  expect(
    createdIds({
      root_pane: { pane_id: "p", tab_id: "t", workspace_id: "w" },
      tab: { tab_id: "other" },
    }),
  ).toEqual({ pane_id: "p", tab_id: "t", workspace_id: "w" });
  expect(createdIds({ workspace: { workspace_id: "w2" } })).toEqual({
    workspace_id: "w2",
  });
  expect(createdIds({ status: "started", terminal_id: "t9" })).toEqual({
    terminal_id: "t9",
  });
  expect(createdIds(null)).toEqual({});
  // Moved from the browser store: Herdr's authoritative created-tab number.
  expect(
    numberedTab({
      type: "tab_created",
      tab: { tab_id: "w1:t7", number: 7, label: "7" },
    }),
  ).toEqual({ tabId: "w1:t7", label: "Tab 7" });
  expect(numberedTab(null)).toBeNull();
  expect(
    numberedTab({ type: "tab_info", tab: { tab_id: "w1:t2", number: 2 } }),
  ).toBeNull();
  expect(
    numberedTab({ type: "tab_created", tab: { tab_id: "w1:t2" } }),
  ).toBeNull();
  expect(
    numberedTab({ type: "tab_created", tab: { tab_id: "w1:t2", number: 0 } }),
  ).toBeNull();
  expect(createSummary("room", {})).toBe("Created a room");
  expect(createSummary("tab", { label: " Logs " })).toBe("Created tab “Logs”");
  expect(createSummary("room", { label: "Ops" }, "x".repeat(300))).toBe(
    `Creating room “Ops” failed: ${"x".repeat(200)}`,
  );
});
