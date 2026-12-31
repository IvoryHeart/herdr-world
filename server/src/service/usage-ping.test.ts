import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseUsagePingPayload,
  USAGE_PING_SETTING_KEY,
  type UsagePingChoice,
} from "../../../shared/usagePing";
import { createGuiSettingsStore } from "../config/gui-settings";
import {
  normalizeUsagePingUrl,
  USAGE_PING_INTERVAL_MS,
  USAGE_PING_JITTER_MS,
  USAGE_PING_STATE_KEY,
  UsagePing,
  usagePingChannel,
  usagePingEndpoint,
  usagePingForcedOff,
} from "./usage-ping";

const DAY0 = Date.parse("2026-12-20T08:00:00Z");
const HOUR = 60 * 60_000;

/**
 * A scheduler driven by hand: `advance` moves time and runs what is due;
 * `armed()` resolves at the next `schedule` call, which the ping makes once
 * a wake has finished.
 */
function manualTime() {
  let now = DAY0;
  let tasks: { at: number; run: () => void; cancelled: boolean }[] = [];
  const waiting: (() => void)[] = [];
  return {
    clock: { now: () => now, monotonic: () => now },
    scheduler: {
      schedule(run: () => void, delayMs: number) {
        const task = { at: now + delayMs, run, cancelled: false };
        tasks.push(task);
        for (const resolve of waiting.splice(0)) resolve();
        return { cancel: () => void (task.cancelled = true) };
      },
    },
    armed: () => new Promise<void>((resolve) => waiting.push(resolve)),
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = tasks
          .filter((t) => !t.cancelled && t.at <= until)
          .sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        now = Math.max(now, due.at);
        tasks = tasks.filter((t) => t !== due);
        due.run();
      }
      now = until;
    },
    pending: () => tasks.filter((t) => !t.cancelled).length,
  };
}

const folders: string[] = [];
const closers: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const folder of folders.splice(0))
    rmSync(folder, { recursive: true, force: true });
});

/** A World's settings file and its ping, as the service makes them. */
function world(
  options: {
    env?: Record<string, string>;
    fetch?: (url: string, init: RequestInit) => Promise<Response>;
    random?: () => number;
    folder?: string;
    time?: ReturnType<typeof manualTime>;
  } = {},
) {
  const folder =
    options.folder ?? mkdtempSync(join(tmpdir(), "usage-ping-test-"));
  if (!options.folder) folders.push(folder);
  const path = join(folder, "settings.json");
  const settings = createGuiSettingsStore(path);
  const time = options.time ?? manualTime();
  const requests: { url: string; init: RequestInit }[] = [];
  const ping = new UsagePing({
    settings,
    clock: time.clock,
    scheduler: time.scheduler,
    version: "0.4.2",
    os: "linux",
    arch: "x64",
    channel: "npm",
    env: options.env ?? {},
    random: options.random ?? (() => 0),
    fetch: async (url, init) => {
      requests.push({ url, init });
      if (!options.fetch) throw new Error("no network in this test");
      return options.fetch(url, init);
    },
  });
  closers.push(() => ping.close());
  /** Save a choice the way World's setting command does, then tell the ping. */
  const choose = async (choice: UsagePingChoice) => {
    await settings.update((current) => ({
      ...current,
      ui: { ...current.ui, [USAGE_PING_SETTING_KEY]: choice },
    }));
    await ping.chosen();
  };
  /** Resolves after the next attempt, sent or failed. */
  const attempted = () =>
    new Promise<void>((resolve) => {
      const off = ping.onChange(() => {
        off();
        resolve();
      });
    });
  const file = () => {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch {
      return null;
    }
  };
  return { ping, settings, time, requests, choose, attempted, file, folder };
}

const ENDPOINT = { HERDR_WORLD_USAGE_PING_URL: "https://ping.example.com/v1" };

