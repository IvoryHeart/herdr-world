import { expect, test } from "bun:test";
import { AgentActivityCache } from "./agent-activity-cache";

const owner = { connection_id: "alpha", connection_generation: 1 };
const agent = (time = 100, session = "synthetic-session") => ({
  pane_id: "pane",
  terminal_id: "terminal",
  agent: "codex",
  agent_session: { kind: "id", value: session },
  last_activity_at: time,
});

function fixture() {
  let now = 0,
    reads = 0,
    current = true;
  const cache = new AgentActivityCache({
    clock: { now: () => now, monotonic: () => now },
  });
  return {
    cache,
    get reads() {
      return reads;
    },
    time(value: number) {
      now = value;
    },
    retire() {
      current = false;
    },
    read(
      time = 100,
      pending?: Promise<void>,
      session = "synthetic-session",
      target = owner,
    ) {
      const raw = {
        agents: [
          {
            ...agent(time, session),
            last_activity_at: undefined,
            agent_status: "working",
          },
        ],
        extra: "preserved",
      };
      return cache.enrich(
        target,
        raw,
        async () => {
          reads++;
          await pending;
          return { ...raw, agents: [agent(time, session)] };
        },
        () => current,
      );
    },
  };
}

test("activity readings are shared and fresh replies retain live fields for five seconds", async () => {
  const f = fixture();
  const pending = Promise.withResolvers<void>();
  const one = f.read(100, pending.promise);
  const two = f.read(100, pending.promise);
  expect(f.reads).toBe(1);
  pending.resolve();
  await Promise.all([one, two]);
  f.time(4999);
  expect(await f.read(200)).toMatchObject({
    extra: "preserved",
    agents: [{ last_activity_at: 100, agent_status: "working" }],
  });
  expect(f.reads).toBe(1);
  f.time(5001);
  expect(await f.read(200)).toMatchObject({
    agents: [{ last_activity_at: 200 }],
  });
  expect(f.reads).toBe(2);
});

test("a fresh cache cannot lend a timestamp to another agent session", async () => {
  const f = fixture();
  await f.read(100);
  const result = await f.read(200, undefined, "replacement-session");
  expect(result.agents[0].last_activity_at).toBeUndefined();
  expect(f.reads).toBe(1);
});

test("a retired generation keeps no reading; the next reads anew after the old one drains", async () => {
  const f = fixture();
  const pending = Promise.withResolvers<void>();
  const old = f.read(100, pending.promise);
  f.cache.retain("alpha", 2);
  const next = f.read(200);
  expect(f.reads).toBe(1);
  pending.resolve();
  await Promise.all([old, next]);
  expect(f.reads).toBe(2);
  // A retired lease reads without caching.
  const g = fixture();
  g.retire();
  await g.read(100);
  await g.read(100);
  expect(g.reads).toBe(2);
});

test("a failed reading can be retried without a stuck pending slot", async () => {
  const f = fixture();
  const raw = { agents: [agent()] };
  await expect(
    f.cache.enrich(
      owner,
      raw,
      async () => {
        throw new Error("synthetic stat failure");
      },
      () => true,
    ),
  ).rejects.toThrow("synthetic stat failure");
  expect(await f.read(100)).toMatchObject({
    agents: [{ last_activity_at: 100 }],
  });
});

test("World publishes each session's maximum: older or missing readings never move it back", async () => {
  const f = fixture();
  expect((await f.read(3500)).agents[0]!.last_activity_at as unknown).toBe(
    3500,
  );
  f.time(5001);
  // A reset or older reading for the exact same session.
  expect((await f.read(100)).agents[0]!.last_activity_at as unknown).toBe(3500);
  // An unavailable reading reports no activity at all.
  f.time(10_002);
  const unavailable = await f.cache.enrich(
    owner,
    { agents: [{ ...agent(), last_activity_at: undefined }] },
    async () => ({ agents: [] }),
    () => true,
  );
  expect(unavailable.agents[0]!.last_activity_at as unknown).toBe(3500);
  // A new runtime generation of the same host keeps the session's maximum.
  f.time(15_003);
  const next = { ...owner, connection_generation: 2 };
  f.cache.retain("alpha", 2);
  expect(
    (await f.read(200, undefined, "synthetic-session", next)).agents[0]!
      .last_activity_at as unknown,
  ).toBe(3500);
  // Newer activity advances it; another session never inherits it.
  f.time(20_004);
  expect(
    (await f.read(4000, undefined, "synthetic-session", next)).agents[0]!
      .last_activity_at as unknown,
  ).toBe(4000);
  f.time(25_005);
  expect(
    (await f.read(50, undefined, "replacement-session", next)).agents[0]!
      .last_activity_at as unknown,
  ).toBe(50);
  // Another host's sessions are its own.
  f.time(30_006);
  expect(
    (
      await f.read(10, undefined, "synthetic-session", {
        connection_id: "beta",
        connection_generation: 1,
      })
    ).agents[0]!.last_activity_at as unknown,
  ).toBe(10);
});
