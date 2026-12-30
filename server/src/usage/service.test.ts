import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { expect, test } from "bun:test";
import { WorldUsageService } from "./service";
import { usageDigest, type RuntimeUsage } from "./host";
import { parseUsagePrices, estimateUsage } from "./totals";
import type { WorldSnapshotResult } from "../world/snapshot";
import { systemScheduler } from "../service/ports";
import { emptyOfficeObservability } from "../world/observability";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectHarnessUsage } from "./collector";
import { createUsageProjection } from "./projection";
import { createRuntimeUsage } from "./host";
import type { UsageAccountHarness } from "./account";

const at = Date.parse("2026-11-01T12:00:00Z");
const row = (session = "session-a", day = "2026-11-01") => ({
  harness: "claude",
  day,
  model: "synthetic-model",
  session_key: usageDigest(`claude\0${session}`),
  file_keys: [],
  partial: false,
  responses: 1,
  tokens: { input: 10, cache_read: 5, cache_write: 2, output: 3, reasoning: 0 },
  first_at: at - 200,
  last_at: at - 100,
});
const agent = {
  agent: "claude",
  pane_id: "p1",
  tab_id: "t1",
  workspace_id: "w1",
  terminal_id: "term1",
  agent_session: { kind: "id", value: "session-a" },
};
function value(): RuntimeUsage {
  return {
    rows: [row()],
    truncated: false,
    unsupported: [],
    sources: ["claude", "codex", "pi", "gemini"].map((harness) => ({
      harness,
      state: harness === "claude" ? "available" : "missing",
    })),
    bindings: [
      {
        harness: "claude",
        session_key: row().session_key,
        file_key: null,
        pane_id: "p1",
        tab_id: "t1",
        workspace_id: "w1",
      },
    ],
  };
}

function setup(
  hosts = ["alpha"],
  collectionMs = 20_000,
  hostScope?: (id: string) => string,
  waitMs = 100,
) {
  let now = at,
    generation = 1,
    ready = true,
    serial = 0;
  let data = value(),
    agents = [agent],
    calls = 0;
  let inventory: Record<string, unknown>[] | undefined;
  let read: (
    signal: AbortSignal,
    accounts: UsageAccountHarness[],
    now: number,
  ) => Promise<RuntimeUsage> = async () => structuredClone(data);
  const asked: UsageAccountHarness[][] = [];
  const runtime = {
    ...herdrRuntimeFixture({
      call: async () => ({ agents: inventory ?? agents }),
    }),
    usage: async (
      _agents: unknown,
      readAt: number,
      _isCurrent: () => boolean,
      signal: AbortSignal,
      accounts: UsageAccountHarness[] = [],
    ) => {
      calls++;
      asked.push(accounts);
      return read(signal, accounts, readAt);
    },
  };
  const options: ConstructorParameters<typeof WorldUsageService>[0] & {
    ids: { issue(): Promise<string> };
  } = {
    incarnation: "synthetic-incarnation",
    now: () => now,
    scheduler: systemScheduler,
    waitMs,
    collectionMs,
    hostScope,
    ids: { issue: async () => `usage_${++serial}` },
    connections: {
      list: () =>
        hosts.map((id) => ({
          id,
          generation,
          label: id,
          source: "test",
          is_default: id === hosts[0],
          state: ready ? "ready" : "disconnected",
        })),
      readyRuntimeLease: () => {
        if (!ready) return null;
        const captured = generation;
        return {
          generation: captured,
          runtime,
          isCurrent: () => ready && captured === generation,
        };
      },
    },
    topology: async () =>
      ({
        connections: hosts.map((connection_id) => ({
          connection_id,
          generation,
          snapshot_generation: generation,
          stale: false,
          actionable: true,
          snapshot: { agents },
        })),
      }) as unknown as WorldSnapshotResult,
    prices: async () => ({
      table: parseUsagePrices({
        version: "synthetic-v1",
        models: {
          "synthetic-model": {
            input: 2,
            cache_read: 1,
            cache_write: 3,
            output: 4,
          },
        },
      }),
      status: null,
    }),
    telemetry: async () => ({
      ...emptyOfficeObservability(),
      health: "available",
      totalUsage: 999,
      observedAt: now,
      windowSeconds: 86400,
    }),
  };
  const service = new WorldUsageService(options);
  return {
    service,
    calls: () => calls,
    /** The harness logins each read asked, in order. */
    asked: () => asked,
    idsIssued: () => serial,
    data: (v: RuntimeUsage) => {
      data = v;
    },
    advance: (ms: number) => {
      now += ms;
    },
    offline: () => {
      ready = false;
    },
    replace: () => {
      generation++;
      for (const id of hosts)
        service.connectionStatus({ id, generation, state: "ready" });
    },
    inventory: (v: Record<string, unknown>[]) => {
      inventory = v;
    },
    agents: (v: typeof agents) => {
      agents = v;
    },
    read: (fn: typeof read) => {
      read = fn;
    },
  };
}

test("same-known-host connections count numeric usage once and conflicting claims stay unattributed", async () => {
  const s = setup(["tui", "core"], 20_000, () => "same-host");
  try {
    const usage = await s.service.get();
    expect(usage.total.total_tokens).toBe(20);
    expect(usage.entities).toHaveLength(1);
    expect(usage.entities[0]?.pane_id).toBeNull();
    expect(usage.sources).toHaveLength(8);
  } finally {
    await s.service.close();
  }
});

test("analytics internal read retains all details while public usage read stays bounded", async () => {
  const s = setup();
  s.data({
    ...value(),
    rows: Array.from({ length: 150 }, (_, i) => row(`session-${i}`)),
  });
  try {
    expect((await s.service.get()).entities).toHaveLength(128);
    expect((await s.service.get({}, false)).entities).toHaveLength(150);
  } finally {
    await s.service.close();
  }
});

