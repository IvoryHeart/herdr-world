import { expect, test } from "bun:test";
import { PEER_LIMITS } from "../peer/protocol";
import { fakeScheduler } from "../testing/container";
import type { DirectNet, DirectStream } from "./direct-net";
import { createShareEndpoint } from "./endpoint";
import { fakeDirectNet, fakeEndpointId } from "./testing/fake-net";

const KEY = new Uint8Array(32).fill(1);
const OTHER_KEY = new Uint8Array(32).fill(2);
const SELF = fakeEndpointId(KEY);
const OTHER = fakeEndpointId(OTHER_KEY);
const RECHECK_MS = 60_000;
const LINGER_MS = 30_000;

/** This World's endpoint over the in-memory network, and another World's. */
function world(
  options: {
    net?: () => Promise<
      { ok: true; value: DirectNet } | { ok: false; why: string }
    >;
    key?: () => Promise<
      { ok: true; value: Uint8Array } | { ok: false; why: string }
    >;
  } = {},
) {
  const network = fakeDirectNet();
  const scheduler = fakeScheduler();
  const state = { wanted: false, closed: 0, changed: 0 };
  const served: { caller: string; stream: DirectStream }[] = [];
  /** Resolves when the next stream is served. */
  let serving = Promise.withResolvers<void>();
  const logs: string[] = [];
  const endpoint = createShareEndpoint({
    net: options.net ?? (async () => ({ ok: true, value: network.net })),
    key: options.key ?? (async () => ({ ok: true, value: KEY })),
    scheduler,
    wanted: () => state.wanted,
    serve: async (stream, caller) => {
      served.push({ caller, stream });
      serving.resolve();
      serving = Promise.withResolvers<void>();
    },
    closed: () => void (state.closed += 1),
    changed: () => void (state.changed += 1),
    log: (message) => logs.push(message),
  });
  /** Another World, listening, that this one may call. */
  const other = () => network.net.bind(OTHER_KEY, true);
  return {
    network,
    scheduler,
    state,
    served,
    logs,
    endpoint,
    other,
    nextServed: () => serving.promise,
  };
}

test("it listens only while something of this World's own is shared", async () => {
  const w = world();
  await w.endpoint.start();
  expect(w.network.isBound(SELF)).toBe(false);
  expect(w.endpoint.id()).toBeNull();
  w.state.wanted = true;
  await w.endpoint.reconcile();
  expect(w.network.isListening(SELF)).toBe(true);
  expect(w.endpoint.id()).toBe(SELF);
  expect(w.endpoint.problem()).toBeNull();
  // Checked again every minute.
  expect(w.scheduler.delays()).toEqual([RECHECK_MS]);
  w.state.wanted = false;
  await w.scheduler.fire(RECHECK_MS);
  await w.endpoint.reconcile();
  expect(w.network.isBound(SELF)).toBe(false);
  expect(w.state.closed).toBe(1);
  await w.endpoint.stop();
});

test("opening answers this World's endpoint id, and each stream is served under its verified caller", async () => {
  const w = world();
  expect(await w.endpoint.open()).toEqual({
    ok: true,
    value: { endpoint: SELF },
  });
  w.state.wanted = true;
  const other = await w.other();
  const connection = await other.dial(SELF);
  const served = w.nextServed();
  await connection.open();
  await served;
  expect(w.served.map(({ caller }) => caller)).toEqual([OTHER]);
  await w.endpoint.stop();
  expect(w.network.isBound(SELF)).toBe(false);
});

test("a World that only calls out binds without listening, and lets go half a minute after its last call", async () => {
  const w = world();
  const other = await w.other();
  const accepted = (async () => {
    const connection = await other.incoming();
    return connection?.remote;
  })();
  const remote = await w.endpoint.dial(OTHER, async (connection) => {
    expect(w.network.isBound(SELF)).toBe(true);
    expect(w.network.isListening(SELF)).toBe(false);
    return connection.remote;
  });
  expect([remote, await accepted]).toEqual([OTHER, SELF]);
  // Still bound for the next minute's calls, until the linger is up.
  expect(w.network.isBound(SELF)).toBe(true);
  expect(w.scheduler.delays()).toEqual([LINGER_MS]);
  await w.endpoint.dial(OTHER, async () => {});
  expect(w.scheduler.delays()).toEqual([LINGER_MS]);
  expect(w.network.binds()).toBe(2);
  await w.scheduler.fire(LINGER_MS);
  await w.endpoint.reconcile();
  expect(w.network.isBound(SELF)).toBe(false);
});

