import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  USAGE_PRICE_RATES_SETTING_KEY,
  USAGE_PRICE_REFRESH_SETTING_KEY,
  usagePriceText,
} from "../../../shared/usagePrices";
import {
  UsagePriceBook,
  USAGE_PRICE_REFRESH_MS,
  USAGE_PRICE_RETRY_MS,
} from "./price-book";
import builtinFile from "./prices-builtin.json";
import {
  litellmPriceList,
  USAGE_PRICE_LIST_MAX_BYTES,
  USAGE_PRICE_LIST_TIMEOUT_MS,
  USAGE_PRICE_LIST_URL,
} from "./price-list";
import { estimateUsage } from "./totals";

const DAY0 = Date.parse("2026-12-20T08:00:00Z");
const tokens = (input: number, output = 0) => ({
  input,
  output,
  cache_read: 0,
  cache_write: 0,
  reasoning: 0,
});
const rates = (input: number, output = input * 5) => ({
  input,
  output,
  cache_read: input / 10,
  cache_write: input * 1.25,
});

/** A scheduler driven by hand: `advance` moves time and runs what is due. */
function manualTime() {
  let now = DAY0;
  let tasks: { at: number; run: () => void; cancelled: boolean }[] = [];
  return {
    clock: { now: () => now, monotonic: () => now },
    scheduler: {
      schedule(run: () => void, delayMs: number) {
        const task = { at: now + delayMs, run, cancelled: false };
        tasks.push(task);
        return { cancel: () => void (task.cancelled = true) };
      },
    },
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

const litellm = (claude = 3e-6) => ({
  sample_spec: { litellm_provider: "one of", mode: "chat" },
  "claude-test-2": {
    litellm_provider: "anthropic",
    mode: "chat",
    input_cost_per_token: claude,
    output_cost_per_token: claude * 5,
    cache_read_input_token_cost: claude / 10,
    cache_creation_input_token_cost: claude * 1.25,
  },
  "gpt-test": {
    litellm_provider: "openai",
    mode: "responses",
    input_cost_per_token: 1e-6,
    output_cost_per_token: 8e-6,
  },
});

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0))
    rmSync(folder, { recursive: true, force: true });
});

function book(
  options: {
    ui?: Record<string, unknown>;
    custom?: Record<string, unknown>;
    fetch?: (url: string, init: RequestInit) => Promise<Response>;
    kept?: unknown;
  } = {},
) {
  const folder = mkdtempSync(join(tmpdir(), "usage-prices-"));
  folders.push(folder);
  const path = join(folder, "usage-prices.json");
  if (options.kept !== undefined)
    writeFileSync(path, JSON.stringify(options.kept));
  const time = manualTime();
  const settings = { ui: options.ui ?? {}, custom: options.custom ?? {} };
  const requests: { url: string; init: RequestInit }[] = [];
  const prices = new UsagePriceBook({
    settings: { read: async () => settings },
    clock: time.clock,
    scheduler: time.scheduler,
    path,
    fetch: async (url, init) => {
      requests.push({ url, init });
      if (!options.fetch) throw new Error("no network in this test");
      return options.fetch(url, init);
    },
    builtin: {
      version: "builtin-2026-12-01",
      date: "2026-12-01",
      models: { "claude-test-1": rates(5), "claude-test-2": rates(1) },
    },
  });
  /** Resolves after the next download finishes, well or not. */
  const downloaded = () =>
    new Promise<void>((resolve) => {
      const off = prices.onChange(() => {
        off();
        resolve();
      });
    });
  return { prices, time, settings, requests, path, downloaded };
}

test("a fresh World prices usage with the built-in list and makes no request", async () => {
  const { prices, time, requests } = book();
  const { table, status } = await prices.current();
  // Harnesses record dated and provider-prefixed names; the list names each once.
  expect(
    estimateUsage(tokens(1_000_000), "claude-test-1-20251101", table),
  ).toBe(5);
  expect(
    estimateUsage(tokens(1_000_000), "anthropic/claude-test-1", table),
  ).toBe(5);
  expect(estimateUsage(tokens(10), "unlisted-model", table)).toBeNull();
  // A row with no priced tokens costs nothing, listed or not.
  expect(estimateUsage(tokens(0), "unlisted-model", table)).toBe(0);
  expect(status).toEqual({
    list: "built-in",
    list_date: "2026-12-01",
    refresh: "off",
    last_attempt_at: null,
    failure: null,
    own: { count: 0, from: null, models: {} },
    version: "builtin-2026-12-01",
  });
  time.advance(3 * USAGE_PRICE_REFRESH_MS);
  expect(requests).toEqual([]);
  expect(time.pending()).toBe(0);
  await prices.close();
});