test("shared read returns view-neutral entities and all four attribution rollups without OTel double count", async () => {
  const s = setup();
  const result = await s.service.get();
  expect(result.total).toMatchObject({
    total_tokens: 20,
    records: 1,
    unpriced_records: 0,
  });
  expect(result.entities[0]).toMatchObject({
    connector: "harness-log",
    pane_id: "p1",
    workspace_id: "w1",
    connection_id: "alpha",
    connection_generation: 1,
    price_table_version: "synthetic-v1",
    estimated_cost_usd: 0.000043,
  });
  expect(result.rollups.map((r) => r.level)).toEqual([
    "host",
    "workspace",
    "tab",
    "pane",
  ]);
  expect(result.telemetry).toMatchObject({
    included_in_totals: false,
    total_tokens: 999,
  });
  expect(
    result.sources.find((s) => s.harness === "pi")?.last_success_at,
  ).toBeNull();
  expect((await s.service.get()).entities[0]?.id).toBe(result.entities[0]?.id);
  expect(s.calls()).toBe(1);
  await s.service.close();
});

test("usage reads derive stable IDs without allocating durable records", async () => {
  const s = setup(),
    first = await s.service.get();
  expect(s.idsIssued()).toBe(0);
  expect(first.entities[0]?.id).toMatch(/^usage_[a-f0-9]{64}$/);
  s.advance(31_000);
  expect((await s.service.get()).entities[0]?.id).toBe(first.entities[0]?.id);
  expect(s.idsIssued()).toBe(0);
  await s.service.close();
});

test("unlinked and multiply claimed sessions count only once at host level", async () => {
  for (const duplicate of [false, true]) {
    const s = setup(),
      data = value();
    data.bindings = duplicate
      ? [
          ...data.bindings,
          { ...data.bindings[0]!, pane_id: "p2", tab_id: "t2" },
        ]
      : [];
    s.data(data);
    const result = await s.service.get();
    expect(result.entities[0]?.pane_id).toBeNull();
    expect(result.unattributed.total_tokens).toBe(20);
    expect(result.rollups.map((r) => r.level)).toEqual(["host"]);
    await s.service.close();
  }
});

test("equal native sessions on distinct hosts remain isolated", async () => {
  const s = setup(["alpha", "beta"]);
  const result = await s.service.get();
  expect(result.total.total_tokens).toBe(40);
  expect(new Set(result.entities.map((r) => r.id)).size).toBe(2);
  expect(result.entities.map((r) => r.connection_id)).toEqual([
    "alpha",
    "beta",
  ]);
  await s.service.close();
});

test("failed hosts retain bounded stale observations outside fresh totals", async () => {
  const s = setup();
  await s.service.get();
  s.offline();
  const result = await s.service.get();
  expect(result.entities[0]).toMatchObject({ state: "stale", pane_id: null });
  expect(result.sources[0]?.state).toBe("stale");
  expect(result.total).toMatchObject({
    records: 0,
    total_tokens: 0,
    estimated_cost_usd: null,
  });
  await s.service.close();
});

test("a removed log keeps its last bounded observation stale rather than fresh zero", async () => {
  const s = setup();
  await s.service.get();
  s.advance(31_000);
  s.data({
    ...value(),
    rows: [],
    sources: value().sources.map((source) => ({ ...source, state: "missing" })),
  });
  const result = await s.service.get();
  expect(result.entities[0]?.state).toBe("stale");
  expect(result.total.records).toBe(0);
  expect(result.sources[0]?.state).toBe("missing");
  await s.service.close();
});

test("subscription limits are per host, age to stale, survive a failed read as stale and never read zero", async () => {
  const s = setup(["alpha", "beta"]);
  const windows = [
    { window_minutes: 300, used_percent: 40, resets_at: at + 3_600_000 },
    { window_minutes: 10080, used_percent: 92, resets_at: at + 86_400_000 },
  ];
  s.data({
    ...value(),
    limits: [
      {
        harness: "codex",
        at: at - 60_000,
        source: "codex-session-log",
        windows,
      },
    ],
  });
  // Nothing read yet: the Observatory's sections have no limits to count.
  expect(s.service.lastLimits()).toBeNull();
  let heard = 0;
  const stop = s.service.onLimits(() => {
    heard += 1;
  });
  const first = await s.service.get();
  expect(first.limits).toHaveLength(4);
  // Each read keeps its limits for the sections and tells who listens.
  expect(heard).toBe(1);
  expect(s.service.lastLimits()?.limits).toEqual(first.limits);
  stop();
  expect(
    first.limits.filter((l) => l.harness === "codex").map((l) => l.state),
  ).toEqual(["available", "available"]);
  expect(first.limits[0]).toEqual({
    connection_id: "alpha",
    connection_generation: 1,
    harness: "codex",
    state: "available",
    source: "codex-session-log",
    reason: null,
    needs_sign_in: false,
    observed_at: at - 60_000,
    windows,
    reached: null,
  });
  // Claude has no observation on this host yet: missing, not zero or full.
  expect(first.limits[1]).toMatchObject({
    harness: "claude",
    state: "missing",
    source: null,
    windows: [],
    reached: null,
  });
  // A failed read keeps the last numbers, labelled stale.
  s.advance(31_000);
  s.read(async () => {
    throw new Error("PRIVATE_PROVIDER_ERROR");
  });
  const failed = await s.service.get();
  expect(failed.limits[0]).toMatchObject({
    state: "stale",
    windows,
  });
  expect(JSON.stringify(failed)).not.toContain("PRIVATE_PROVIDER_ERROR");
  // A successful read without observations is missing, not zero or full.
  s.read(async () => structuredClone({ ...value(), limits: [] }));
  s.advance(31_000);
  const missing = await s.service.get();
  expect(missing.limits[0]).toMatchObject({
    state: "missing",
    observed_at: null,
    windows: [],
  });
  // Past its window's reset the observation is stale.
  s.read(async () =>
    structuredClone({
      ...value(),
      limits: [
        {
          harness: "codex",
          at: at - 60_000,
          source: "codex-session-log",
          windows,
        },
      ],
    }),
  );
  s.advance(3_600_000);
  expect((await s.service.get()).limits[0]?.state).toBe("stale");
  await s.service.close();
});

