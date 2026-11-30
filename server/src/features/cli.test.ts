import { expect, test } from "bun:test";
import { cliCommands, runCli, topLevelHelp } from "../cli/index";
import { createTestCli } from "../cli/test-context";
import { feature_testing_probe } from "./cli.gen";
import { insertCliEntries } from "./cli-catalog";
import type { FeatureCli, FeatureCliHandler } from "./cli-contract";
import { composeFeatures } from "./compose";
import { defineFeature, featureKey, type FeatureKey } from "./contract";
import { testFeatureKernel } from "../testing/features";
import { createWorldCli, type WorldCliDeps } from "../world/world-cli";
import { createWorldCliService } from "../world/world-cli-service";
import { memoryKey } from "./memory/register";

const declaration = (name: string, before?: string): FeatureCli => ({
  before,
  command: {
    name,
    summary: `${name} summary`,
    actions: ["read"],
    flags: ["--example"],
    help: () => `${name} help`,
    async run(args, context) {
      context.log(JSON.stringify(args));
      context.error("example diagnostic");
      return 7;
    },
  },
  handlers: {},
});

test("CLI discovery stays inert; declarations retain help, arguments, streams and exit codes", async () => {
  expect(feature_testing_probe.cliProbe()).toBe("cli-feature");
  expect(feature_testing_probe.cli).toEqual([]);
  const cli = createTestCli();
  try {
    const entries = [
      declaration("probe", "second"),
      declaration("second", "group"),
    ];
    const commands = cliCommands(entries);
    const names = commands.map((entry) => entry.name);
    expect(
      names.slice(names.indexOf("probe"), names.indexOf("group") + 1),
    ).toEqual(["probe", "second", "group"]);
    expect(topLevelHelp(commands)).toContain("probe summary");
    expect(await runCli(["help", "probe"], cli.context, commands)).toBe(0);
    expect(cli.output).toEqual(["probe help"]);
    expect(
      await runCli(
        ["probe", "read", "--example", "a b"],
        cli.context,
        commands,
      ),
    ).toBe(7);
    expect(cli.output.at(-1)).toBe('["read","--example","a b"]');
    expect(cli.errors).toEqual(["example diagnostic"]);
    expect(await runCli(["completion", "bash"], cli.context, commands)).toBe(0);
    expect(cli.output.at(-1)).toContain('probe) words="read --example --help"');
    expect(commands.at(-1)?.name).toBe("completion");
  } finally {
    cli.cleanup();
  }
});

test("client and endpoint ordering refuse collisions, missing anchors and cycles", () => {
  expect(() => cliCommands([declaration("service")])).toThrow(
    "Duplicate CLI entry",
  );
  expect(() => cliCommands([declaration("completion")])).toThrow(
    "Duplicate CLI entry",
  );
  expect(() => cliCommands([declaration("help")])).toThrow(
    "Duplicate CLI entry",
  );
  expect(() => cliCommands([declaration("probe", "missing")])).toThrow(
    "CLI anchor",
  );
  expect(() =>
    cliCommands([declaration("a", "b"), declaration("b", "a")]),
  ).toThrow("CLI anchor");
  const additions = [
    { before: "group create", values: ["memory scan", "memory read"] },
    { before: "history", values: ["usage"] },
  ];
  const expected = [
    "memory scan",
    "memory read",
    "group create",
    "usage",
    "history",
  ];
  for (const order of [additions, [...additions].reverse()])
    expect(
      insertCliEntries(["group create", "history"], order, (name) => name),
    ).toEqual(expected);
  expect(() =>
    insertCliEntries(["usage"], [{ values: ["usage"] }], (name) => name),
  ).toThrow("Duplicate CLI entry");
});

