import { afterEach, describe, expect, test } from "bun:test";
import type { SelfIdentity, Verified } from "../identity/identity";
import { fakeScheduler } from "../testing/container";
import { bunPeerServe, createPeerListener, type PeerServe } from "./listener";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const each of cleanup.splice(0)) await each();
});

const HOME: SelfIdentity = {
  node: "nDevA1",
  addresses: ["198.51.100.1", "2001:db8::1"],
};

/** A listener over a fake system that records what was opened and closed. */
function setup() {
  const state = {
    self: { ok: true, value: HOME } as Verified<SelfIdentity>,
    wanted: null as number | null,
    taken: new Set<number>(),
  };
  const events: string[] = [];
  const logs: string[] = [];
  const problems: (string | null)[] = [];
  const counts = { ended: 0 };
  const scheduler = fakeScheduler();
  const serve: PeerServe = ({ hostname, port }) => {
    if (state.taken.has(port)) throw new Error("EADDRINUSE");
    const given = port || 4100;
    events.push(`open ${hostname} ${given}`);
    return {
      port: given,
      stop: async () => void events.push(`close ${hostname} ${given}`),
    };
  };
  const listener = createPeerListener({
    identity: { self: async () => state.self },
    serve,
    scheduler,
    handle: async () => new Response("ok"),
    wanted: () => state.wanted,
    closed: () => void (counts.ended += 1),
    changed: () => void problems.push(listener.problem()),
    log: (message) => logs.push(message),
  });
  cleanup.push(() => listener.stop());
  return { state, events, logs, problems, counts, scheduler, listener };
}

describe("when and where World listens for another World", () => {
  test("nothing is opened without an active share", async () => {
    const { listener, events } = setup();
    await listener.reconcile();
    expect(events).toEqual([]);
    expect(listener.node()).toBeNull();
  });

  test("it opens on this computer's own Tailscale address, once, and closes with the last share", async () => {
    const { listener, events, state } = setup();
    expect(await listener.ensure()).toEqual({
      ok: true,
      value: { node: "nDevA1", port: 4100 },
    });
    state.wanted = 4100;
    await listener.reconcile();
    await listener.reconcile();
    expect(events).toEqual(["open 198.51.100.1 4100"]);
    expect(listener.node()).toBe("nDevA1");
    state.wanted = null;
    await listener.reconcile();
    expect(events.at(-1)).toBe("close 198.51.100.1 4100");
    expect(listener.node()).toBeNull();
  });

  test("signing out closes it, and it returns at the same port when Tailscale does", async () => {
    const setUp = setup();
    const { listener, events, state, scheduler, logs, problems } = setUp;
    state.wanted = 4200;
    await listener.start();
    state.self = { ok: false, why: "Tailscale is signed out." };
    await scheduler.fire();
    expect(events).toEqual([
      "open 198.51.100.1 4200",
      "close 198.51.100.1 4200",
    ]);
    // Said once, not every minute.
    expect(logs).toEqual(["Shares can't be reached: Tailscale is signed out."]);
    state.self = { ok: true, value: { ...HOME, addresses: ["198.51.100.2"] } };
    expect(setUp.counts.ended).toBe(1);
    await listener.reconcile();
    expect(events.at(-1)).toBe("open 198.51.100.2 4200");
    // Every view hears of it, and again when it is over.
    expect(problems).toEqual(["Tailscale is signed out.", null]);
  });

  test("a port another program holds is refused, never replaced by another", async () => {
    const { listener, events, state, problems } = setup();
    state.wanted = 4300;
    state.taken.add(4300);
    const outcome = await listener.ensure();
    expect(outcome).toMatchObject({ ok: false });
    expect(events).toEqual([]);
    expect(problems).toEqual([expect.stringContaining("couldn't listen")]);
    expect(problems.join()).not.toMatch(/4300|198\.51/);
  });

  test("once stopped it never opens again", async () => {
    const { listener, events, state } = setup();
    state.wanted = 4100;
    await listener.reconcile();
    await listener.stop();
    await listener.reconcile();
    expect((await listener.ensure()).ok).toBe(false);
    expect(events).toEqual([
      "open 198.51.100.1 4100",
      "close 198.51.100.1 4100",
    ]);
  });
});

test("the native listener reports the caller's own address and refuses a large body", async () => {
  const seen: (string | null)[] = [];
  const server = bunPeerServe({
    hostname: "127.0.0.1",
    port: 0,
    handle: async (_request, address) => {
      seen.push(address);
      return new Response("ok");
    },
  });
  cleanup.push(() => server.stop());
  const url = `http://127.0.0.1:${server.port}/`;
  const small = await fetch(url, {
    method: "POST",
    body: "{}",
    headers: { "x-forwarded-for": "198.51.100.7" },
  });
  expect(await small.text()).toBe("ok");
  expect(seen).toEqual(["127.0.0.1"]);
  const large = await fetch(url, { method: "POST", body: "x".repeat(64_000) });
  expect(large.status).toBe(413);
  expect(seen).toHaveLength(1);
});