test("the shipped list prices every token-reading harness's current models", () => {
  const { table } = {
    table: { version: "x", models: {}, list: builtinFile.models },
  };
  for (const model of [
    "claude-opus-4-5-20251101",
    "claude-sonnet-4-5",
    "gpt-5.1-codex-max",
    "gemini-2.5-pro",
  ])
    expect(estimateUsage(tokens(1_000), model, table)).toBeGreaterThan(0);
  expect(builtinFile.source).toBe(USAGE_PRICE_LIST_URL);
});

test("the daily download fetches one fixed address without credentials and replaces the list", async () => {
  const { prices, time, requests, path, downloaded } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    fetch: async () => Response.json(litellm()),
  });
  const done = downloaded();
  await prices.current();
  time.advance(0);
  await done;
  expect(requests).toHaveLength(1);
  expect(requests[0]!.url).toBe(USAGE_PRICE_LIST_URL);
  expect(requests[0]!.init).toMatchObject({
    redirect: "error",
    credentials: "omit",
  });
  expect(Object.keys(requests[0]!.init.headers ?? {})).toEqual(["accept"]);
  const { table, status } = await prices.current();
  expect(status).toMatchObject({
    list: "daily",
    list_date: "2026-12-20",
    failure: null,
    last_attempt_at: DAY0,
    version: "daily-2026-12-20",
  });
  // The download wins where it names a model; the built-in list fills the rest.
  expect(estimateUsage(tokens(1_000_000), "claude-test-2", table)).toBe(3);
  expect(estimateUsage(tokens(1_000_000), "claude-test-1", table)).toBe(5);
  // Missing cache prices are charged at the input price.
  expect(table!.list!["gpt-test"]).toEqual({
    input: 1,
    output: 8,
    cache_read: 1,
    cache_write: 1,
  });
  const kept = JSON.parse(readFileSync(path, "utf8"));
  expect(kept).toMatchObject({
    version: 1,
    fetched_at: DAY0,
    date: "2026-12-20",
  });
  // Not again until a day has passed.
  time.advance(USAGE_PRICE_REFRESH_MS - 1);
  expect(requests).toHaveLength(1);
  const again = downloaded();
  time.advance(1);
  await again;
  expect(requests).toHaveLength(2);
  await prices.close();
});

test("a missing download keeps the built-in list, says so and tries again an hour later", async () => {
  let answer = () => new Response("not here", { status: 404 });
  const { prices, time, requests, downloaded } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    fetch: async () => answer(),
  });
  const failed = downloaded();
  await prices.current();
  time.advance(0);
  await failed;
  const { table, status } = await prices.current();
  expect(status).toMatchObject({
    list: "built-in",
    failure: "the server answered 404",
    last_attempt_at: DAY0,
  });
  expect(estimateUsage(tokens(1_000_000), "claude-test-2", table)).toBe(1);
  expect(usagePriceText(status)).toBe(
    "Built-in price list from 2026-12-01. Last download failed on 2026-12-20 (the server answered 404); the list from 2026-12-01 is kept",
  );
  answer = () => Response.json(litellm());
  time.advance(USAGE_PRICE_RETRY_MS - 1);
  expect(requests).toHaveLength(1);
  const recovered = downloaded();
  time.advance(1);
  await recovered;
  expect((await prices.status()).failure).toBeNull();
  expect((await prices.status()).list).toBe("daily");
  await prices.close();
});