test("a partial read keeps the newer cached limits stale instead of older numbers", async () => {
  const s = setup();
  const limit = (offset: number, used: number) => ({
    harness: "codex",
    source: "codex-session-log" as const,
    at: at + offset,
    windows: [
      { window_minutes: 300, used_percent: used, resets_at: at + 3_600_000 },
    ],
  });
  const withCodex = (
    state: "available" | "partial",
    limits: ReturnType<typeof limit>[],
  ) =>
    structuredClone({
      ...value(),
      sources: value().sources.map((source) =>
        source.harness === "codex" ? { ...source, state } : source,
      ),
      limits,
    });
  s.read(async () => withCodex("available", [limit(-60_000, 95)]));
  const first = await s.service.get();
  expect(first.limits[0]).toMatchObject({ state: "available" });
  expect(first.limits[0]!.windows[0]!.used_percent).toBe(95);
  // The newest rollout fails; another rollout still holds an older 5 % read.
  s.advance(31_000);
  s.read(async () => withCodex("partial", [limit(-600_000, 5)]));
  const partial = await s.service.get();
  expect(partial.limits[0]).toMatchObject({
    state: "stale",
    observed_at: at - 60_000,
  });
  expect(partial.limits[0]!.windows[0]!.used_percent).toBe(95);
  // A partial read that does establish a newer observation replaces it.
  s.advance(31_000);
  s.read(async () => withCodex("partial", [limit(30_000, 50)]));
  const newer = await s.service.get();
  expect(newer.limits[0]).toMatchObject({
    state: "available",
    observed_at: at + 30_000,
  });
  await s.service.close();
});

test("Claude limits come from the status line tap or a refusal, and a refusal ages out at its reset", async () => {
  const s = setup();
  const windows = [
    { window_minutes: 300, used_percent: 87, resets_at: at + 3_600_000 },
  ];
  s.read(async () =>
    structuredClone({
      ...value(),
      limits: [
        {
          harness: "claude",
          at: at - 60_000,
          source: "claude-status-line",
          windows,
        },
      ],
    }),
  );
  expect((await s.service.get()).limits[1]).toEqual({
    connection_id: "alpha",
    connection_generation: 1,
    harness: "claude",
    state: "available",
    source: "claude-status-line",
    reason: null,
    needs_sign_in: false,
    observed_at: at - 60_000,
    windows,
    reached: null,
  });
  const reached = { window_minutes: 300, resets_at: at + 600_000 };
  s.advance(31_000);
  s.read(async () =>
    structuredClone({
      ...value(),
      limits: [
        {
          harness: "claude",
          at: at,
          source: "claude-transcript",
          windows: [],
          reached,
        },
      ],
    }),
  );
  expect((await s.service.get()).limits[1]).toMatchObject({
    state: "available",
    source: "claude-transcript",
    windows: [],
    reached,
  });
  // Once its reset passes, the refusal no longer says anything current.
  s.advance(600_000);
  expect((await s.service.get()).limits[1]).toMatchObject({
    state: "stale",
    reached,
  });
  await s.service.close();
});

test("retired collector results cannot attach to a replacement runtime", async () => {
  const s = setup(),
    pending = Promise.withResolvers<RuntimeUsage>();
  s.read(() => pending.promise);
  const response = s.service.get();
  await Promise.resolve();
  await Promise.resolve();
  expect(s.calls()).toBe(1);
  s.replace();
  pending.resolve(value());
  expect((await response).entities).toEqual([]);
  await s.service.close();
});

test("topology changes invalidate cached attribution without throwing away host usage", async () => {
  const s = setup();
  await s.service.get();
  s.agents([{ ...agent, terminal_id: "replacement-terminal" }]);
  const result = await s.service.get();
  expect(result.entities[0]?.pane_id).toBeNull();
  expect(result.total.total_tokens).toBe(20);
  await s.service.close();
});

test("UTC midnight resets today while seven-day rows survive the query reset", async () => {
  const s = setup();
  await s.service.get();
  s.advance(12 * 60 * 60 * 1000 + 1);
  expect((await s.service.get()).total.total_tokens).toBe(0);
  expect((await s.service.get({ window: "7d" })).total.total_tokens).toBe(20);
  await expect(s.service.get({ window: "forever" })).rejects.toThrow(
    "today or 7d",
  );
  await s.service.close();
});

test("admission and aggregate frames are bounded and clipping is visible", async () => {
  const s = setup(),
    data = value();
  data.rows = Array.from({ length: 1024 }, (_, i) => row(`session-${i}`));
  s.data(data);
  const result = await s.service.get();
  expect(result.details_truncated).toBe(true);
  expect(result.entities.length).toBeLessThanOrEqual(128);
  expect(result.total.records).toBe(1024);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(1024 * 1024);
  await s.service.close();
});

test("a slow connector returns explicit refreshing state and concurrent reads coalesce", async () => {
  const s = setup(),
    pending = Promise.withResolvers<RuntimeUsage>();
  s.read(() => pending.promise);
  const first = await s.service.get();
  expect(first.entities).toEqual([]);
  expect(first.sources.every((source) => source.refreshing)).toBe(true);
  const second = s.service.get();
  pending.resolve(value());
  expect((await second).total.total_tokens).toBe(20);
  expect(s.calls()).toBe(1);
  await s.service.close();
});

