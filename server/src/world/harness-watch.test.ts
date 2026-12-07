import { expect, test } from "bun:test";
import {
  type HostHarness,
  harnessSupports,
} from "../../../shared/hostHarnesses";
import {
  HARNESS_WATCH_MS,
  HarnessWatch,
  type HarnessTarget,
  hostHarnessReader,
} from "./harness-watch";
import { afterEach } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shHost } from "../agent/harness-host.fixture";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0))
    fs.rmSync(home, { recursive: true, force: true });
});

/**
 * A scheduler the test fires by hand; firing awaits the reads it ran. Given
 * a clock, firing runs only the timers due by then.
 */
function fakeScheduler(now?: () => number) {
  const timers = new Set<{ delay: number; at: number; run(): unknown }>();
  return {
    delays: () => [...timers].map((timer) => timer.delay),
    schedule(callback: () => void, delay: number) {
      const timer = {
        delay,
        at: (now?.() ?? 0) + delay,
        run: callback as () => unknown,
      };
      timers.add(timer);
      return { cancel: () => timers.delete(timer) };
    },
    async fire() {
      const due = [...timers].filter((timer) => !now || timer.at <= now());
      for (const timer of due) timers.delete(timer);
      await Promise.all(due.map((timer) => timer.run()));
    },
  };
}

const hostHarness = (skill: string): HostHarness[] => [
  {
    harness: "claude",
    readiness: null,
    state: "unknown",
    supports: harnessSupports("claude"),
    skills: [{ name: skill, source: "user" }],
    servers: [
      { name: "docs", transport: "http", scope: "user", state: "enabled" },
    ],
  },
];

const connection = ({
  generation = 1,
  stale = false,
  id = "host-a",
  terminals = ["t1"],
} = {}) => ({
  connection_id: id,
  generation,
  stale,
  snapshot: { panes: terminals.map((terminal_id) => ({ terminal_id })) },
});

function harness(
  read: (target: HarnessTarget) => Promise<HostHarness[] | null>,
) {
  const scheduler = fakeScheduler();
  let now = 0;
  let watching = false;
  let publishes = 0;
  const reads: HarnessTarget[] = [];
  const watch = new HarnessWatch({
    scheduler,
    now: () => now,
    watching: () => watching,
    read: (target) => {
      reads.push(target);
      return read(target);
    },
    publish: () => {
      publishes += 1;
    },
  });
  return {
    scheduler,
    watch,
    reads,
    publishes: () => publishes,
    advance: (ms: number) => {
      now += ms;
    },
    setWatching: (value: boolean) => {
      watching = value;
    },
  };
}

test("a new host is read at once, without a browser, sweeping its own launch files", async () => {
  let skill = "alpha";
  const h = harness(async () => hostHarness(skill));
  expect(h.watch.published([connection()])).toEqual([]);
  await h.scheduler.fire();
  expect(h.reads).toEqual([
    { connection_id: "host-a", generation: 1, terminals: ["t1"] },
  ]);
  expect(h.publishes()).toBe(1);
  expect(h.watch.published([connection()])).toEqual([
    {
      connection_id: "host-a",
      generation: 1,
      read_at: 0,
      harnesses: hostHarness("alpha"),
    },
  ]);
  // No browser: nothing more is read.
  expect(h.scheduler.delays()).toEqual([]);
  // A browser: re-read every five minutes; an unchanged harness is no change.
  h.setWatching(true);
  h.watch.reconcile();
  expect(h.scheduler.delays()).toEqual([HARNESS_WATCH_MS]);
  h.advance(HARNESS_WATCH_MS);
  await h.scheduler.fire();
  expect(h.reads.length).toBe(2);
  expect(h.publishes()).toBe(1);
  // A teach re-reads its host at once.
  skill = "beta";
  h.watch.refresh("host-a");
  await h.scheduler.fire();
  expect(h.publishes()).toBe(2);
  expect(h.watch.published([connection()])[0]?.harnesses).toEqual(
    hostHarness("beta"),
  );
});

