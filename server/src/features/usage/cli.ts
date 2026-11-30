import { parseCommandArgs, UsageError } from "../../cli/command";
import { parseAnalyticsQuery, UsageQueryError } from "../../usage/analytics";
import { usageAnalyticsFixture } from "../../usage/fixture";
import type { WorldUsageAnalytics } from "../../../../shared/usageAnalytics";
import { CliError } from "../../world/world-cli-errors";
import type { FeatureCli } from "../cli-contract";
import { usageKey } from "./register";

const USAGE_HELP = `Usage: herdr-world usage [--window today|7d] [--group-by agent|project|room|day|run]
  [--connection ID --generation N] [--pane ID] [--room ID] [--project ID] [--json]

Read observed local usage through the running World's authenticated CLI endpoint.
Missing measurements are unknown. Time means observed runtime status, with gaps.
--fixture runs a synthetic example offline, including owner wait and a usage limit.
See docs/usage-analytics.md for the API and coverage contract.`;

function parseUsageArgs(args: string[]) {
  const { values } = parseCommandArgs(
    args,
    {
      json: { type: "boolean" },
      connection: { type: "string" },
      window: { type: "string" },
      "group-by": { type: "string" },
      generation: { type: "string" },
      pane: { type: "string" },
      room: { type: "string" },
      project: { type: "string" },
      fixture: { type: "boolean" },
    },
    0,
  );
  const params: Record<string, unknown> = {};
  for (const [flag, key] of [
    ["window", "window"],
    ["group-by", "group_by"],
    ["connection", "connection_id"],
    ["pane", "pane_id"],
    ["room", "workspace_id"],
    ["project", "project_id"],
  ] as const)
    if (values[flag!] !== undefined) params[key!] = values[flag!];
  if (values.generation !== undefined)
    params.connection_generation = Number(values.generation);
  try {
    parseAnalyticsQuery(params);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  return {
    command: "usage",
    params: {
      ...params,
      ...(values.fixture ? { fixture_output: true } : {}),
    },
    json: values.json as boolean,
  };
}

function usageHuman(result: unknown) {
  const usage = result as WorldUsageAnalytics;
  const number = (v: number | null) => (v === null ? "unknown" : String(v));
  return [
    `Usage ${usage.window.kind} by ${usage.group_by} (observed subtotals; gaps remain unknown)`,
    ...usage.rows.map(
      (r) =>
        `${r.dimension ?? "unattributed"}: active ${number(r.active_ms.value)} ms, waiting ${number(r.waiting_on_you_ms.value)} ms, tokens ${number(r.total_tokens.value)}, reported USD ${number(r.reported_cost_usd.value)}, PRs opened ${number(r.prs_opened.value)}, merged ${number(r.prs_merged.value)}${r.run ? `, ${r.run.harness} ${r.run.role ?? "unknown role"}, branch ${r.run.branch ?? "unknown"}, calls ${number(r.run.calls)}, largest prompt ${number(r.run.max_prompt_tokens)}` : ""}`,
    ),
    ...(usage.coverage.truncated
      ? ["Coverage truncated; totals include omitted groups."]
      : []),
  ].join("\n");
}

export const cli: readonly FeatureCli[] = [
  {
    before: "memory",
    endpointBefore: "history",
    command: {
      name: "usage",
      summary: "read local effort, token, cost and pull request analytics",
      flags: [
        "--json",
        "--window",
        "--group-by",
        "--connection",
        "--generation",
        "--pane",
        "--room",
        "--project",
        "--fixture",
      ],
      help: () => USAGE_HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "usage",
          args,
          context,
        ),
    },
    agent: {
      parse: parseUsageArgs,
      fixture: usageAnalyticsFixture,
      human: usageHuman,
    },
    handlers: {
      usage: async ({ get, params }) => {
        const usage = get(usageKey);
        try {
          return await usage.analytics.get(params);
        } catch (error) {
          if (error instanceof UsageQueryError)
            throw new CliError("usage", error.message);
          throw new CliError("unavailable", "Usage analytics is unavailable");
        }
      },
    },
  },
];