test("a call in progress keeps the endpoint while nothing is shared", async () => {
  const w = world();
  await w.other();
  const release = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<void>();
  const call = w.endpoint.dial(OTHER, async () => {
    entered.resolve();
    await release.promise;
  });
  await entered.promise;
  await w.endpoint.reconcile();
  expect(w.network.isBound(SELF)).toBe(true);
  release.resolve();
  await call;
  await w.scheduler.fire(LINGER_MS);
  await w.endpoint.reconcile();
  expect(w.network.isBound(SELF)).toBe(false);
});

test("a call that can't connect gives its lease back too", async () => {
  const w = world();
  await expect(w.endpoint.dial(OTHER, async () => {})).rejects.toThrow(
    "couldn't be reached",
  );
  expect(w.scheduler.delays()).toEqual([LINGER_MS]);
  await w.scheduler.fire(LINGER_MS);
  await w.endpoint.reconcile();
  expect(w.network.isBound(SELF)).toBe(false);
});

test("no more connections are held than allowed; one that ends makes room", async () => {
  const w = world();
  w.state.wanted = true;
  await w.endpoint.reconcile();
  const keys = Array.from({ length: PEER_LIMITS.connections + 1 }, (_, n) => {
    const key = new Uint8Array(32);
    new DataView(key.buffer).setUint32(0, n + 10);
    return key;
  });
  const callers = await Promise.all(
    keys.map((key) => w.network.net.bind(key, false)),
  );
  const connections = [];
  for (const caller of callers.slice(0, -1))
    connections.push(await caller.dial(SELF));
  // Each held one opens a stream, which is served: it was accepted.
  for (const connection of connections) {
    const served = w.nextServed();
    await connection.open();
    await served;
  }
  const last = await callers.at(-1)!.dial(SELF);
  // Over the bound: closed at once, so it carries nothing.
  expect(await last.accept()).toBeNull();
  connections[0]!.close();
  const again = await callers.at(-1)!.dial(SELF);
  const served = w.nextServed();
  await again.open();
  await served;
  expect(w.served).toHaveLength(PEER_LIMITS.connections + 1);
  expect(w.network.dials).toHaveLength(PEER_LIMITS.connections + 2);
  await w.endpoint.stop();
});

test("a network or key that isn't there gives its reason, and nothing is bound", async () => {
  for (const [why, options] of [
    [
      "Direct connections aren't available on this computer.",
      {
        net: async () => ({
          ok: false as const,
          why: "Direct connections aren't available on this computer.",
        }),
      },
    ],
    [
      "World couldn't read its key.",
      {
        key: async () => ({
          ok: false as const,
          why: "World couldn't read its key.",
        }),
      },
    ],
  ] as const) {
    const w = world(options);
    expect(await w.endpoint.open()).toEqual({ ok: false, why });
    expect(w.endpoint.problem()).toBe(why);
    expect(w.state.changed).toBe(1);
    expect(w.logs).toEqual([`Shares can't be reached: ${why}`]);
    w.state.wanted = true;
    await w.endpoint.reconcile();
    // Told once, not every minute.
    expect(w.state.changed).toBe(1);
    await expect(w.endpoint.dial(OTHER, async () => {})).rejects.toThrow(why);
  }
});

test("a bind that fails is said in World's words unless the network gave a sentence", async () => {
  const w = world({
    net: async () => ({
      ok: true,
      value: {
        bind: async () => {
          throw new Error("synthetic EADDRINUSE");
        },
      },
    }),
  });
  expect(await w.endpoint.open()).toEqual({
    ok: false,
    why: "World couldn't open its direct connection.",
  });
});

test("once stopped it binds nothing again", async () => {
  const w = world();
  w.state.wanted = true;
  await w.endpoint.start();
  await w.endpoint.stop();
  expect(w.network.isBound(SELF)).toBe(false);
  expect(w.scheduler.delays()).toEqual([]);
  expect(await w.endpoint.open()).toEqual({
    ok: false,
    why: "World is stopping.",
  });
  await w.endpoint.reconcile();
  expect(w.network.isBound(SELF)).toBe(false);
});
