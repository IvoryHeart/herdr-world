import { expect, test } from "bun:test";
import type { BridgeControlMsg, ConnectionStatus } from "../../api";
import type { BinState } from "../../../../shared/bin";
import type { WorldLeafObject } from "../worldObject";
import {
  binAddRequest,
  binBusClock,
  binBusCountdown,
  binBusLabel,
  binClockLabel,
  binCloseLabel,
  WorldBinStore,
} from "./binStore";

const state = (over: Partial<BinState> = {}): BinState => ({
  epoch: "run1",
  revision: 1,
  entries: [],
  closing: [],
  outcomes: [],
  bus: {
    speed_kmh: 36,
    route_m: 0,
    trip_ms: 0,
    elapsed_ms: null,
    stopped: false,
    trip: null,
    next_ms: 60_000,
    next_route_m: 200,
    next_trip_ms: 20_000,
    next_measured: false,
  },
  ...over,
});

const entry = (id: string, riding = false) => ({
  id,
  connection_id: "studio",
  connection_generation: 1,
  workspace_id: "w",
  tab_id: "t",
  pane_id: `p-${id}`,
  terminal_id: `term-${id}`,
  label: `Agent ${id}`,
  view: "town" as const,
  riding,
  preserve_tab: false,
});

function fixture() {
  let now = 1_000;
  const replies: unknown[] = [];
  const calls: [string, Record<string, unknown> | undefined][] = [];
  let control: ((message: BridgeControlMsg) => void) | null = null;
  let status: ((value: ConnectionStatus) => void) | null = null;
  const store = new WorldBinStore(
    {
      call: async (method, params) => {
        calls.push([method, params]);
        const reply = replies.shift();
        if (reply instanceof Error) throw reply;
        return reply;
      },
      onControl: (callback) => {
        control = callback;
        return () => (control = null);
      },
      onStatus: (callback) => {
        status = callback;
        return () => (status = null);
      },
    },
    () => now,
  );
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    store,
    replies,
    calls,
    flush,
    tick: (ms: number) => (now += ms),
    control: (message: BridgeControlMsg) => control?.(message),
    status: (value: ConnectionStatus) => status?.(value),
    listening: () => control !== null,
  };
}

test("the store follows revision notices and ignores older replies of the same run", async () => {
  const f = fixture();
  f.replies.push(state({ revision: 3, entries: [entry("a")] }));
  f.store.start();
  await f.flush();
  expect(f.store.get().entries.map((e) => e.id)).toEqual(["a"]);
  f.replies.push(state({ revision: 2 }));
  f.control({ type: "world_bin_changed", revision: 2 });
  await f.flush();
  expect(f.store.get().revision).toBe(3);
  // A restarted service counts again from 1: its state replaces the old run's.
  f.replies.push(state({ epoch: "run2", revision: 1 }));
  f.control({ type: "world_bin_changed", revision: 1 });
  await f.flush();
  expect(f.store.get()).toMatchObject({ epoch: "run2", entries: [] });
  f.status("disconnected");
  expect(f.store.get().verified).toBe(false);
});

test("the subscription is shared and ends with its last user", async () => {
  const f = fixture();
  f.replies.push(state(), state());
  f.store.start();
  f.store.start();
  f.store.stop();
  expect(f.listening()).toBe(true);
  f.store.stop();
  expect(f.listening()).toBe(false);
});

test("actions take the service's reply, and report its refusal", async () => {
  const f = fixture();
  f.replies.push(
    { state: "stored" },
    state({ revision: 2, entries: [entry("a")] }),
  );
  expect(
    await f.store.add({
      ...entry("a"),
      label: "Agent a",
      view: "town",
    }),
  ).toBeNull();
  expect(f.calls[0]![0]).toBe("world.command");
  expect(f.calls[0]![1]).toMatchObject({
    entity: { pane_id: "p-a", connection_id: "studio", generation: 1 },
    field: "binned",
    expected: "false",
    value: "true",
  });
  expect(f.store.get().entries).toHaveLength(1);
  f.replies.push(new Error("invalid bin target"), state());
  expect(await f.store.restore("a")).toBe("invalid bin target");
  f.replies.push(state({ revision: 4 }));
  expect(await f.store.closeNow(["a"])).toBeNull();
  expect(f.calls[f.calls.length - 1]).toEqual([
    "world.bin.close_now",
    { ids: ["a"] },
  ]);
  f.replies.push(state({ revision: 5 }));
  const report = { ids: ["a"], route_m: 420, stops: 1 };
  expect(await f.store.route(report)).toBeNull();
  expect(f.calls[f.calls.length - 1]).toEqual(["world.bin.route", report]);
});

