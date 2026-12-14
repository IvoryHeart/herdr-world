/** When a run's way to its model opens, and everything that ends it (openspec share-world, D5). */
import { expect, test } from "bun:test";
import type { PublishedShare } from "../../../../shared/shareGrants";
import type { CoreHost } from "../../herdr-core/host";
import { claudeSharedRun } from "../harness/claude";
import type { SharedRunToken } from "../harness/types";
import { type SharedRunPlan, SharedRunRefused } from "../run-env";
import { fakeScheduler } from "../testing/container";
import { openSharedRun, shareStanding } from "./launch";
import { createRunBrokers, RUNS_PER_CONTAINER } from "./runs";
import { handRelay } from "./testing/relay";

const TOKEN = "synthetic-token-not-real-0123456789";
const AT = { connection_id: "box", generation: 1 };
const tokenOf = (): SharedRunToken => ({ kind: "oauth", value: TOKEN });

function world() {
  const relays: ReturnType<typeof handRelay>[] = [];
  const argvs: (readonly string[])[] = [];
  const scheduler = fakeScheduler();
  const state = {
    terminal: "live" as "live" | "over" | null,
    allowed: true,
    listens: true,
  };
  const brokers = createRunBrokers({
    start(argv) {
      const relay = handRelay();
      argvs.push(argv);
      relays.push(relay);
      if (state.listens) relay.ready();
      else relay.end.stop();
      return relay.end;
    },
    send: async () => Response.json({}),
    scheduler,
    terminal: () => state.terminal,
  });
  const open = (at = AT) =>
    brokers.open({
      at,
      adapter: claudeSharedRun,
      name: "Claude Code",
      token: tokenOf,
      allowed: () => state.allowed,
      commandArgv: async (argv) => ["into-the-container", ...argv],
    });
  return { relays, argvs, scheduler, state, brokers, open };
}

test("a run gets an address inside the container and a placeholder, never the token", async () => {
  const { open, argvs, brokers } = world();
  const [one, two] = [await open(), await open()];
  expect(one.env).toEqual({
    ANTHROPIC_BASE_URL: "http://127.0.0.1:8080",
    CLAUDE_CODE_OAUTH_TOKEN: expect.stringMatching(/^world-run-[0-9a-f]{64}$/),
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  });
  expect(two.env.CLAUDE_CODE_OAUTH_TOKEN).not.toBe(
    one.env.CLAUDE_CODE_OAUTH_TOKEN,
  );
  expect(JSON.stringify([one.env, argvs])).not.toContain(TOKEN);
  expect(argvs[0]).toEqual([
    "into-the-container",
    "/usr/bin/env",
    "-i",
    "HOME=/workspace/home",
    "PATH=/usr/local/bin:/usr/bin:/bin",
    "/usr/local/bin/node",
    "/usr/local/lib/pair-box/model-relay.mjs",
  ]);
  await brokers.stop();
});

test("its terminal's end, the connection's, the share's and World's each end it", async () => {
  type World = ReturnType<typeof world>;
  const endings: ((w: World) => unknown)[] = [
    (w) => {
      w.state.terminal = "over";
      w.brokers.changed();
    },
    (w) => {
      w.state.terminal = null;
      w.brokers.changed();
    },
    (w) => {
      w.state.allowed = false;
      return w.scheduler.fire();
    },
    (w) => w.brokers.stop(),
    (w) => w.relays[0]!.end.stop(),
  ];
  for (const end of endings) {
    const w = world();
    (await w.open()).started("t1");
    w.brokers.changed();
    expect(w.relays[0]!.stopped()).toBe(false);
    await end(w);
    await w.relays[0]!.end.gone;
    expect(w.relays[0]!.stopped()).toBe(true);
    await w.brokers.stop();
    expect(w.scheduler.delays()).toEqual([]);
  }
});

test("a terminal the core hasn't reported yet is waited for, once", async () => {
  const w = world();
  w.state.terminal = "over";
  (await w.open()).started("t1");
  w.brokers.changed();
  expect(w.relays[0]!.stopped()).toBe(false);
  await w.scheduler.fire();
  expect(w.relays[0]!.stopped()).toBe(false);
  await w.scheduler.fire();
  expect(w.relays[0]!.stopped()).toBe(true);
});

test("a run that didn't start gives its way back, and only so many go on in one container", async () => {
  const w = world();
  const runs = [];
  for (let at = 0; at < RUNS_PER_CONTAINER; at += 1) runs.push(await w.open());
  expect(w.open()).rejects.toThrow("already has 4 runs going");
  await (await w.open({ connection_id: "other", generation: 1 })).end();
  runs[0]!.end();
  expect(w.relays[0]!.stopped()).toBe(true);
  await w.open();
  await w.brokers.stop();
});

test("without the relay the run is refused in one sentence that tells nothing it read", async () => {
  const w = world();
  w.state.listens = false;
  const refused = await w.open().catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(SharedRunRefused);
  expect((refused as Error).message).toBe(
    "World couldn't open Claude Code's way to its model in this container, so the run didn't start.",
  );
  await w.brokers.stop();
  w.state.listens = true;
  expect(w.open()).rejects.toThrow(SharedRunRefused);
});

const plan = { adapter: claudeSharedRun, name: "Claude Code" } as SharedRunPlan;

test("a launch without a broker or a way in is refused, and its task is given back", async () => {
  const { brokers } = world();
  const host = { windows: false, run: async () => ({ code: 0, stdout: "" }) };
  for (const ports of [
    { brokers: undefined, host: { ...host, openArgv: async () => [] } },
    { brokers, host },
    { brokers, host: null },
    {
      brokers,
      host: { ...host, openArgv: () => Promise.reject(new Error(TOKEN)) },
    },
  ] as { brokers: typeof brokers | undefined; host: CoreHost | null }[]) {
    const back: string[] = [];
    const refused = await openSharedRun(plan, {
      ...ports,
      at: AT,
      token: tokenOf,
      published: () => [],
      uncontained: () => false,
      claim: {
        cwd: "/workspace",
        started: async () => {},
        failed: async (why) => void back.push(why),
      },
    }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(SharedRunRefused);
    expect(back).toEqual([(refused as Error).message]);
    expect(back.join()).not.toContain(TOKEN);
  }
});

test("no run starts, and none goes on, where somebody shut out may still have programs", async () => {
  const { brokers, relays } = world();
  let loose = true;
  const open = () =>
    openSharedRun(plan, {
      brokers,
      host: {
        windows: false,
        run: async () => ({ code: 0, stdout: "" }),
        openArgv: async (argv: readonly string[]) => [...argv],
      } as unknown as CoreHost,
      at: AT,
      token: tokenOf,
      published: () => [],
      uncontained: (id) => loose && id === AT.connection_id,
      claim: null,
    });
  expect(open()).rejects.toThrow("stop the container first");
  expect(relays).toEqual([]);
  loose = false;
  (await open()).started("t1");
  loose = true;
  brokers.changed();
  expect(relays[0]!.stopped()).toBe(true);
  await brokers.stop();
});

test("a share stands until it is revoked; a container shared with nobody has none to lose", () => {
  const share = { uid: "s-1", state: "active", connection_id: "box" };
  let published = [share] as unknown as PublishedShare[];
  const standing = shareStanding(() => published, "box");
  const alone = shareStanding(() => published, "other");
  expect(standing()).toBe(true);
  // Revoked, and the container shared again with somebody else.
  published = [
    { uid: "s-1", state: "revoked" },
    { ...share, uid: "s-2" },
  ] as unknown as PublishedShare[];
  expect(standing()).toBe(false);
  expect(alone()).toBe(true);
});
