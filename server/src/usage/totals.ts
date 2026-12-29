import type {
  UsageEntity,
  UsageRollup,
  UsageTokens,
  UsageTotal,
} from "../../../shared/usage";
import {
  parseUsageRateMap,
  USAGE_OWN_RATES_LIMIT,
  usageRatesFor,
  type UsagePriceStatus,
  type UsageRates,
} from "../../../shared/usagePrices";

export const emptyTokens = (): UsageTokens => ({
  input: 0,
  cache_read: 0,
  cache_write: 0,
  output: 0,
  reasoning: 0,
});
export const tokenTotal = (t: UsageTokens) =>
  t.input + t.cache_read + t.cache_write + t.output;
/**
 * The prices estimates use: your own rates (`models`) over a price list
 * (`list`), each model looked up under every name it may be listed by.
 */
export type UsagePriceTable = {
  version: string;
  models: Readonly<Record<string, UsageRates>>;
  list?: Readonly<Record<string, UsageRates>>;
};

/** The table estimates use now and the status every view shows of it. */
export type UsagePrices = {
  table: UsagePriceTable | null;
  status: UsagePriceStatus | null;
};

const VERSION_RE = /^[a-zA-Z0-9_.-]{1,80}$/;
const usagePriceVersionValid = (version: unknown): version is string =>
  typeof version === "string" && VERSION_RE.test(version);

/**
 * The older hand-edited table (`custom.world_usage_prices_v1` in the settings
 * file): a version and up to 128 models' own rates. Still read until your
 * own rates are saved in Settings.
 */
export function parseUsagePrices(value: unknown): UsagePriceTable | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const table = value as { version?: unknown; models?: unknown };
  if (!usagePriceVersionValid(table.version)) return null;
  const models = parseUsageRateMap(table.models, USAGE_OWN_RATES_LIMIT);
  return models ? { version: table.version, models } : null;
}

/**
 * List prices times tokens in USD, or null when no rate is known for the
 * model. A row with no priced tokens costs nothing whatever its model.
 */
export function estimateUsage(
  tokens: UsageTokens,
  model: string,
  table: UsagePriceTable | null,
) {
  if (tokenTotal(tokens) === 0) return 0;
  const rates = table
    ? (usageRatesFor(table.models, model) ??
      (table.list ? usageRatesFor(table.list, model) : null))
    : null;
  return rates
    ? (tokens.input * rates.input +
        tokens.output * rates.output +
        tokens.cache_read * rates.cache_read +
        tokens.cache_write * rates.cache_write) /
        1e6
    : null;
}

export function usageTotal(entities: UsageEntity[]): UsageTotal {
  const total: UsageTotal = {
    tokens: emptyTokens(),
    total_tokens: 0,
    estimated_cost_usd: null,
    unpriced_records: 0,
    records: 0,
  };
  let priced = 0;
  for (const e of entities) {
    if (
      e.state === "stale" ||
      e.state === "unavailable" ||
      e.state === "missing"
    )
      continue;
    for (const key of Object.keys(total.tokens) as (keyof UsageTokens)[])
      total.tokens[key] += e.tokens[key];
    total.records++;
    if (e.estimated_cost_usd === null) total.unpriced_records++;
    else priced += e.estimated_cost_usd;
  }
  total.total_tokens = tokenTotal(total.tokens);
  // The priced rows' estimate; `unpriced_records` says it leaves some out,
  // and every view and the CLI say "some models unpriced" with it (#1918).
  if (total.records > total.unpriced_records) total.estimated_cost_usd = priced;
  return total;
}

export function usageRollups(entities: UsageEntity[]): UsageRollup[] {
  const groups = new Map<
    string,
    {
      target: Pick<
        UsageRollup,
        | "level"
        | "connection_id"
        | "connection_generation"
        | "workspace_id"
        | "tab_id"
        | "pane_id"
      >;
      rows: UsageEntity[];
    }
  >();
  for (const e of entities) {
    for (const level of ["host", "workspace", "tab", "pane"] as const) {
      if (level !== "host" && !e[`${level}_id`]) continue;
      const target = {
        level,
        connection_id: e.connection_id,
        connection_generation: e.connection_generation,
        workspace_id: level === "host" ? null : e.workspace_id,
        tab_id: level === "host" || level === "workspace" ? null : e.tab_id,
        pane_id: level === "pane" ? e.pane_id : null,
      };
      const key = JSON.stringify(target);
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { target, rows: [] }));
      group.rows.push(e);
    }
  }
  return [...groups.values()].map((group) => ({
    ...group.target,
    ...usageTotal(group.rows),
    ...(group.target.level === "host"
      ? { unattributed: usageTotal(group.rows.filter((e) => !e.workspace_id)) }
      : {}),
  }));
}
