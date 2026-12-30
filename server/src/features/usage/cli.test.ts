import { usageAnalyticsFixture } from "../../usage/fixture";
import { withPaceWords } from "./cli";
import { usageKey } from "./register";
import type { FeatureKey } from "../contract";
import { expect, test } from "bun:test";
import { parseWorldArgs, runWorldCommand } from "../../cli/world";
import { createTestCli } from "../../cli/test-context";
import { createWorldCli, type WorldCliDeps } from "../../world/world-cli";
import { parseAnalyticsQuery } from "../../usage/analytics";

test("usage CLI sends one qualified query, refuses unsafe selectors and offers an offline synthetic fixture", async () => {
  expect(
    parseWorldArgs("usage", [
      "--window",
      "7d",
      "--group-by",
      "agent",
      "--connection",
      "alpha",
      "--generation",
      "2",
      "--pane",
      "p1",
    ]),
  ).toMatchObject({
    command: "usage",
    params: {
      window: "7d",
      group_by: "agent",
      connection_id: "alpha",
      connection_generation: 2,
      pane_id: "p1",
    },
  });
  for (const args of [
    ["--window", "all"],
    ["--pane", "p1"],
    ["--generation", "NaN"],
    ["--path", "/synthetic"],
  ])
    expect(() => parseWorldArgs("usage", args)).toThrow();
  const cli = createTestCli();
  try {
    const result = await runWorldCommand(
      "usage",
      ["--fixture", "--json"],
      cli.context,
      async () => {
        throw new Error("must stay offline");
      },
    );
    expect(result).toBe(0);
    expect(JSON.parse(cli.output[0]!).result.total.total_tokens.value).toBe(
      1700,
    );
    cli.output.length = 0;
    await runWorldCommand(
      "usage",
      ["--fixture"],
      cli.context,
      async () => {
        throw new Error("offline");
      },
      true,
    );
    expect(cli.output[0]).toContain("reported USD unknown");
    // The derived facts print as every view shows them: pace, run items,
    // runs at once and totals by role.
    expect(cli.output[0]).toContain(
      "Pace Codex 300 min on fixture: 100% used, even use 80%, reached: Limit reached; resets 2026-11-19T13:00Z",
    );
    // World's published count at work, as the Observatory shows it (#1691).
    expect(cli.output[0]).toContain("At work now: Claude Code 1\n");
    cli.output.length = 0;
    await runWorldCommand(
      "usage",
      ["--fixture", "--group-by", "run"],
      cli.context,
      async () => {
        throw new Error("offline");
      },
      true,
    );
    expect(cli.output[0]).toContain("Claude Code no crew role, item No branch");
    expect(cli.output[0]).toContain(", live");
    expect(cli.output[0]).toMatch(/Runs this window: \d+, tokens /);
    expect(cli.output[0]).toContain("Runs at once, last 24 hours");
    expect(cli.output[0]).toContain("2026-11-19T11:00Z: Claude Code 0/0/1");
    expect(cli.output[0]).toContain("Role No crew role: 1 runs");
    // How far back the logs were read is said, never left to guess.
    expect(cli.output[0]).toContain(
      "Logs read: Claude Code: all 1 log this week read",
    );
    // The week by harness and by day, as the observatory shows it; tokens
    // World did not read stay unknown, never 0.
    expect(cli.output[0]).toContain(
      "Harness Claude Code this window: tokens not read, share unknown, at work 10000 ms, share 100%, 1 runs",
    );
    expect(cli.output[0]).toContain("Time at work per day (UTC day, ms):");
    expect(cli.output[0]).toContain("  2026-11-19: 10000 (Claude Code 10000)");
    // Codex has a limits reading, so it counts as used.
    expect(cli.output[0]).toMatch(
      /Not used this window: Antigravity, GitHub Copilot, .*Grok.*Oh My Pi/,
    );
    expect(cli.output[0]).toContain("Tokens per day (UTC day");
    expect(cli.output[0]).toContain(
      "  2026-11-19: unknown (Claude Code unknown), 1 runs",
    );
    // Every human harness label is the harness's one display name, never
    // its raw id (#1690); --json keeps the ids.
    expect(cli.output[0]).not.toMatch(/\bclaude\b/);
  } finally {
    cli.cleanup();
  }
});
test("authenticated CLI service read uses the same analytics validation and refuses fixture injection", async () => {
  const calls: unknown[] = [];
  const cli = createWorldCli({
    hosts: () => [],
    features: <T>(key: FeatureKey<T>) => {
      expect(String(key)).toBe(String(usageKey));
      return {
        analytics: {
          get: async (params: Record<string, unknown>) => {
            calls.push(parseAnalyticsQuery(params));
            return { version: 1 };
          },
        },
      } as T;
    },
  } as unknown as WorldCliDeps);
  expect(
    await cli.handle({ command: "usage", params: { group_by: "day" } }, null),
  ).toMatchObject({ ok: true, result: { version: 1 } });
  expect(
    await cli.handle({ command: "usage", params: { fixture: true } }, null),
  ).toMatchObject({ ok: false, code: "usage" });
  expect(calls).toEqual([{ group_by: "day" }]);
});

test("usage gives each pace the verdict the Observatory shows", async () => {
  const usage = await usageAnalyticsFixture();
  const paces = withPaceWords(usage).paces as unknown as {
    tone: string;
    text: string;
  }[];
  expect(paces).toHaveLength(usage.paces.length);
  for (const pace of paces) {
    expect(["good", "bad", "unknown"]).toContain(pace.tone);
    expect(pace.text).not.toBe("");
  }
});

test("usage prints a partly priced estimate with the note Town shows (#1918)", async () => {
  const usage = await usageAnalyticsFixture();
  const partial = {
    ...usage,
    total: {
      ...usage.total,
      estimated_cost_usd: { ...usage.total.estimated_cost_usd, value: 7.7925 },
      unpriced_records: 2,
    },
    rows: usage.rows.map((row) => ({
      ...row,
      estimated_cost_usd: { ...row.estimated_cost_usd, value: 7.7925 },
      unpriced_records: 1,
    })),
  };
  const cli = createTestCli();
  try {
    await runWorldCommand(
      "usage",
      [],
      cli.context,
      async () => ({ ok: true, result: partial }),
      true,
    );
    expect(cli.output[0]).toContain(
      "estimated USD 7.7925 (some models unpriced)",
    );
    expect(cli.output[0]).toMatch(
      /Total: tokens \d+, estimated USD 7\.7925 \(some models unpriced\)/,
    );
    expect(cli.output[0]).not.toMatch(/estimated USD 7\.7925(?! \()/);
  } finally {
    cli.cleanup();
  }
});