test("a fresh World asks once and sends nothing", async () => {
  const w = world({ env: ENDPOINT });
  await w.ping.start();
  const status = await w.ping.status();
  expect(status).toMatchObject({
    choice: null,
    sending: false,
    ask: true,
    forced_off: false,
    endpoint: "https://ping.example.com/v1",
    last_attempt_at: null,
  });
  expect(status.payload).toEqual({
    schema: 1,
    version: "0.4.2",
    os: "linux",
    arch: "x64",
    channel: "npm",
    days_active: 1,
  });
  w.time.advance(3 * USAGE_PING_INTERVAL_MS);
  expect(w.time.pending()).toBe(0);
  expect(w.requests).toHaveLength(0);
  // Before a yes World keeps nothing for the ping.
  expect(w.file()).toBeNull();
});

test("No sends nothing and stops asking", async () => {
  const w = world({ env: ENDPOINT });
  await w.ping.start();
  await w.choose("off");
  expect(await w.ping.status()).toMatchObject({
    choice: "off",
    sending: false,
    ask: false,
  });
  w.time.advance(3 * USAGE_PING_INTERVAL_MS);
  expect(w.time.pending()).toBe(0);
  expect(w.requests).toHaveLength(0);
  expect(w.file().custom[USAGE_PING_STATE_KEY]).toBeUndefined();
});

test("Ask later sends nothing and asks again after World restarts", async () => {
  const w = world({ env: ENDPOINT });
  await w.ping.start();
  await w.choose("later");
  expect(await w.ping.status()).toMatchObject({ choice: "later", ask: false });
  w.time.advance(3 * USAGE_PING_INTERVAL_MS);
  expect(w.requests).toHaveLength(0);
  await w.ping.close();

  const restarted = world({ env: ENDPOINT, folder: w.folder, time: w.time });
  await restarted.ping.start();
  expect(await restarted.ping.status()).toMatchObject({
    choice: "later",
    ask: true,
    sending: false,
  });
  expect(restarted.time.pending()).toBe(0);
  expect(restarted.requests).toHaveLength(0);
});

test("Yes sends exactly the previewed payload to a local endpoint, once a day", async () => {
  const bodies: { body: string; type: string | null; cookie: string | null }[] =
    [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      bodies.push({
        body: await request.text(),
        type: request.headers.get("content-type"),
        cookie: request.headers.get("cookie"),
      });
      return new Response(null, { status: 204 });
    },
  });
  closers.push(() => server.stop(true));
  const url = `http://127.0.0.1:${server.port}/ping`;
  const w = world({
    env: { HERDR_WORLD_USAGE_PING_URL: url },
    fetch: (target, init) => fetch(target, init),
  });
  await w.ping.start();
  const preview = (await w.ping.status()).payload;

  const sent = w.attempted();
  await w.choose("on");
  expect(await w.ping.status()).toMatchObject({ sending: true, ask: false });
  w.time.advance(0);
  await sent;

  expect(bodies).toHaveLength(1);
  expect(bodies[0]!.body).toBe(JSON.stringify(preview));
  expect(parseUsagePingPayload(JSON.parse(bodies[0]!.body))).toEqual(preview);
  expect(bodies[0]!.type).toBe("application/json");
  expect(bodies[0]!.cookie).toBeNull();
  expect(w.requests[0]!.init).toMatchObject({
    method: "POST",
    redirect: "error",
    credentials: "omit",
  });
  // The attempt and today are saved; the next one waits a day.
  expect(w.file().custom[USAGE_PING_STATE_KEY]).toEqual({
    days: ["2026-12-20"],
    last_attempt_at: DAY0,
  });
  expect((await w.ping.status()).last_attempt_at).toBe(DAY0);

  // A restart the same day sends nothing more.
  await w.ping.close();
  const restarted = world({
    env: { HERDR_WORLD_USAGE_PING_URL: url },
    fetch: (target, init) => fetch(target, init),
    folder: w.folder,
    time: w.time,
  });
  await restarted.ping.start();
  const armed = restarted.time.armed();
  restarted.time.advance(60_000);
  await armed;
  expect(bodies).toHaveLength(1);

  // A day later the next ping goes, counting both days.
  const rearmed = restarted.time.armed();
  restarted.time.advance(USAGE_PING_INTERVAL_MS);
  await rearmed;
  const next = restarted.attempted();
  restarted.time.advance(0);
  await next;
  expect(bodies).toHaveLength(2);
  expect(JSON.parse(bodies[1]!.body)).toMatchObject({ days_active: 2 });
});