test("a broken, foreign or oversized download keeps the last good list", async () => {
  let answer: () => Response = () => Response.json(litellm(2e-6));
  const { prices, time, downloaded } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    fetch: async () => answer(),
  });
  const first = downloaded();
  await prices.current();
  time.advance(0);
  await first;
  const cases: [() => Response, string][] = [
    [() => new Response("{ not json"), "the list is not JSON"],
    [
      () => Response.json({ "claude-x": "nothing" }),
      "the list misses the main harness models",
    ],
    [() => Response.json([1, 2]), "not a price list"],
    [
      () =>
        new Response("{}", {
          headers: { "content-length": String(USAGE_PRICE_LIST_MAX_BYTES + 1) },
        }),
      "the list is too large",
    ],
    [
      // No declared length: the body is counted as it arrives.
      () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(new Uint8Array(4 * 1024 * 1024));
            },
          }),
        ),
      "the list is too large",
    ],
  ];
  for (const [index, [next, failure]] of cases.entries()) {
    answer = next;
    const failed = downloaded();
    // To the moment the next download is due: a day after the good one,
    // then an hour after each failure.
    time.advance(index === 0 ? USAGE_PRICE_REFRESH_MS : USAGE_PRICE_RETRY_MS);
    await failed;
    const { table, status } = await prices.current();
    expect(status.failure).toBe(failure);
    expect(status.list).toBe("daily");
    expect(status.list_date).toBe("2026-12-20");
    expect(estimateUsage(tokens(1_000_000), "claude-test-2", table)).toBe(2);
  }
  await prices.close();
});

test("a download with no answer in time is given up and reported", async () => {
  const { prices, time, downloaded } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    fetch: (_url, init) =>
      new Promise((_resolve, reject) =>
        init.signal!.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      ),
  });
  const failed = downloaded();
  await prices.current();
  time.advance(0);
  time.advance(USAGE_PRICE_LIST_TIMEOUT_MS);
  await failed;
  expect(await prices.status()).toMatchObject({
    list: "built-in",
    failure: "no answer in time",
  });
  await prices.close();
});

test("switching the download off stops requests and goes back to the built-in list", async () => {
  const kept = {
    version: 1,
    fetched_at: DAY0 - 60_000,
    date: "2026-12-20",
    models: { "claude-test-2": rates(7) },
  };
  const { prices, time, settings, requests } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    kept,
  });
  // The kept download is used after a restart, and not fetched again yet.
  let { table, status } = await prices.current();
  expect(status.list).toBe("daily");
  expect(estimateUsage(tokens(1_000_000), "claude-test-2", table)).toBe(7);
  settings.ui[USAGE_PRICE_REFRESH_SETTING_KEY] = "off";
  ({ table, status } = await prices.current());
  expect(status).toMatchObject({ list: "built-in", refresh: "off" });
  expect(estimateUsage(tokens(1_000_000), "claude-test-2", table)).toBe(1);
  time.advance(2 * USAGE_PRICE_REFRESH_MS);
  expect(requests).toEqual([]);
  await prices.close();
});

test("your own rates win over the list; the older file entry works until Settings holds them", async () => {
  const legacy = {
    version: "operator-v1",
    models: { "claude-test-1": rates(9) },
  };
  const { prices, settings } = book({
    custom: { world_usage_prices_v1: legacy },
  });
  let { table, status } = await prices.current();
  expect(
    estimateUsage(tokens(1_000_000), "claude-test-1-20251101", table),
  ).toBe(9);
  expect(estimateUsage(tokens(1_000_000), "claude-test-2", table)).toBe(1);
  expect(status.own).toEqual({
    count: 1,
    from: "file",
    models: { "claude-test-1": rates(9) },
  });
  expect(status.version).toMatch(/^builtin-2026-12-01\.own-[0-9a-f]{12}$/);
  expect(usagePriceText(status)).toBe(
    "Built-in price list from 2026-12-01 · 1 own rate",
  );
  // Saved in Settings, your rates replace the file entry.
  settings.ui[USAGE_PRICE_RATES_SETTING_KEY] = {
    models: {
      "claude-test-2-20250101": rates(4),
      "my-local-model": rates(0.5),
    },
  };
  ({ table, status } = await prices.current());
  expect(estimateUsage(tokens(1_000_000), "claude-test-1", table)).toBe(5);
  // A rate saved under a dated name prices that exact name; the bare list
  // name still prices other releases.
  expect(
    estimateUsage(tokens(1_000_000), "claude-test-2-20250101", table),
  ).toBe(4);
  expect(estimateUsage(tokens(1_000_000), "my-local-model", table)).toBe(0.5);
  expect(status.own).toEqual({
    count: 2,
    from: "settings",
    models: {
      "claude-test-2-20250101": rates(4),
      "my-local-model": rates(0.5),
    },
  });
  // Emptied in Settings: no own rates, and the file entry stays ignored.
  settings.ui[USAGE_PRICE_RATES_SETTING_KEY] = { models: {} };
  ({ table, status } = await prices.current());
  expect(estimateUsage(tokens(1_000_000), "claude-test-1", table)).toBe(5);
  expect(status.own).toEqual({ count: 0, from: null, models: {} });
  expect(status.version).toBe("builtin-2026-12-01");
  await prices.close();
});