test("malformed replies and entries are dropped", async () => {
  const f = fixture();
  f.replies.push({ epoch: "run1", revision: 1, entries: [] });
  await f.store.refresh();
  expect(f.store.get().verified).toBe(false);
  f.replies.push(
    state({
      entries: [entry("a"), { id: "b" } as never],
      closing: [entry("c", true)],
    }),
  );
  await f.store.refresh();
  expect(f.store.get().entries.map((e) => e.id)).toEqual(["a"]);
  expect(f.store.get().closing.map((e) => e.riding)).toEqual([true]);
});

test("the bus clock runs from when the state was read", async () => {
  const f = fixture();
  f.replies.push(state({ bus: { ...state().bus, next_ms: 5_000 } }));
  await f.store.refresh();
  const read = f.store.get();
  expect(binBusClock(read, read.readAt + 2_000)).toEqual({
    elapsed: null,
    next: 3_000,
    // Nobody rides: they close when the next bus is back (next + its trip).
    closes: 23_000,
  });
  // It holds at its departure until the service says the bus set off.
  expect(binBusClock(read, read.readAt + 6_000).next).toBe(0);
  const driving = {
    ...read,
    entries: [entry("a", true)],
    bus: {
      ...read.bus,
      route_m: 200,
      trip_ms: 20_000,
      elapsed_ms: 10_000,
      next_ms: null,
      next_route_m: 0,
      next_trip_ms: 0,
    },
  };
  expect(binBusClock(driving, read.readAt + 5_000)).toEqual({
    elapsed: 15_000,
    next: null,
    closes: 5_000,
  });
  // Past its trip the bus has left the map; its riders are due now.
  expect(binBusClock(driving, read.readAt + 10_000)).toMatchObject({
    elapsed: null,
    closes: 0,
  });
  // A stopped bus stands where it was stopped, however long it waits.
  const stopped = { ...driving, bus: { ...driving.bus, stopped: true } };
  expect(binBusClock(stopped, read.readAt + 60_000)).toMatchObject({
    elapsed: 10_000,
    closes: 10_000,
  });
  expect(binClockLabel(125_000)).toBe("2:05");
  expect(binClockLabel(0)).toBe("0:00");
});

test("only Town's bin speaks of a bus; elsewhere it says when it closes", () => {
  // What it holds closes once the bus that takes it is back at Apartments:
  // its departure plus its trip.
  const bin = { ...state(), readAt: 0, verified: true, entries: [entry("a")] };
  expect(binBusLabel(bin, 0)).toBe("bus back in 1:20");
  expect(binCloseLabel(bin, 0)).toBe("closes in 1:20");
  const trip = {
    ...bin.bus,
    route_m: 200,
    trip_ms: 20_000,
    elapsed_ms: 5_000,
    next_ms: null,
    next_trip_ms: 0,
  };
  const riding = { ...bin, entries: [entry("a", true)], bus: trip };
  expect(binBusLabel(riding, 0)).toBe("bus back in 0:15");
  expect(binCloseLabel(riding, 0)).toBe("closes in 0:15");
  expect(binCloseLabel(riding, 4_000)).toBe("closes in 0:11");
  // Put in after the bus set off, it waits for the next one, which leaves
  // when this one is back.
  const waiting = {
    ...riding,
    entries: [entry("b")],
    bus: { ...trip, next_ms: 15_000, next_trip_ms: 30_000 },
  };
  expect(binCloseLabel(waiting, 0)).toBe("closes in 0:45");
  const stopped = { ...riding, bus: { ...trip, stopped: true } };
  expect(binBusLabel(stopped, 0)).toBe("bus stopped");
  expect(binCloseLabel(stopped, 0)).toBe("paused");
  const empty = { ...bin, entries: [], bus: { ...bin.bus, next_ms: null } };
  expect(binBusLabel(empty, 0)).toBe("no bus due");
  expect(binCloseLabel(empty, 0)).toBe("nothing due");
  for (const label of [
    binCloseLabel(bin, 0),
    binCloseLabel(riding, 0),
    binCloseLabel(stopped, 0),
    binCloseLabel(empty, 0),
  ])
    expect(label).not.toContain("bus");
  expect(binCloseLabel({ ...bin, verified: false }, 0)).toBe("bin unavailable");
});