test("the random delay spreads each ping over the hour after it is due", async () => {
  const w = world({
    env: ENDPOINT,
    random: () => 0.5,
    fetch: async () => new Response(null, { status: 204 }),
  });
  await w.ping.start();
  await w.choose("on");
  // Half the jitter later, minus a minute: not yet.
  let armed = w.time.armed();
  w.time.advance(USAGE_PING_JITTER_MS / 2 - 60_000);
  await armed;
  expect(w.requests).toHaveLength(0);
  armed = w.time.armed();
  w.time.advance(60_000);
  await armed;
  const sent = w.attempted();
  w.time.advance(0);
  await sent;
  expect(w.requests).toHaveLength(1);
  expect(w.file().custom[USAGE_PING_STATE_KEY].last_attempt_at).toBe(
    DAY0 + USAGE_PING_JITTER_MS / 2,
  );
});

test("a failed ping is silent and waits for the next day", async () => {
  let answers = 0;
  const w = world({
    env: ENDPOINT,
    fetch: async () => {
      answers += 1;
      return new Response("no", { status: 500 });
    },
  });
  await w.ping.start();
  const failed = w.attempted();
  await w.choose("on");
  w.time.advance(0);
  await failed;
  expect(answers).toBe(1);
  // Within the day nothing more is tried.
  for (let minute = 0; minute < 3; minute++) {
    const armed = w.time.armed();
    w.time.advance(HOUR);
    await armed;
  }
  expect(answers).toBe(1);
  expect(w.time.pending()).toBe(1);
});

test("a settings file that cannot be written is tried again a day later, never in a loop", async () => {
  const folder = mkdtempSync(join(tmpdir(), "usage-ping-test-"));
  folders.push(folder);
  const store = createGuiSettingsStore(join(folder, "settings.json"));
  await store.update((current) => ({
    ...current,
    ui: { ...current.ui, [USAGE_PING_SETTING_KEY]: "on" },
  }));
  let failing = true;
  let writes = 0;
  const time = manualTime();
  const delays: number[] = [];
  const requests: string[] = [];
  const ping = new UsagePing({
    settings: {
      read: () => store.read(),
      update: async (change) => {
        if (!failing) return store.update(change);
        writes += 1;
        await store.read().then(change);
        throw Object.assign(new Error("no space left"), { code: "ENOSPC" });
      },
    },
    clock: time.clock,
    scheduler: {
      schedule(run, delayMs) {
        delays.push(delayMs);
        return time.scheduler.schedule(run, delayMs);
      },
    },
    version: "0.4.2",
    os: "linux",
    arch: "x64",
    channel: "npm",
    env: ENDPOINT,
    random: () => 0,
    fetch: async (url) => {
      requests.push(url);
      return new Response(null, { status: 204 });
    },
  });
  closers.push(() => ping.close());
  await ping.start();
  // Due at once: the attempt's write fails, so nothing is sent.
  const armed = time.armed();
  time.advance(0);
  await armed;
  expect(writes).toBe(1);
  expect(requests).toEqual([]);
  const hours = async (count: number) => {
    for (let hour = 0; hour < count; hour++) {
      const next = time.armed();
      time.advance(HOUR);
      await next;
    }
  };
  // No zero-delay rewrite: the rest of the UTC day passes with no new write.
  await hours(15);
  expect(writes).toBe(1);
  // The new UTC day is noted once, and that failed write is not repeated.
  await hours(8);
  expect(writes).toBe(2);
  expect(requests).toEqual([]);
  expect(delays.slice(1).every((delay) => delay > 0)).toBe(true);
  // A day later the disk has room again: the attempt is saved, then sent.
  failing = false;
  const sent = new Promise<void>((resolve) => {
    const off = ping.onChange(() => {
      off();
      resolve();
    });
  });
  await hours(1);
  // A day after the failed attempt it is due again.
  time.advance(0);
  await sent;
  expect(writes).toBe(2);
  expect(requests).toEqual([ENDPOINT.HERDR_WORLD_USAGE_PING_URL]);
  expect((await store.read()).custom[USAGE_PING_STATE_KEY]).toMatchObject({
    last_attempt_at: DAY0 + USAGE_PING_INTERVAL_MS,
  });
});

