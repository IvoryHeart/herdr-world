import { expect, test } from "bun:test";
import type { BinState } from "../../../shared/bin";
import { WorldBinStore } from "../../../web/src/world/bin/binStore";
import { WorldBinRegistry } from "../world/bin";
import type { BinLease } from "../world/bin-close";
import { handleBinRpc } from "./bin";
import type { BridgeRpcContext } from "./context";

function fixture() {
  const host = {
    generation: 3,
    current: true,
    pane: {
      pane_id: "p1",
      tab_id: "t1",
      terminal_id: "term-1",
      workspace_id: "w1",
    },
    /** Other panes of the workspace. */
    others: [] as Record<string, string>[],
    reads: 0,
    /** World's published pins, by tab; an unread tab is absent. */
    pinned: new Map([["t1", false]]),
  };
  const registry = new WorldBinRegistry({
    epoch: "run",
    clock: { now: () => 0, monotonic: () => 0 },
    scheduler: { schedule: () => ({ cancel() {} }) },
    commit: async () => {},
    publish: () => {},
  });
  const lease = (id: string): BinLease | null =>
    id === "studio" && host.current
      ? {
          connectionId: "studio",
          generation: host.generation,
          isCurrent: () => host.current,
          call: async () => {
            host.reads += 1;
            return { panes: [host.pane, ...host.others] };
          },
        }
      : null;
  const replies: unknown[] = [];
  const errors: string[] = [];
  const rpc = (method: string, params: Record<string, unknown> = {}) =>
    handleBinRpc({
      id: "request",
      method,
      params,
      // The page's socket, as the listener opened it (browser-device.ts).
      ws: {
        data: {
          sessionToken: null,
          device: "Android phone, Chrome",
          client: "c7",
        },
      },
      sendReply: (reply: Record<string, unknown>) => {
        replies.push(reply.result);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        errors.push(error instanceof Error ? error.message : String(error));
      },
      services: {
        bin: {
          registry,
          lease,
          tabPlace: (id: string, tab: string) => {
            const pinned = id === "studio" ? host.pinned.get(tab) : undefined;
            return pinned === undefined
              ? undefined
              : { pinned, room: "Studio room" };
          },
        },
      },
    } as unknown as BridgeRpcContext);
  const add = (extra: Record<string, unknown> = {}) =>
    rpc("world.bin.add", {
      connection_id: "studio",
      connection_generation: 3,
      workspace_id: "w1",
      tab_id: "t1",
      pane_id: "p1",
      terminal_id: "term-1",
      label: "Example agent",
      view: "town",
      ...extra,
    });
  return { host, registry, replies, errors, rpc, add };
}

test("adding stages the agent only while its pane holds the same terminal", async () => {
  const f = fixture();
  await f.add();
  expect(f.errors).toEqual([]);
  expect((f.replies[0] as BinState).entries[0]).toMatchObject({
    pane_id: "p1",
    label: "Example agent",
    view: "town",
    riding: false,
    preserve_tab: false,
  });
});

test("each agent's drop stop reaches the browser's bin through add and list replies", async () => {
  // Two agents of one room dropped on different Town stops, through this
  // handler and the browser's bin store over a JSON wire: each keeps its own.
  const f = fixture();
  f.host.others = [
    { pane_id: "p2", tab_id: "t1", terminal_id: "term-2", workspace_id: "w1" },
  ];
  const wire = (value: unknown) => JSON.parse(JSON.stringify(value ?? {}));
  const store = new WorldBinStore({
    call: async (method, params) => {
      const replies = f.replies.length;
      await f.rpc(method, wire(params));
      if (f.replies.length === replies) throw new Error(f.errors.join("; "));
      return wire(f.replies[f.replies.length - 1]);
    },
    onControl: () => () => {},
    onStatus: () => () => {},
  });
  const east = { building: "host-a", corner: "top-right" } as const;
  const west = { building: "host-b", corner: "bottom-left" } as const;
  const agent = (pane: string, stop: typeof east | typeof west) => ({
    connection_id: "studio",
    connection_generation: 3,
    workspace_id: "w1",
    tab_id: "t1",
    pane_id: pane,
    terminal_id: pane === "p1" ? "term-1" : "term-2",
    label: `Agent ${pane}`,
    view: "town" as const,
    preserve_tab: false,
    stop,
  });
  expect(await store.add(agent("p1", east))).toBeNull();
  expect(store.get().entries.map((entry) => entry.stop)).toEqual([east]);
  expect(await store.add(agent("p2", west))).toBeNull();
  await store.refresh();
  expect(f.errors).toEqual([]);
  expect(store.get().entries.map((entry) => entry.stop)).toEqual([east, west]);
});

test("who put an agent in is the browser World saw ask, never what the page says", async () => {
  const f = fixture();
  const wire = (value: unknown) => JSON.parse(JSON.stringify(value ?? {}));
  const store = new WorldBinStore({
    call: async (method, params) => {
      await f.rpc(method, wire(params));
      return wire(f.replies[f.replies.length - 1]);
    },
    onControl: () => () => {},
    onStatus: () => () => {},
  });
  expect(
    await store.add({
      connection_id: "studio",
      connection_generation: 3,
      workspace_id: "w1",
      tab_id: "t1",
      pane_id: "p1",
      terminal_id: "term-1",
      label: "Example agent",
      view: "town",
      by: { client: "c1", device: "Someone else" },
    } as Parameters<typeof store.add>[0]),
  ).toBeNull();
  expect(f.errors).toEqual([]);
  expect(store.get().entries.map((entry) => entry.by)).toEqual([
    { client: "c7", device: "Android phone, Chrome" },
  ]);
  // And its room as World names it, for its close's record (item 16).
  expect(store.get().entries.map((entry) => entry.room)).toEqual([
    "Studio room",
  ]);
});