test("one refresh keeps reading a busy week while each pass reads further back", async () => {
  // The read returns once every pass ends: no fixed wait decides completion.
  const s = setup(["alpha"], 20_000, undefined, 600_000);
  let reach = [64, 128, 140];
  const passes: number[] = [];
  s.read(async () => {
    const read = reach[Math.min(passes.length, reach.length - 1)]!;
    passes.push(read);
    return {
      ...value(),
      sources: value().sources.map((source) =>
        source.harness === "claude"
          ? {
              ...source,
              logs: { read, skipped: 140 - read, since: null, listed: true },
            }
          : source,
      ),
    };
  });
  const first = await s.service.get();
  // Read until the week was covered, then stop.
  expect(passes).toEqual([64, 128, 140]);
  expect(first.sources.find((x) => x.harness === "claude")?.logs).toEqual({
    read: 140,
    skipped: 0,
    since: null,
    listed: true,
  });
  expect(first.sources[0]?.refreshing).toBe(false);

  // A pass that reads no further (a changing log, a bound) ends the refresh;
  // the next read tries again, once, when it again reads no further.
  s.advance(31_000);
  passes.length = 0;
  reach = [100];
  await s.service.get();
  expect(passes).toEqual([100]);
  s.advance(31_000);
  passes.length = 0;
  await s.service.get();
  expect(passes).toEqual([100]);

  // However far a week still has to go, one refresh runs at most 8 passes.
  s.advance(31_000);
  passes.length = 0;
  reach = Array.from({ length: 20 }, (_, i) => 101 + i);
  const capped = await s.service.get();
  expect(passes).toHaveLength(8);
  expect(capped.sources.find((x) => x.harness === "claude")?.logs?.read).toBe(
    108,
  );
  await s.service.close();
});

test("closing the service ends a refresh between its passes", async () => {
  const s = setup(["alpha"], 20_000, undefined, 600_000);
  const second = Promise.withResolvers<void>();
  let calls = 0;
  s.read((signal) => {
    calls++;
    if (calls === 1)
      return Promise.resolve({
        ...value(),
        sources: value().sources.map((source) =>
          source.harness === "claude"
            ? {
                ...source,
                logs: { read: 64, skipped: 76, since: null, listed: true },
              }
            : source,
        ),
      });
    second.resolve();
    return new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(new Error("cancelled")), {
        once: true,
      }),
    );
  });
  const response = s.service.get();
  await second.promise;
  await s.service.close();
  await response;
  expect(calls).toBe(2);
});

test("price table validation preserves unknown cost and never bills reasoning twice", () => {
  const table = parseUsagePrices({
    version: "synthetic-v1",
    models: { m: { input: 2, cache_read: 1, cache_write: 3, output: 4 } },
  });
  expect(
    estimateUsage(
      { input: 10, cache_read: 5, cache_write: 2, output: 3, reasoning: 3 },
      "m",
      table,
    ),
  ).toBe(0.000043);
  expect(estimateUsage(row().tokens, "unknown-model", table)).toBeNull();
  expect(
    parseUsagePrices({
      version: "v1",
      models: { m: { input: -1, output: 0, cache_read: 0, cache_write: 0 } },
    }),
  ).toBeNull();
  expect(
    parseUsagePrices({
      version: "v1",
      models: {
        m: { input: 1, output: Infinity, cache_read: 0, cache_write: 0 },
      },
    }),
  ).toBeNull();
});

test("service cancellation drains shutdown and replaces a generation without releasing its blocked source", async () => {
  const s = setup(),
    started = Promise.withResolvers<void>();
  let oldSignal: AbortSignal | undefined;
  s.read((signal) => {
    if (oldSignal) return Promise.resolve(value());
    oldSignal = signal;
    started.resolve();
    return new Promise((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(new Error("cancelled")), {
        once: true,
      }),
    );
  });
  const old = s.service.get();
  await started.promise;
  s.replace();
  expect(oldSignal?.aborted).toBe(true);
  expect((await s.service.get()).entities[0]?.connection_generation).toBe(2);
  await old;
  const nextStarted = Promise.withResolvers<void>();
  let aborted = false;
  s.advance(31_000);
  s.read(
    (signal) =>
      new Promise((_resolve, reject) => {
        nextStarted.resolve();
        signal.addEventListener(
          "abort",
          () => {
            aborted = true;
            reject(new Error("cancelled"));
          },
          { once: true },
        );
      }),
  );
  const response = s.service.get();
  await nextStarted.promise;
  await s.service.close();
  expect(aborted).toBe(true);
  expect((await response).entities).toEqual([]);
  await expect(s.service.get()).rejects.toThrow("closed");
});

test("preambles and copied files keep exact ID attribution through the collector, runtime and service", async () => {
  const root = await fs.mkdtemp(join(tmpdir(), "usage-binding-")),
    s = setup();
  const directory = join(root, ".claude", "projects", "synthetic");
  await fs.mkdir(directory, { recursive: true });
  const records = [
    {
      type: "file-history-snapshot",
      snapshot: { content: "PRIVATE_SENTINEL" },
    },
    {
      type: "assistant",
      sessionId: "session-a",
      timestamp: new Date(at - 100).toISOString(),
      message: {
        id: "response-a",
        model: "synthetic-model",
        content: "PRIVATE_SENTINEL",
        usage: { input_tokens: 10, output_tokens: 3 },
      },
    },
  ];
  for (const file of ["original.jsonl", "copy.jsonl"])
    await fs.writeFile(
      join(directory, file),
      records.map((record) => JSON.stringify(record)).join("\n") + "\n",
    );
  const usage = createRuntimeUsage({
    collect: (options) =>
      collectHarnessUsage(options, createUsageProjection, {
        fs,
        home: root,
        env: {},
        join,
        hash: usageDigest,
      }),
  });
  s.read((signal) => usage([agent], at, () => true, signal));
  try {
    const result = await s.service.get();
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0]).toMatchObject({
      pane_id: "p1",
      tab_id: "t1",
      workspace_id: "w1",
      total_tokens: 13,
    });
    const text = JSON.stringify(result);
    for (const privateValue of [
      root,
      "session-a",
      "response-a",
      "PRIVATE_SENTINEL",
    ])
      expect(text).not.toContain(privateValue);
  } finally {
    await s.service.close();
    await usage.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("a source deadline retains prior numbers as stale and reports the failed refresh", async () => {
  const s = setup(["alpha"], 5);
  await s.service.get();
  s.advance(31_000);
  s.read(
    (signal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(new Error("cancelled")), {
          once: true,
        }),
      ),
  );
  const result = await s.service.get();
  expect(result.entities[0]?.state).toBe("stale");
  expect(result.sources[0]?.state).toBe("unavailable");
  expect(result.total.records).toBe(0);
  await s.service.close();
});