test("an own rate under a bare name beats the list's entry for every release", async () => {
  const { prices } = book({
    ui: {
      [USAGE_PRICE_RATES_SETTING_KEY]: {
        models: { "claude-test-2": rates(2) },
      },
    },
  });
  const { table } = await prices.current();
  expect(
    estimateUsage(tokens(1_000_000), "claude-test-2-20251101", table),
  ).toBe(2);
  await prices.close();
});

test("a malformed kept download is ignored", async () => {
  const { prices } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    kept: {
      version: 1,
      fetched_at: DAY0,
      date: "2026-12-20",
      models: { x: 1 },
    },
  });
  // No network in this book: the due download fails and the built-in list stays.
  expect((await prices.status()).list).toBe("built-in");
  await prices.close();
});

test("closing stops the schedule and a download in flight", async () => {
  const { prices, time, path } = book({
    ui: { [USAGE_PRICE_REFRESH_SETTING_KEY]: "on" },
    fetch: (_url, init) =>
      new Promise((_resolve, reject) =>
        init.signal!.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      ),
  });
  await prices.current();
  time.advance(0);
  await prices.close();
  expect(time.pending()).toBe(0);
  expect(existsSync(path)).toBe(false);
});

test("LiteLLM's file converts to first-party chat prices per million tokens", () => {
  const list = litellmPriceList({
    ...litellm(),
    "gemini/gemini-test": {
      litellm_provider: "gemini",
      mode: "chat",
      input_cost_per_token: 1.25e-6,
      output_cost_per_token: 1e-5,
      cache_read_input_token_cost: 1.25e-7,
    },
    "vertex_ai/claude-test-2": {
      litellm_provider: "vertex_ai-anthropic_models",
      mode: "chat",
      input_cost_per_token: 9e-6,
      output_cost_per_token: 9e-6,
    },
    "xai/grok-test": {
      litellm_provider: "xai",
      mode: "chat",
      input_cost_per_token: 9e-6,
      output_cost_per_token: 9e-6,
    },
    "grok-test": {
      litellm_provider: "xai",
      mode: "chat",
      input_cost_per_token: 2e-6,
      output_cost_per_token: 1e-5,
    },
    "text-embedding-test": {
      litellm_provider: "openai",
      mode: "embedding",
      input_cost_per_token: 1e-7,
      output_cost_per_token: 0,
    },
    "ft:gpt-test": {
      litellm_provider: "openai",
      mode: "chat",
      input_cost_per_token: 1e-6,
      output_cost_per_token: 1e-6,
    },
    "gpt-free": { litellm_provider: "openai", mode: "chat" },
  });
  if ("error" in list) throw new Error(list.error);
  expect(Object.keys(list.models).sort()).toEqual([
    "claude-test-2",
    "gemini-test",
    "gpt-test",
    "grok-test",
  ]);
  expect(list.models["claude-test-2"]).toEqual({
    input: 3,
    output: 15,
    cache_read: 0.3,
    cache_write: 3.75,
  });
  expect(list.models["gemini-test"]).toEqual({
    input: 1.25,
    output: 10,
    cache_read: 0.125,
    cache_write: 1.25,
  });
  // The bare entry wins over a provider-prefixed one, in either order.
  expect(list.models["grok-test"]!.input).toBe(2);
});