test("endpoint handlers resolve typed APIs lazily after normal verb admission", async () => {
  const key = featureKey<{ read(params: Record<string, unknown>): unknown }>(
    "example",
  );
  let reads = 0;
  const handler: FeatureCliHandler = ({ get, params, actor }) => ({
    value: get(key).read(params),
    verified: actor.verified,
  });
  const cli = createWorldCli(
    {
      hosts: () => [],
      features: <T>(id: FeatureKey<T>) => {
        reads++;
        return features.get(id);
      },
    } as unknown as WorldCliDeps,
    new Map([
      ["usage", handler],
      ["town desk move", handler],
      ["spawned-by", handler],
      ["unregistered", handler],
    ]),
  );
  expect(reads).toBe(0);
  const features = composeFeatures(testFeatureKernel(), [
    defineFeature({
      id: key,
      capability: "test",
      requires: [],
      verbs: [],
      create: () => ({ api: { read: (params) => params }, rpc: {} }),
    }),
  ]);
  for (const [command, params, code] of [
    ["town desk move", { target: "tab:t" }, "refused"],
    ["town desk move", { target: 1, herdr: true }, "usage"],
    ["spawned-by", { parent: "pane:p" }, "refused"],
    ["unregistered", {}, "usage"],
  ] as const)
    expect(await cli.handle({ command, params }, null)).toMatchObject({
      ok: false,
      code,
    });
  expect(reads).toBe(0);
  expect(
    await cli.handle({ command: "usage", params: { window: "7d" } }, null),
  ).toMatchObject({
    ok: true,
    result: { value: { window: "7d" }, verified: false },
    command_evidence: { stage: "accepted" },
  });
  expect(reads).toBe(1);
});

test.each(["api lookup", "effect"])(
  "revoked admission fences feature %s after async preparation",
  async (boundary) => {
    const stopped = new AbortController();
    const arrived = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const key = featureKey<{ run(recheck: () => void): void }>("example");
    let lookups = 0;
    let effects = 0;
    const api = {
      run(recheck: () => void) {
        recheck();
        effects++;
      },
    };
    const cli = createWorldCli(
      {
        hosts: () => [],
        signal: stopped.signal,
        features: <T>(id: FeatureKey<T>) => {
          expect(String(id)).toBe(String(key));
          lookups++;
          return api as T;
        },
      } as unknown as WorldCliDeps,
      new Map<string, FeatureCliHandler>([
        [
          "usage",
          async ({ get, recheck }) => {
            const early = boundary === "effect" ? get(key) : undefined;
            arrived.resolve();
            await release.promise;
            (early ?? get(key)).run(recheck);
            return {};
          },
        ],
      ]),
    );
    const reply = cli.handle({ command: "usage" }, null);
    await arrived.promise;
    stopped.abort();
    release.resolve();
    expect(await reply).toMatchObject({
      ok: false,
      code: "refused",
      error: "verb authorization was revoked",
    });
    expect(lookups).toBe(boundary === "effect" ? 1 : 0);
    expect(effects).toBe(0);
  },
);

test("CLI service forwards its lazy feature accessor to existing Memory calls", async () => {
  const features = composeFeatures(testFeatureKernel());
  const calls: unknown[] = [];
  features.get(memoryKey).call = async (action, params, recheck) => {
    recheck?.();
    calls.push([action, params]);
    return { entries: [] };
  };
  let lookups = 0;
  const service = createWorldCliService({
    incarnation: "example",
    now: () => 0,
    ledger: () => ({ get: () => ({ revision: 0, asks: [] }) }),
    connections: () => ({ list: () => [], defaultId: () => null }),
    features: <T>(key: FeatureKey<T>) => {
      lookups++;
      return features.get(key);
    },
  } as unknown as Parameters<typeof createWorldCliService>[0]);
  expect(lookups).toBe(0);
  const params = { connection_id: "example", connection_generation: 1 };
  const response = await service.http(
    new Request("http://127.0.0.1:19000/api/world/cli", {
      method: "POST",
      body: JSON.stringify({ command: "memory list", params }),
    }),
    { address: "127.0.0.1", port: 19001 },
    19000,
    () => true,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    ok: true,
    result: { entries: [] },
  });
  expect(calls).toEqual([["list", params]]);
  expect(lookups).toBe(1);
});