test.each(["current", "ambiguous", "old-conflict", "old-unrelated"])(
  "Codex prefix attribution uses all session identities independently of numeric retention: %s",
  async (scenario) => {
    const root = await fs.mkdtemp(join(tmpdir(), "usage-prefix-")),
      s = setup();
    const currentId = "11111111-1111-4111-8111-111111111111",
      otherId = currentId.slice(0, -1) + "2";
    const currentAgent = {
      ...agent,
      agent: "codex",
      terminal_title: `${currentId.slice(0, 29)}...`,
      agent_session: { kind: "id", value: currentId },
    };
    s.agents([currentAgent]);
    const write = async (id: string, when: number, archived: boolean) => {
      const directory = join(
        root,
        ".codex",
        archived ? "archived_sessions" : "sessions",
        "synthetic",
      );
      await fs.mkdir(directory, { recursive: true });
      const path = join(directory, `${id}.jsonl`);
      const records = [
        { type: "session_meta", payload: { id } },
        { type: "turn_context", payload: { model: "synthetic-model" } },
        {
          type: "event_msg",
          timestamp: new Date(when).toISOString(),
          payload: {
            type: "token_count",
            info: {
              total_token_usage: { input_tokens: 10, output_tokens: 0 },
              last_token_usage: { input_tokens: 10, output_tokens: 0 },
            },
          },
          content: "PRIVATE_SENTINEL",
        },
      ];
      await fs.writeFile(
        path,
        records.map((record) => JSON.stringify(record)).join("\n") + "\n",
      );
      await fs.utimes(path, new Date(when), new Date(when));
    };
    await write(
      currentId,
      scenario === "old-conflict" ? at - 8 * 86_400_000 : at - 100,
      scenario === "old-conflict",
    );
    if (scenario === "ambiguous" || scenario === "old-conflict")
      await write(otherId, at - 100, false);
    if (scenario === "old-unrelated")
      await write(
        "22222222-2222-4222-8222-222222222222",
        at - 8 * 86_400_000,
        true,
      );
    const usage = createRuntimeUsage({
      collect: (options) =>
        collectHarnessUsage(options, createUsageProjection, {
          fs,
          home: root,
          env: {},
          join,
          hash: usageDigest,
        }),
    });
    s.read((signal) => usage([currentAgent], at, () => true, signal));
    try {
      const result = await s.service.get(),
        ambiguous = scenario === "ambiguous" || scenario === "old-conflict";
      const total = scenario === "ambiguous" ? 20 : 10;
      expect(result.total.total_tokens).toBe(total);
      expect(result.unattributed.total_tokens).toBe(ambiguous ? total : 0);
      expect(
        result.entities.every(
          (entity) => entity.pane_id === (ambiguous ? null : "p1"),
        ),
      ).toBe(true);
      expect(
        result.sources.find((source) => source.harness === "codex")?.state,
      ).toBe("available");
      expect(result.truncated).toBe(false);
      expect(
        result.entities.every((entity) => entity.day === "2026-11-01"),
      ).toBe(true);
      const serialized = JSON.stringify(result);
      for (const privateValue of [root, currentId, otherId, "PRIVATE_SENTINEL"])
        expect(serialized).not.toContain(privateValue);
    } finally {
      await s.service.close();
      await usage.close();
      await fs.rm(root, { recursive: true, force: true });
    }
  },
);

test("one native revalidation preserves changed, new and previously unlinked claims", async () => {
  const unlinked = {
    ...agent,
    pane_id: "p2",
    terminal_id: "term2",
    agent_session: null,
  };
  for (const before of [[agent], [agent, unlinked]]) {
    const s = setup();
    s.agents(before as (typeof agent)[]);
    s.inventory([agent, { ...unlinked, agent_session: agent.agent_session }]);
    expect((await s.service.get()).entities[0]?.pane_id).toBeNull();
    await s.service.close();
  }
  const s = setup();
  s.inventory([{ ...agent, terminal_id: "replacement" }]);
  expect((await s.service.get()).entities[0]?.pane_id).toBeNull();
  await s.service.close();
});

test("an unreadable status line reading keeps the last Claude numbers stale through the collector", async () => {
  const s = setup();
  const home = await fs.mkdtemp(join(tmpdir(), "usage-claude-tap-read-"));
  const dir = join(home, ".cache", "herdr-world");
  await fs.mkdir(dir, { recursive: true });
  const windows = [
    { window_minutes: 300, used_percent: 87, resets_at: at + 3_600_000 },
  ];
  await fs.writeFile(
    join(dir, "claude-status-line.json"),
    JSON.stringify({ version: 1, at: at - 60_000, windows }),
  );
  let denied = false;
  const denying = {
    ...fs,
    readFile: (async (path: string, encoding: BufferEncoding) => {
      if (denied && path.endsWith("claude-status-line.json"))
        throw Object.assign(new Error("denied"), { code: "EACCES" });
      return fs.readFile(path, encoding);
    }) as typeof fs.readFile,
  };
  s.read(async () => ({
    ...(await collectHarnessUsage({ now: at }, createUsageProjection, {
      fs: denying,
      home,
      env: { CLAUDE_CONFIG_DIR: join(home, ".claude") },
      join,
      hash: usageDigest,
    })),
    bindings: [],
    unsupported: [],
  }));
  try {
    expect((await s.service.get()).limits[1]).toMatchObject({
      harness: "claude",
      state: "available",
      windows,
    });
    denied = true;
    s.advance(31_000);
    expect((await s.service.get()).limits[1]).toMatchObject({
      harness: "claude",
      state: "stale",
      observed_at: at - 60_000,
      windows,
    });
  } finally {
    await s.service.close();
    await fs.rm(home, { recursive: true, force: true });
  }
});