test("fresh() reads the host again and answers with what World then publishes", async () => {
  let skill = "alpha";
  const h = harness(async () => hostHarness(skill));
  h.watch.published([connection()]);
  await h.scheduler.fire();
  expect(h.reads).toHaveLength(1);
  // The New agent dialog's Check again: one more read, the same answer the
  // snapshot carries.
  skill = "beta";
  let answered: unknown = "waiting";
  const read = h.watch.fresh("host-a").then((value) => {
    answered = value;
    return value;
  });
  await Promise.resolve();
  expect(answered).toBe("waiting");
  await h.scheduler.fire();
  expect(await read).toEqual({ generation: 1, harnesses: hostHarness("beta") });
  expect(h.reads).toHaveLength(2);
  expect(h.watch.published([connection()])[0]?.harnesses).toEqual(
    hostHarness("beta"),
  );
  // A host World does not watch answers at once, with nothing.
  expect(await h.watch.fresh("host-z")).toBeNull();
  // Stopping answers anyone still waiting.
  const pending = h.watch.fresh("host-a");
  h.watch.stop();
  expect(await pending).toEqual({
    generation: 1,
    harnesses: hostHarness("beta"),
  });
});

test("a failed read keeps the last harnesses, marked stale; a stale connection is not swept", async () => {
  let fail = false;
  const h = harness(async () => {
    if (fail) throw new Error("ssh: connection refused");
    return hostHarness("alpha");
  });
  h.watch.published([connection()]);
  await h.scheduler.fire();
  fail = true;
  h.watch.refresh("host-a");
  await h.scheduler.fire();
  const [shown] = h.watch.published([connection()]);
  expect(shown?.harnesses).toEqual(hostHarness("alpha"));
  expect(shown?.stale?.message).toContain("connection refused");
  // A stale connection's listing is incomplete: no terminals, no sweep.
  h.watch.published([connection({ stale: true })]);
  h.watch.refresh("host-a");
  await h.scheduler.fire();
  expect(h.reads.at(-1)).toEqual({ connection_id: "host-a", generation: 1 });
});

test("a new generation reads again and a gone generation keeps no answer", async () => {
  let current = 1;
  const h = harness(async (target) =>
    target.generation === current ? hostHarness(`g${target.generation}`) : null,
  );
  h.watch.published([connection()]);
  await h.scheduler.fire();
  current = 2;
  // The old generation's harness is not shown under the new one.
  expect(h.watch.published([connection({ generation: 2 })])).toEqual([]);
  await h.scheduler.fire();
  expect(
    h.watch.published([connection({ generation: 2 })])[0]?.harnesses,
  ).toEqual(hostHarness("g2"));
  // A host that left is forgotten.
  expect(h.watch.published([])).toEqual([]);
  expect(h.scheduler.delays()).toEqual([]);
});

/** A scratch host home with one claimed launch file per owner, aged past a minute. */
function launchHome(owners: string[]) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "watch-home-"));
  homes.push(home);
  const dir = path.join(home, ".cache", "herdr-world", "launch");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const files = owners.map((owner, i) => {
    const id = `${String(i).padStart(2, "0")}aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`;
    const file = path.join(dir, `${id}.json`);
    fs.writeFileSync(file, "{}", { mode: 0o600 });
    const claim = path.join(dir, `${id}.terminal`);
    fs.writeFileSync(claim, `${owner}\nt-old\n`, { mode: 0o600 });
    const at = new Date(Date.now() - 2 * 60_000);
    fs.utimesSync(claim, at, at);
    fs.utimesSync(file, at, at);
    return file;
  });
  return { home, files };
}