test("an old runtime, an absent host or a new occupant is refused", async () => {
  const f = fixture();
  await f.add({ connection_generation: 2 });
  await f.add({ connection_id: "elsewhere" });
  f.host.pane = { ...f.host.pane, terminal_id: "someone-else" };
  await f.add();
  expect(f.errors).toEqual([
    "That agent's host is unavailable",
    "That agent's host is unavailable",
    "That agent has already closed or moved",
  ]);
  expect(f.registry.list().entries).toEqual([]);
});

test("put back acts only on the held agent", async () => {
  const f = fixture();
  await f.add();
  const id = f.registry.list().entries[0]!.id;
  await f.rpc("world.bin.restore", { id });
  expect(f.registry.list().entries).toEqual([]);
  // With no bus out, stopping it changes nothing.
  await f.rpc("world.bin.pause");
  expect(f.registry.list().bus.stopped).toBe(false);
  await f.rpc("world.bin.countdown.set", { countdown_s: 10 });
  expect(f.errors).toEqual(["unknown bin operation"]);
});

test("a Town's route report is taken for those waiting", async () => {
  const f = fixture();
  await f.add();
  const id = f.registry.list().entries[0]!.id;
  await f.rpc("world.bin.route", { ids: [id], route_m: 420, stops: 1 });
  expect(f.errors).toEqual([]);
  expect(f.registry.list().bus).toMatchObject({
    next_route_m: 420,
    next_measured: true,
  });
});

test("a tab World publishes pinned keeps its last agent; one with another pane is held", async () => {
  const f = fixture();
  f.host.pinned.set("t1", true);
  // The view's own claim is never the rule: World's pin is.
  await f.add({ preserve_tab: false });
  expect(f.errors).toEqual([
    "A pinned tab keeps its last agent; unpin its desk first",
  ]);
  // A pane in another tab does not keep this tab.
  f.host.others = [
    { pane_id: "p9", tab_id: "t2", terminal_id: "t9", workspace_id: "w1" },
  ];
  await f.add();
  expect(f.errors).toHaveLength(2);
  f.host.others.push({
    pane_id: "p2",
    tab_id: "t1",
    terminal_id: "term-2",
    workspace_id: "w1",
  });
  await f.add();
  expect(f.errors).toHaveLength(2);
  expect(f.registry.list().entries[0]!.preserve_tab).toBe(true);
  // With p1 held, p2 is now the tab's last pane.
  await f.add({ pane_id: "p2", terminal_id: "term-2" });
  expect(f.errors).toHaveLength(3);
});

test("an unpinned tab's agent is held to close even if a view says pinned; a tab World has not published is refused", async () => {
  const f = fixture();
  await f.add({ preserve_tab: true });
  expect(f.errors).toEqual([]);
  expect(f.registry.list().entries[0]!.preserve_tab).toBe(false);
  // The runtime admits the pane, but World's newest publication lacks its tab.
  f.host.others = [
    { pane_id: "p2", tab_id: "t1", terminal_id: "term-2", workspace_id: "w1" },
  ];
  f.host.pinned.delete("t1");
  await f.add({ pane_id: "p2", terminal_id: "term-2" });
  expect(f.errors).toEqual(["World has not seen that agent's tab; look again"]);
  expect(f.registry.list().entries).toHaveLength(1);
});

test("every bridge-global verb, the bin's included, is admitted for the browser as dispatch routes it", async () => {
  const { VERBS, registeredVerb } = await import("../verbs/registry");
  const { admitVerb } = await import("../verbs/admission");
  const { isBridgeGlobalMethod } = await import("../connections/protocol");
  const { routeCapabilities } = await import("../service/rpc-dispatch");
  const bridge = routeCapabilities("bridge");
  const missing = VERBS.filter(
    (verb) =>
      verb.channel === "rpc" &&
      isBridgeGlobalMethod(verb.name) &&
      verb.policy.browser !== "deny" &&
      verb.capabilities.some((capability) => !bridge.has(capability)),
  ).map((verb) => verb.name);
  expect(missing).toEqual([]);
  expect(() =>
    admitVerb(
      registeredVerb("rpc", "world.bin.add"),
      {
        connection_id: "studio",
        connection_generation: 3,
        workspace_id: "w1",
        tab_id: "t1",
        pane_id: "p1",
        terminal_id: "term-1",
        label: "Example agent",
        view: "town",
      },
      {
        actor: "browser",
        authorized: () => true,
        capabilities: () => bridge,
        preconditions: () => true,
      },
    ),
  ).not.toThrow();
});

test("close now admits only an explicit list of entries, never an unscoped all", async () => {
  const { registeredVerb } = await import("../verbs/registry");
  const { admitVerb } = await import("../verbs/admission");
  const { routeCapabilities } = await import("../service/rpc-dispatch");
  const admission = {
    actor: "browser" as const,
    authorized: () => true,
    capabilities: () => routeCapabilities("bridge"),
    preconditions: () => true,
  };
  const verb = registeredVerb("rpc", "world.bin.close_now");
  for (const params of [{ id: "all" }, { ids: [] }, { ids: "all" }])
    expect(() => admitVerb(verb, params, admission)).toThrow();
  expect(() =>
    admitVerb(verb, { ids: ["bin-run-1", "bin-run-2"] }, admission),
  ).not.toThrow();
});