test("the environment override turns it off and stops asking", async () => {
  const w = world({
    env: { ...ENDPOINT, HERDR_WORLD_USAGE_PING: "off" },
    fetch: async () => new Response(null, { status: 204 }),
  });
  await w.ping.start();
  expect(await w.ping.status()).toMatchObject({
    ask: false,
    forced_off: true,
    sending: false,
  });
  await w.choose("on");
  expect(await w.ping.status()).toMatchObject({
    choice: "on",
    sending: false,
    forced_off: true,
  });
  w.time.advance(3 * USAGE_PING_INTERVAL_MS);
  expect(w.time.pending()).toBe(0);
  expect(w.requests).toHaveLength(0);
});

test("turning the setting off stops the pings", async () => {
  const w = world({
    env: ENDPOINT,
    fetch: async () => new Response(null, { status: 204 }),
  });
  await w.ping.start();
  const sent = w.attempted();
  await w.choose("on");
  w.time.advance(0);
  await sent;
  expect(w.requests).toHaveLength(1);
  await w.choose("off");
  expect(await w.ping.status()).toMatchObject({ sending: false });
  expect(w.time.pending()).toBe(0);
  w.time.advance(3 * USAGE_PING_INTERVAL_MS);
  expect(w.requests).toHaveLength(1);
});

test("with no address nothing is sent even with consent", async () => {
  for (const env of [
    {} as Record<string, string>,
    { HERDR_WORLD_USAGE_PING_URL: "http://example.com/" },
  ]) {
    const w = world({
      env,
      fetch: async () => new Response(null, { status: 204 }),
    });
    await w.ping.start();
    await w.choose("on");
    expect(await w.ping.status()).toMatchObject({
      choice: "on",
      sending: false,
      endpoint: null,
    });
    w.time.advance(3 * USAGE_PING_INTERVAL_MS);
    expect(w.time.pending()).toBe(0);
    expect(w.requests).toHaveLength(0);
  }
});

test("the off switch and the address are read strictly", () => {
  for (const value of ["off", "OFF", " 0 ", "false", "no"])
    expect(usagePingForcedOff({ HERDR_WORLD_USAGE_PING: value })).toBe(true);
  for (const value of [undefined, "", "on", "1"])
    expect(usagePingForcedOff({ HERDR_WORLD_USAGE_PING: value })).toBe(false);
  expect(normalizeUsagePingUrl("https://ping.example.com/v1")).toBe(
    "https://ping.example.com/v1",
  );
  expect(normalizeUsagePingUrl("http://127.0.0.1:9000/p")).toBe(
    "http://127.0.0.1:9000/p",
  );
  for (const bad of [
    "http://ping.example.com/",
    "https://user:secret@ping.example.com/",
    "https://ping.example.com/?id=1",
    "ftp://ping.example.com/",
    "not a url",
  ])
    expect(() => normalizeUsagePingUrl(bad)).toThrow();
  expect(usagePingEndpoint({})).toBeNull();
  expect(
    usagePingEndpoint({ HERDR_WORLD_USAGE_PING_URL: "https://x.example/#a" }),
  ).toBeNull();
});

test("the install channel comes from the executable's place", () => {
  const home = "/home/example";
  const none = () => false;
  expect(usagePingChannel("/usr/local/bin/bun", home, none)).toBe("source");
  expect(
    usagePingChannel(
      "/opt/homebrew/Cellar/herdr-world/0.4.2/bin/herdr-world",
      home,
      none,
    ),
  ).toBe("homebrew");
  expect(
    usagePingChannel(
      "/usr/lib/node_modules/@ivoryheart/herdr-world-linux-x64/bin/herdr-world",
      home,
      none,
    ),
  ).toBe("npm");
  expect(
    usagePingChannel(
      "/plugins/herdr-world/server/herdr-world",
      home,
      (path) => path === "/plugins/herdr-world/herdr-plugin.toml",
    ),
  ).toBe("plugin");
  expect(
    usagePingChannel("/home/example/.local/bin/herdr-world", home, none),
  ).toBe("installer");
  expect(usagePingChannel("/srv/tools/herdr-world", home, none)).toBe("binary");
});
