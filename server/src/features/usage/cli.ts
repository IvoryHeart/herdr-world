import { harnessName } from "../../../../shared/harnessLabels";
import { parseCommandArgs, UsageError } from "../../cli/command";
import { parseAnalyticsQuery, UsageQueryError } from "../../usage/analytics";
import { usageAnalyticsFixture } from "../../usage/fixture";
import type { WorldUsageAnalytics } from "../../../../shared/usageAnalytics";
import {
  usageFlagText,
  usagePaceAt,
  usagePaceText,
  usagePaceVerdict,
  usageReachText,
  usageRoleLabel,
} from "../../../../shared/usageDerived";
import { usageLimitText } from "../../../../shared/usageLimitText";
import { USAGE_SUBSCRIBER_NOTE } from "../../../../shared/usageHarnesses";
import {
  USAGE_UNPRICED_NOTE,
  usagePriceText,
} from "../../../../shared/usagePrices";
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
  const at = usage.observed_at;
  const time = (t: number) => new Date(t).toISOString().slice(0, 16) + "Z";
  const runs = usage.runs;
  const share = (v: number | null) =>
    v === null ? "unknown" : `${Math.round(v * 100)}%`;
  // The estimate covers priced models only; it says so, as Town does (#1918).
  const estimate = (m: (typeof usage.rows)[number] | typeof usage.total) =>
    `estimated USD ${number(m.estimated_cost_usd.value)}${
      m.unpriced_records && m.estimated_cost_usd.value !== null
        ? ` (${USAGE_UNPRICED_NOTE})`
        : ""
    }`;
  return [
    `Usage ${usage.window.kind} by ${usage.group_by} (observed subtotals; gaps remain unknown)`,
    // World's one count, the same the Observatory's lights and boards show.
    `At work now: ${
      Object.entries(usage.at_work ?? {})
        .filter(([, count]) => count > 0)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([harness, count]) => `${harnessName(harness)} ${count}`)
        .join(", ") || "none"
    }`,
    // The same price status City hall and Settings show.
    ...(usage.prices
      ? [
          `Prices: ${usagePriceText(usage.prices)}`,
          `Estimated USD: ${USAGE_SUBSCRIBER_NOTE}`,
        ]
      : []),
    `Total: tokens ${number(usage.total.total_tokens.value)}, ${estimate(usage.total)}`,
    ...(usage.limits ?? []).map((limit) => usageLimitText(limit, time)),
    ...(usage.paces ?? []).map(
      (p) =>
        `Pace ${harnessName(p.harness)} ${p.window_minutes === null ? "limit" : `${p.window_minutes} min`} on ${p.connection_id}: ${p.used_percent === null ? "reached" : `${Math.round(p.used_percent)}% used`}, even use ${p.even_percent === null ? "unknown" : `${Math.round(p.even_percent)}%`}, ${p.verdict}: ${usagePaceText(p, at, time)}`,
    ),
    ...usage.rows.map(
      (r) =>
        `${r.dimension ?? "unattributed"}: active ${number(r.active_ms.value)} ms, waiting ${number(r.waiting_on_you_ms.value)} ms, tokens ${number(r.total_tokens.value)}, reported USD ${number(r.reported_cost_usd.value)}, ${estimate(r)}, PRs opened ${number(r.prs_opened.value)}, merged ${number(r.prs_merged.value)}${
          r.run
            ? `, ${harnessName(r.run.harness)} ${r.run.role ?? "no crew role"}, item ${r.run.item.label}${r.run.round === null ? "" : `, fixer round ${r.run.round}`}, branch ${r.run.branch ?? "unknown"}, calls ${number(r.run.calls)}, largest prompt ${number(r.run.max_prompt_tokens)}${r.run.live ? ", live" : ""}${r.run.flags.length ? `, flags: ${r.run.flags.map(usageFlagText).join("; ")}` : ""}${r.run.counted_in ? `, counted in ${r.run.counted_in}` : ""}`
            : ""
        }`,
    ),
    ...(runs
      ? [
          `Runs this window: ${runs.count}, tokens ${number(runs.total_tokens.value)}${runs.total_tokens.coverage === "partial" ? " (partly read)" : ""}`,
          ...runs.reach.map((r) => `Logs read: ${usageReachText(r, time)}`),
          ...runs.week.harnesses.map(
            (h) =>
              `Harness ${harnessName(h.harness)} this window: tokens ${h.tokens.value === null ? "not read" : `${h.tokens.value}${h.tokens.coverage === "partial" ? " (partly read)" : ""}`}, share ${share(h.share)}, at work ${h.time.value === null ? "unknown" : `${h.time.value} ms`}, share ${share(h.time_share)}, ${h.runs} runs`,
          ),
          `Not used this window: ${runs.week.unused.length ? runs.week.unused.map(harnessName).join(", ") : "none"}`,
          `Tokens per day (UTC day, by the day each run began):`,
          ...runs.week.days.map(
            (d) =>
              `  ${d.day}: ${number(d.tokens.value)}${d.tokens.coverage === "partial" ? " (partly read)" : ""}${d.harnesses.length ? ` (${d.harnesses.map((h) => `${harnessName(h.harness)} ${number(h.tokens.value)}`).join(", ")})` : ""}, ${d.count} runs`,
          ),
          `Time at work per day (UTC day, ms):`,
          ...runs.week.days.map(
            (d) =>
              `  ${d.day}: ${number(d.time.value)}${d.harnesses.length ? ` (${d.harnesses.map((h) => `${harnessName(h.harness)} ${number(h.time.value)}`).join(", ")})` : ""}`,
          ),
          `Runs at once, last 24 hours (UTC hour: harness building/checking/other):`,
          ...runs.at_once.hours.flatMap((hour) => {
            const cells = Object.entries(hour.harnesses).map(
              ([h, c]) =>
                `${harnessName(h)} ${c.building}/${c.checking}/${c.other}`,
            );
            // Every harness together is their overlap, not the cells added.
            if (hour.all)
              cells.push(
                `all ${hour.all.building}/${hour.all.checking}/${hour.all.other}`,
              );
            return cells.length
              ? [`  ${time(hour.start)}: ${cells.join(", ")}`]
              : [];
          }),
          ...Object.entries(runs.at_once.week_peaks).map(
            ([h, peak]) =>
              `Busiest hour this window, ${harnessName(h)}: ${peak.count} at once at ${time(peak.start)}`,
          ),
          ...(runs.at_once.week_peak_all
            ? [
                `Busiest hour this window, every harness: ${runs.at_once.week_peak_all.count} at once at ${time(runs.at_once.week_peak_all.start)}`,
              ]
            : []),
          ...runs.by_role.map(
            (r) =>
              `Role ${usageRoleLabel(r.role)}: ${r.runs} runs, tokens ${number(r.tokens)}, typical run ${number(r.per_run)}, typical calls ${number(r.calls_per_run)}`,
          ),
          ...runs.by_item.map(
            (i) =>
              `Work ${i.item.label}: ${i.runs} runs, tokens ${number(i.tokens)}, at work ${number(i.time_ms)} ms (${i.harnesses.map((h) => `${harnessName(h.harness)} ${number(h.tokens.value)}`).join(", ")})`,
          ),
        ]
      : []),
    ...(usage.coverage.truncated
      ? ["Coverage truncated; totals include omitted groups."]
      : []),
  ].join("\n");
}

/** Each pace with the verdict every Observatory board shows for it. */
export const withPaceWords = (usage: WorldUsageAnalytics) =>
  usage.paces
    ? {
        ...usage,
        paces: usage.paces.map((pace) => {
          const { tone, text } = usagePaceVerdict(
            usagePaceAt(pace, usage.observed_at),
            usage.observed_at,
          );
          return { ...pace, tone, text };
        }),
      }
    : usage;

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
          return withPaceWords(await usage.analytics.get(params));
        } catch (error) {
          if (error instanceof UsageQueryError)
            throw new CliError("usage", error.message);
          throw new CliError("unavailable", "Usage analytics is unavailable");
        }
      },
    },
  },
];