test("the reader runs on the connection's own host and generation, never another", async () => {
  const { home, files } = launchHome(["w1/host-a", "other/host-a"]);
  const sh = shHost(home);
  const lease = (generation: number, current = true) => ({
    generation,
    isCurrent: () => current,
    runtime: {
      sshHost: () => "example-host",
      remotePlatform: "linux",
      runProcessWithCodeTimeout: sh.run,
    },
  });
  let current = lease(3);
  const read = hostHarnessReader({
    world: "w1",
    tui: {
      has: (id) => id === "host-a",
      readyRuntimeLease: () => current,
    },
  });
  expect(
    await read({ connection_id: "host-b", generation: 3, terminals: [] }),
  ).toBeNull();
  expect(
    await read({ connection_id: "host-a", generation: 2, terminals: [] }),
  ).toBeNull();
  expect(sh.argvs).toEqual([]);
  const harnesses = await read({
    connection_id: "host-a",
    generation: 3,
    terminals: ["t9"],
  });
  expect(harnesses?.map((row) => row.harness)).toContain("claude");
  // Plain commands over SSH: neither Bun nor Node on the host.
  expect(sh.argvs.length).toBeGreaterThan(0);
  for (const argv of sh.argvs) {
    expect(argv[0]).toBe("ssh");
    expect(argv.join(" ")).not.toMatch(/\b(bun|node)\b/);
  }
  // The sweep took only this World connection's file whose terminal is not
  // listed; another World's stays.
  expect(fs.existsSync(files[0]!)).toBe(false);
  expect(fs.existsSync(files[1]!)).toBe(true);
  // A generation replaced during the read answers nothing.
  current = lease(3, false);
  expect(
    await read({ connection_id: "host-a", generation: 3, terminals: [] }),
  ).toBeNull();
});

test("a Herdr TUI host with herdr-core on it is read through core's file API, and Herdr names what is installed", async () => {
  const { home } = launchHome([]);
  const sh = shHost(home);
  const tuiCalls: string[] = [];
  let watching = true;
  const read = hostHarnessReader({
    world: "w1",
    watching: () => watching,
    tui: {
      has: (id) => id === "host-a",
      readyRuntimeLease: () => ({
        generation: 1,
        isCurrent: () => true,
        runtime: {
          sshHost: () => "example-host",
          remotePlatform: "linux",
          runProcessWithCodeTimeout: sh.run,
          tui: {
            call: async (method: string) => {
              tuiCalls.push(method);
              // Herdr's agent kinds: one World's registry does not know.
              if (method === "server.agent_manifests")
                return {
                  manifests: [
                    { agent: "claude" },
                    { agent: "codex" },
                    { agent: "zephyr" },
                  ],
                };
              return {
                integrations: [
                  { target: "claude", available: true, state: "installed" },
                  { target: "codex", available: false, state: "missing" },
                ],
              };
            },
          },
        },
      }),
    },
    core: () => ({
      manager: {
        has: () => false,
        list: () => [{ id: "elsewhere" }, { id: "core-a" }],
        readyRuntimeLease: (id: string) => ({
          generation: 1,
          isCurrent: () => true,
          runtime: {
            hostFiles: (method: never, params: Record<string, unknown>) =>
              id === "core-a"
                ? sh.coreFiles.hostFiles(method, params)
                : Promise.reject(new Error("another host")),
          },
        }),
      },
      host: (id: string) =>
        ({
          windows: false,
          destination: id === "core-a" ? "example-host" : "other-host",
        }) as never,
    }),
  });
  const harnesses = await read({ connection_id: "host-a", generation: 1 });
  expect(harnesses).not.toBeNull();
  expect(sh.calls.length).toBeGreaterThan(0);
  // Only the readiness probe's own script went over SSH: no file reads.
  for (const line of sh.lines)
    expect(line).not.toMatch(/\bhead\b|\bprintenv\b|\bfind\b/);
  expect(tuiCalls).toEqual(["server.agent_manifests", "integration.list"]);
  const installed = (kind: string) =>
    harnesses?.find((row) => row.harness === kind)?.readiness?.installed;
  // Herdr adds what it found; it never hides what the probe found.
  expect(installed("claude")).toBe(true);
  expect(installed("codex")).toBe(false);
  // Every registry harness and the runtime's own kinds are listed, once.
  const listed = harnesses!.map((row) => row.harness);
  expect(listed).toContain("zephyr");
  expect(listed).toContain("gemini");
  expect(new Set(listed).size).toBe(listed.length);
  // With no browser connected, World calls no runtime: the read still
  // answers (the probe's readiness), and Herdr is not asked.
  watching = false;
  expect(await read({ connection_id: "host-a", generation: 1 })).not.toBeNull();
  expect(tuiCalls).toEqual(["server.agent_manifests", "integration.list"]);
});