test("busy multi-host windows keep all collected totals beyond the detail budget", async () => {
  const s = setup(["alpha", "beta"]);
  const data = value();
  data.truncated = true; // A bounded log scan must not erase valid bindings.
  data.rows = Array.from({ length: 300 }, (_, i) => ({
    ...row(
      i === 160 ? "session-a" : `loose-${i}`,
      i < 160 ? "2026-10-31" : "2026-11-01",
    ),
    model: i % 3 ? "synthetic-model" : "unlisted-model",
    harness: i % 2 ? "codex" : "claude",
  }));
  s.data(data);
  const today = await s.service.get();
  const week = await s.service.get({ window: "7d" });
  expect(today.total.total_tokens).toBe(140 * 20 * 2);
  expect(week.total.total_tokens).toBe(300 * 20 * 2);
  expect(week.total.total_tokens).toBeGreaterThanOrEqual(
    today.total.total_tokens,
  );
  for (const snapshot of [today, week]) {
    const hosts = snapshot.rollups.filter((r) => r.level === "host");
    expect(hosts).toHaveLength(2);
    expect(hosts.reduce((sum, h) => sum + h.total_tokens, 0)).toBe(
      snapshot.total.total_tokens,
    );
    expect(
      hosts.every((h) => h.total_tokens <= snapshot.total.total_tokens),
    ).toBe(true);
    // Only one session has a current pane; bounded source coverage does not
    // invalidate the independently revalidated session-a claim.
    expect(snapshot.unattributed.total_tokens).toBe(
      snapshot.total.total_tokens - 40,
    );
    // Some rows are unpriced: the total is the priced rows' subtotal and
    // counts the unpriced ones, so every view can say it is partial (#1918).
    expect(snapshot.total.unpriced_records).toBeGreaterThan(0);
    expect(snapshot.total.unpriced_records).toBeLessThan(
      snapshot.total.records,
    );
    expect(snapshot.total.estimated_cost_usd).toBeGreaterThan(0);
    expect(Buffer.byteLength(JSON.stringify(snapshot))).toBeLessThanOrEqual(
      768 * 1024,
    );
  }
  await s.service.close();
});

test("a new seven-day read supplies today's summary from the same observation", async () => {
  const s = setup();
  s.data({ ...value(), rows: [row("session-a", "2026-10-31"), row()] });
  const week = await s.service.get({ window: "7d" });
  const today = await s.service.get();
  expect(week.today).toMatchObject({
    total: today.total,
    unattributed: today.unattributed,
    rollups: today.rollups,
  });
  s.advance(12 * 3_600_000); // Exactly UTC midnight, within the same cache owner.
  const midnight = await s.service.get({ window: "7d" });
  expect(midnight.today!.total.records).toBe(0);
  expect(midnight.total.total_tokens).toBe(40);
  await s.service.close();
});

test("changing activity titles does not erase otherwise identical pane claims", async () => {
  const s = setup();
  s.inventory([{ ...agent, terminal_title: "Working on a synthetic task" }]);
  const result = await s.service.get();
  expect(result.entities[0]?.pane_id).toBe("p1");
  expect(result.unattributed.records).toBe(0);
  await s.service.close();
});

test("one failed host stays outside both current windows while the other remains counted", async () => {
  const s = setup(["alpha", "beta"]);
  await s.service.get();
  s.advance(31_000);
  let reads = 0;
  s.read(async () => {
    if (++reads % 2 === 0) throw new Error("unavailable synthetic host");
    return value();
  });
  const week = await s.service.get({ window: "7d" });
  expect(week.total.total_tokens).toBe(20);
  expect(week.today!.total.total_tokens).toBe(20);
  expect(week.entities.find((e) => e.connection_id === "beta")?.state).toBe(
    "stale",
  );
  expect(
    week.rollups.filter((r) => r.level === "host").map((r) => r.total_tokens),
  ).toEqual([20, 0]);
  await s.service.close();
});

test("a pane's context bar needs a fresh, unique current-session match", async () => {
  const context = (at: number, used: number, model = "claude-opus-4-5") => ({
    harness: "claude",
    session_key: row().session_key,
    file_keys: [],
    at,
    model,
    used_tokens: used,
    window_tokens: null,
  });
  const s = setup(),
    data = value();
  // An older file of the same session never replaces the newest prompt.
  data.contexts = [context(at - 100, 144_000), context(at - 500, 9)];
  s.data(data);
  expect((await s.service.get()).contexts).toEqual([
    {
      connection_id: "alpha",
      connection_generation: 1,
      workspace_id: "w1",
      tab_id: "t1",
      pane_id: "p1",
      harness: "claude",
      model: "claude-opus-4-5",
      used_tokens: 144_000,
      window_tokens: 200_000,
      observed_at: at - 100,
    },
  ]);
  // An unknown model keeps its numbers but has no window, so no bar.
  s.data({ ...data, contexts: [context(at - 100, 10, "unknown")] });
  s.advance(31_000);
  expect((await s.service.get()).contexts?.[0]?.window_tokens).toBeNull();
  // Duplicate claims and failed hosts attribute nothing.
  s.data({
    ...data,
    bindings: [
      ...data.bindings,
      { ...data.bindings[0]!, pane_id: "p2", tab_id: "t2" },
    ],
  });
  s.advance(31_000);
  expect((await s.service.get()).contexts).toEqual([]);
  s.offline();
  expect((await s.service.get()).contexts).toEqual([]);
  await s.service.close();
});