test("Town's one countdown: until the bus is back, from its route at its speed", () => {
  const bin = { ...state(), readAt: 0, verified: true, entries: [entry("a")] };
  expect(binBusCountdown(bin, 0)).toBe("1:20");
  expect(binBusCountdown(bin, 4_500)).toBe("1:16");
  // A farther stop makes a longer trip, so a later time.
  const far = {
    ...bin,
    bus: { ...bin.bus, next_route_m: 800, next_trip_ms: 80_000 },
  };
  expect(binBusCountdown(far, 0)).toBe("2:20");
  const trip = {
    ...bin.bus,
    route_m: 200,
    trip_ms: 20_000,
    elapsed_ms: 5_000,
    next_ms: 15_000,
    next_trip_ms: 20_000,
  };
  const out = { ...bin, entries: [entry("a", true), entry("b")], bus: trip };
  // Its riders' countdown: the bus out (those waiting are behind them).
  expect(binBusCountdown(out, 0)).toBe("0:15");
  expect(binBusCountdown({ ...out, bus: { ...trip, stopped: true } }, 0)).toBe(
    "stopped",
  );
  expect(binBusCountdown({ ...bin, verified: false }, 0)).toBeNull();
  // The bin's labels are the same countdown in words, in Town and elsewhere.
  for (const [value, now] of [
    [bin, 4_500],
    [out, 0],
    [far, 0],
  ] as const) {
    expect(binBusLabel(value, now)).toBe(
      `bus back in ${binBusCountdown(value, now)}`,
    );
    expect(binCloseLabel(value, now)).toBe(
      `closes in ${binBusCountdown(value, now)}`,
    );
  }
});

test("the bin request names the pane on its connection and generation, never a pin", () => {
  const leaf = {
    connectionId: "studio",
    generation: 3,
    workspaceId: "w",
    tabId: "w:t1",
    nativeId: "p1",
    terminalId: "term-1",
    label: "Agent",
  } as WorldLeafObject;
  const request = binAddRequest(leaf, "town");
  expect(request).toMatchObject({
    connection_id: "studio",
    connection_generation: 3,
    tab_id: "w:t1",
    pane_id: "p1",
  });
  // World decides whether the tab keeps its last pane (rpc/bin.ts).
  expect("preserve_tab" in request).toBe(false);
});

test("the bin observes the page replica without owning its lifecycle", async () => {
  const listeners = new Set<() => void>();
  let lifecycleCalls = 0;
  let published = { status: "ready", bin: state({ entries: [entry("a")] }) };
  const publication = {
    get: () => published,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start: () => {
      lifecycleCalls++;
    },
    stop: () => {
      lifecycleCalls++;
    },
    refresh: async () => {
      for (const listener of listeners) listener();
    },
  };
  const store = new WorldBinStore(
    {
      call: async () => {
        throw new Error("The bin reads only the replica");
      },
      onControl: () => () => {},
      onStatus: () => () => {},
    },
    () => 0,
    publication,
  );
  store.start();
  expect(store.get().entries.map(({ id }) => id)).toEqual(["a"]);
  published = { status: "ready", bin: state({ revision: 2 }) };
  await publication.refresh();
  expect(store.get().entries).toEqual([]);
  store.stop();
  expect(listeners.size).toBe(0);
  expect(lifecycleCalls).toBe(0);
  // Strict Mode remount reads the current publication without starting timers
  // or stopping the replica that Town, Board and Desk share.
  store.start();
  expect(store.get().verified).toBe(true);
  store.stop();
  expect(lifecycleCalls).toBe(0);
});

test("bin commands work on plain HTTP without crypto.randomUUID", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", {
    value: undefined,
    configurable: true,
  });
  try {
    const f = fixture();
    f.replies.push({ state: "stored" }, state({ entries: [entry("a")] }));
    expect(await f.store.add(entry("a"))).toBeNull();
    const first = f.calls[0]![1]!.id;
    expect(typeof first).toBe("string");
    expect(String(first).length).toBeGreaterThan(0);
    f.replies.push({ state: "stored" }, state({ revision: 2 }));
    expect(await f.store.restore("a")).toBeNull();
    expect(f.calls[2]![1]!.id).not.toBe(first);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else Reflect.deleteProperty(globalThis, "crypto");
  }
});