test("a claimed launch file goes with its terminal, without a browser", async () => {
  let now = 0;
  const scheduler = fakeScheduler(() => now);
  let listed = ["t1", "t2"];
  const sweeps: unknown[] = [];
  const watch = new HarnessWatch({
    scheduler,
    now: () => now,
    watching: () => false,
    read: async () => hostHarness("alpha"),
    publish: () => {},
    connections: async () => [connection({ terminals: listed })],
    sweep: async (target) => {
      sweeps.push(target);
    },
  });
  watch.published([connection({ terminals: listed })]);
  await scheduler.fire();
  watch.claimed("host-a", "t2");
  watch.claimed("host-a", "t3");
  // An unclaimed host's change reads nothing; only each claim's grace waits.
  watch.invalidated("host-b");
  expect(scheduler.delays()).toEqual([60_000, 60_000]);
  // t2 is listed; t3 not yet (it may still be starting).
  watch.invalidated("host-a");
  await scheduler.fire();
  await scheduler.fire();
  expect(sweeps).toEqual([]);
  // t2's terminal ends: its file is swept on its own connection.
  listed = ["t1"];
  watch.invalidated("host-a");
  await scheduler.fire();
  await scheduler.fire();
  expect(sweeps).toEqual([
    {
      connection_id: "host-a",
      generation: 1,
      terminals: ["t1"],
      gone: ["t2"],
    },
  ]);
  // t3 never listed a minute after its claim: ended too.
  now += 60_000;
  watch.invalidated("host-a");
  await scheduler.fire();
  await scheduler.fire();
  expect(sweeps.at(-1)).toMatchObject({ gone: ["t3"] });
  // Nothing claimed is left: a later change reads nothing.
  watch.invalidated("host-a");
  expect(scheduler.delays()).toEqual([]);
});

test("a claim whose terminal ends before it is ever listed is swept when its grace ends", async () => {
  for (const browser of [false, true]) {
    let now = 0;
    const scheduler = fakeScheduler(() => now);
    let listed = ["t1"];
    const sweeps: { gone: string[] }[] = [];
    const watch = new HarnessWatch({
      scheduler,
      now: () => now,
      watching: () => browser,
      read: async () => hostHarness("alpha"),
      publish: () => {},
      connections: async () => [connection({ terminals: listed })],
      sweep: async (target) => {
        sweeps.push(target);
      },
    });
    watch.published([connection({ terminals: listed })]);
    await scheduler.fire();
    watch.claimed("host-a", "t2");
    // The terminal ends inside the grace, before any listing showed it; the
    // one look at it (a derivation or an invalidation) keeps the claim.
    now = 30_000;
    listed = ["t1"];
    if (browser) watch.published([connection({ terminals: listed })]);
    else watch.invalidated("host-a");
    await scheduler.fire();
    await scheduler.fire();
    expect(sweeps).toEqual([]);
    // No later change and no other look: the grace's end sweeps it alone.
    now = 60_000;
    await scheduler.fire();
    await scheduler.fire();
    await scheduler.fire();
    expect(sweeps.map((sweep) => sweep.gone)).toEqual([["t2"]]);
    expect(scheduler.delays().filter((delay) => delay > 0)).toEqual(
      browser ? [HARNESS_WATCH_MS] : [],
    );
    watch.stop();
  }
});

test("a claim listed before its grace ends is kept, and stop cancels its grace", async () => {
  let now = 0;
  const scheduler = fakeScheduler(() => now);
  const sweeps: unknown[] = [];
  const watch = new HarnessWatch({
    scheduler,
    now: () => now,
    watching: () => false,
    read: async () => hostHarness("alpha"),
    publish: () => {},
    connections: async () => [connection({ terminals: ["t1", "t2"] })],
    sweep: async (target) => {
      sweeps.push(target);
    },
  });
  watch.published([connection({ terminals: ["t1"] })]);
  await scheduler.fire();
  watch.claimed("host-a", "t2");
  watch.claimed("host-a", "t3");
  now = 60_000;
  await scheduler.fire();
  await scheduler.fire();
  await scheduler.fire();
  // t2 is listed and stays; t3 never was, so its file goes.
  expect(sweeps).toMatchObject([{ gone: ["t3"] }]);
  watch.claimed("host-a", "t4");
  expect(scheduler.delays()).toContain(60_000);
  watch.stop();
  expect(scheduler.delays()).not.toContain(60_000);
});