const accountWindows = (used: number, readAt: number) => [
  { window_minutes: 300, used_percent: used, resets_at: readAt + 3_600_000 },
  {
    window_minutes: 10080,
    used_percent: used + 10,
    resets_at: readAt + 86_400_000,
  },
];

test("a harness's own login is asked at most every 5 minutes per host, 15 after a refusal, and only while usage is read", async () => {
  // Two connections known to read the same host share one schedule.
  const s = setup(["tui", "core"], 20_000, () => "same-host");
  s.read(async (_signal, accounts, readAt) =>
    structuredClone({
      ...value(),
      accounts: accounts.map((harness) =>
        harness === "codex"
          ? {
              harness,
              state: "read" as const,
              limit: {
                at: readAt,
                source: "codex-account" as const,
                windows: accountWindows(30, readAt),
              },
            }
          : { harness, state: "sign-in" as const },
      ),
    }),
  );
  try {
    const first = await s.service.get();
    const asked = () => s.asked().flat();
    expect(asked().sort()).toEqual(["claude", "codex"]);
    // Both connections show the one reading; neither asked twice.
    for (const id of ["tui", "core"]) {
      expect(
        first.limits.find(
          (l) => l.connection_id === id && l.harness === "codex",
        ),
      ).toMatchObject({ state: "available", source: "codex-account" });
      expect(
        first.limits.find(
          (l) => l.connection_id === id && l.harness === "claude",
        ),
      ).toMatchObject({
        state: "missing",
        windows: [],
        needs_sign_in: true,
        reason: expect.stringContaining("Claude Code's sign-in"),
      });
    }
    // Further reads within 5 minutes ask nothing and keep the reading.
    for (let i = 0; i < 9; i++) {
      s.advance(31_000);
      const later = await s.service.get();
      expect(later.limits[0]).toMatchObject({ source: "codex-account" });
    }
    expect(asked()).toHaveLength(2);
    // Five minutes after the reading (past the host's 30 s read throttle),
    // only Codex is asked again.
    s.advance(5 * 60_000 - 9 * 31_000 + 10_000);
    await s.service.get();
    expect(asked().slice(2)).toEqual(["codex"]);
    // Fifteen minutes after the refusal, Claude is asked again.
    s.advance(10 * 60_000);
    await s.service.get();
    expect(asked().slice(3).sort()).toEqual(["claude", "codex"]);
    // Without a usage read nothing is asked, however long it is.
    const before = asked().length;
    s.advance(60 * 60_000);
    expect(asked()).toHaveLength(before);
  } finally {
    await s.service.close();
  }
});

test("the newest limit reading wins between a harness's own login and its session log", async () => {
  const s = setup();
  let logAt = at - 60_000;
  s.read(async (_signal, accounts, readAt) =>
    structuredClone({
      ...value(),
      limits: [
        {
          harness: "codex" as const,
          at: logAt,
          source: "codex-session-log" as const,
          windows: accountWindows(70, logAt),
        },
      ],
      accounts: accounts.map((harness) =>
        harness === "codex"
          ? {
              harness,
              state: "read" as const,
              limit: {
                at: readAt,
                source: "codex-account" as const,
                windows: accountWindows(30, readAt),
              },
            }
          : { harness, state: "none" as const },
      ),
    }),
  );
  try {
    const first = (await s.service.get()).limits[0]!;
    expect(first).toMatchObject({ source: "codex-account", observed_at: at });
    expect(first.windows[0]!.used_percent).toBe(30);
    // A session log written after the account read replaces it.
    s.advance(60_000);
    logAt = at + 30_000;
    const newer = (await s.service.get()).limits[0]!;
    expect(newer).toMatchObject({
      source: "codex-session-log",
      observed_at: at + 30_000,
    });
    expect(newer.windows[0]!.used_percent).toBe(70);
    // Claude answered "none": no sign-in reason, just missing.
    expect((await s.service.get()).limits[1]).toMatchObject({
      harness: "claude",
      state: "missing",
      reason: null,
      needs_sign_in: false,
    });
  } finally {
    await s.service.close();
  }
});

test("a login that must sign in again drops its account reading and says so", async () => {
  const s = setup();
  let state: "read" | "signed-out" = "read";
  s.read(async (_signal, accounts, readAt) =>
    structuredClone({
      ...value(),
      accounts: accounts.map((harness) =>
        state === "read"
          ? {
              harness,
              state,
              limit: {
                at: readAt,
                source:
                  harness === "codex"
                    ? ("codex-account" as const)
                    : ("claude-account" as const),
                windows: accountWindows(20, readAt),
              },
            }
          : { harness, state },
      ),
    }),
  );
  try {
    const first = await s.service.get();
    expect(first.limits.map((l) => [l.harness, l.state, l.source])).toEqual([
      ["codex", "available", "codex-account"],
      ["claude", "available", "claude-account"],
    ]);
    state = "signed-out";
    s.advance(5 * 60_000);
    const signedOut = await s.service.get();
    for (const limit of signedOut.limits) {
      expect(limit).toMatchObject({ state: "missing", windows: [] });
      expect(limit.needs_sign_in).toBe(true);
      expect(limit.reason).toContain("not signed in");
    }
    // A reconnect keeps the schedule: it does not ask again early.
    s.replace();
    s.advance(31_000);
    const asked = s.asked().length;
    await s.service.get();
    expect(s.asked().slice(asked).flat()).toEqual([]);
  } finally {
    await s.service.close();
  }
});

test("account numbers kept after a failed refresh read stale until a reading succeeds", async () => {
  const s = setup();
  let answer: "read" | "failed" | "throw" = "read";
  s.read(async (_signal, accounts, readAt) => {
    if (answer === "throw") throw new Error("host collector failed");
    return structuredClone({
      ...value(),
      accounts: accounts.map((harness) =>
        harness === "claude" && answer === "read"
          ? {
              harness,
              state: "read" as const,
              limit: {
                at: readAt,
                source: "claude-account" as const,
                windows: accountWindows(20, readAt),
              },
            }
          : { harness, state: harness === "claude" ? answer : "none" },
      ) as RuntimeUsage["accounts"],
    });
  });
  const claude = async () =>
    (await s.service.get()).limits.find((l) => l.harness === "claude")!;
  try {
    expect(await claude()).toMatchObject({
      state: "available",
      source: "claude-account",
      observed_at: at,
    });
    // The endpoint answers 429 or the network fails: same numbers, stale.
    answer = "failed";
    s.advance(5 * 60_000);
    expect(await claude()).toMatchObject({
      state: "stale",
      source: "claude-account",
      observed_at: at,
      reason: null,
    });
    // Later reads that do not ask again keep it stale.
    s.advance(31_000);
    expect(await claude()).toMatchObject({ state: "stale", observed_at: at });
    // A successful reading supersedes it.
    answer = "read";
    s.advance(15 * 60_000);
    const renewed = await claude();
    expect(renewed).toMatchObject({ state: "available" });
    expect(renewed.observed_at).toBeGreaterThan(at);
    // The whole host collector fails while it asks: stale again, and after.
    answer = "throw";
    s.advance(5 * 60_000);
    expect(await claude()).toMatchObject({
      state: "stale",
      observed_at: renewed.observed_at,
    });
    s.advance(31_000);
    expect(await claude()).toMatchObject({
      state: "stale",
      observed_at: renewed.observed_at,
    });
  } finally {
    await s.service.close();
  }
});

test("a login that must sign in again marks older readings from any source as needing a sign-in", async () => {
  const s = setup();
  let state: "read" | "sign-in" = "read";
  let tapAt = at - 60_000;
  s.read(async (_signal, accounts, readAt) =>
    structuredClone({
      ...value(),
      limits: [
        {
          harness: "claude" as const,
          at: tapAt,
          source: "claude-status-line" as const,
          windows: accountWindows(50, tapAt),
        },
      ],
      accounts: accounts.map((harness) =>
        harness === "claude" && state === "read"
          ? {
              harness,
              state: "read" as const,
              limit: {
                at: readAt,
                source: "claude-account" as const,
                windows: accountWindows(20, readAt),
              },
            }
          : { harness, state: harness === "claude" ? state : "none" },
      ) as RuntimeUsage["accounts"],
    }),
  );
  const claude = async () =>
    (await s.service.get()).limits.find((l) => l.harness === "claude")!;
  try {
    expect(await claude()).toMatchObject({
      state: "available",
      source: "claude-account",
    });
    // The endpoint refuses the login; only an older tap reading is left.
    state = "sign-in";
    s.advance(5 * 60_000);
    const refused = await claude();
    expect(refused).toMatchObject({
      state: "stale",
      source: "claude-status-line",
      observed_at: at - 60_000,
    });
    expect(refused.needs_sign_in).toBe(true);
    expect(refused.reason).toContain("sign-in on this host has expired");
    // Claude Code draws its status line after the refusal: current again.
    s.advance(60_000);
    tapAt = at + 5 * 60_000 + 30_000;
    expect(await claude()).toMatchObject({
      state: "available",
      source: "claude-status-line",
      observed_at: tapAt,
      reason: null,
      needs_sign_in: false,
    });
    // That newer reading goes stale because the host goes offline, with no
    // new refusal: stale, but the superseded sign-in does not come back.
    s.offline();
    s.advance(61_000);
    expect(await claude()).toMatchObject({
      state: "stale",
      source: "claude-status-line",
      observed_at: tapAt,
      reason: null,
      needs_sign_in: false,
    });
  } finally {
    await s.service.close();
  }
});

test("a Codex login kept where World does not read it is unsupported with its reason, not a sign-out", async () => {
  const s = setup();
  let logged = false;
  s.read(async (_signal, accounts) =>
    structuredClone({
      ...value(),
      limits: logged
        ? [
            {
              harness: "codex" as const,
              at,
              source: "codex-session-log" as const,
              windows: accountWindows(10, at),
            },
          ]
        : [],
      accounts: accounts.map((harness) => ({
        harness,
        state: harness === "codex" ? ("store" as const) : ("none" as const),
      })),
    }),
  );
  try {
    const codex = (await s.service.get()).limits.find(
      (l) => l.harness === "codex",
    )!;
    expect(codex).toMatchObject({ state: "unsupported", windows: [] });
    expect(codex.reason).toContain("keyring");
    expect(codex.needs_sign_in).toBe(false);
    // Its session log still gives a current reading.
    logged = true;
    s.advance(31_000);
    expect(
      (await s.service.get()).limits.find((l) => l.harness === "codex"),
    ).toMatchObject({
      state: "available",
      source: "codex-session-log",
      reason: null,
    });
  } finally {
    await s.service.close();
  }
});

test("one sign-in refusal stales only its own configuration", async () => {
  const s = setup();
  const work = { key: "a".repeat(12), label: "work" },
    personal = { key: "b".repeat(12), label: "personal" };
  const data = value();
  data.accounts = [
    { harness: "claude", state: "sign-in", folder: work },
    { harness: "claude", state: "none", folder: personal },
  ];
  data.limits = [work, personal].map((folder, i) => ({
    harness: "claude",
    folder,
    at: at - 1000,
    source: "claude-status-line",
    windows: [
      { window_minutes: 300, used_percent: 20 + i, resets_at: at + 3600000 },
    ],
  }));
  s.data(data);
  try {
    const rows = (await s.service.get()).limits.filter(
      (l) => l.harness === "claude",
    );
    expect(
      rows.map((l) => [l.folder?.label, l.state, l.needs_sign_in]),
    ).toEqual([
      ["work", "stale", true],
      ["personal", "available", false],
    ]);
    expect(s.asked()).toHaveLength(1);
  } finally {
    await s.service.close();
  }
});
