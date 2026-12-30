/**
 * The prices World estimates usage cost with (#1890). Three layers, each
 * model's rate taken from the first that has it:
 *
 * 1. Your own rates, set in Settings (World's setting `usagePriceRates`), or
 *    until you save there, the older hand-edited
 *    `custom.world_usage_prices_v1` entry in the settings file.
 * 2. The daily price list, when its download is on (`usagePriceRefresh`):
 *    the public LiteLLM model price file, kept in the data folder.
 * 3. The built-in price list shipped with each release.
 *
 * The service derives the estimates and this status once; every view and
 * the CLI show them, worded here. An estimate is list prices times tokens,
 * never what a subscriber pays, and never added to a cost a harness reported.
 */

/**
 * An estimate that leaves some rows out: their models have no price. Town,
 * Board and the usage CLI add it to the priced rows' dollars (#1918).
 */
export const USAGE_UNPRICED_NOTE = "some models unpriced";

/** USD per million tokens for the four disjoint token categories. */
export type UsageRates = {
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
};

/** World's setting holding your own rates, by model. */
export const USAGE_PRICE_RATES_SETTING_KEY = "usagePriceRates";
/** World's setting turning the daily price download on or off. */
export const USAGE_PRICE_REFRESH_SETTING_KEY = "usagePriceRefresh";

export type UsagePriceRefresh = "on" | "off";
/**
 * Off until switched on: the download is opt-in, so a World that never
 * asks for it makes no request.
 */
export const USAGE_PRICE_REFRESH_DEFAULT: UsagePriceRefresh = "off";

export type UsagePriceRatesSetting = { models: Record<string, UsageRates> };

/** The most models your own rates may name. */
export const USAGE_OWN_RATES_LIMIT = 128;
/** The most models a downloaded or built-in list may hold. */
export const USAGE_PRICE_LIST_LIMIT = 4096;
/** A rate above this (USD per million tokens) is refused as a mistake. */
export const USAGE_RATE_MAX = 1e6;

const MODEL_RE = /^[a-zA-Z0-9_.:/@+-]{1,160}$/;
export const usageModelNameValid = (model: unknown): model is string =>
  typeof model === "string" && MODEL_RE.test(model);

const RATE_KEYS = ["input", "output", "cache_read", "cache_write"] as const;

/** One model's rates, or null unless all four are finite, 0…USAGE_RATE_MAX. */
export function parseUsageRates(value: unknown): UsageRates | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const rates = {} as UsageRates;
  for (const key of RATE_KEYS) {
    const rate = row[key];
    if (
      typeof rate !== "number" ||
      !Number.isFinite(rate) ||
      rate < 0 ||
      rate > USAGE_RATE_MAX
    )
      return null;
    rates[key] = rate;
  }
  return rates;
}

/**
 * A model → rates map, or null when it is not one: too many models, a name
 * outside the model alphabet or a row without four valid rates.
 */
export function parseUsageRateMap(
  value: unknown,
  limit: number,
): Record<string, UsageRates> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > limit) return null;
  const models: Record<string, UsageRates> = Object.create(null);
  for (const [model, row] of entries) {
    const rates = usageModelNameValid(model) ? parseUsageRates(row) : null;
    if (!rates) return null;
    models[model] = rates;
  }
  return models;
}

/** Your own rates as the setting holds them, or null when malformed. */
export function parseUsagePriceRatesSetting(
  value: unknown,
): UsagePriceRatesSetting | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const models = parseUsageRateMap(
    (value as { models?: unknown }).models,
    USAGE_OWN_RATES_LIMIT,
  );
  return models ? { models: { ...models } } : null;
}

export function parseUsagePriceRefresh(
  value: unknown,
): UsagePriceRefresh | null {
  return value === "on" || value === "off" ? value : null;
}

const DATE_SUFFIX = /[-@](?:\d{8}|\d{4}-\d{2}-\d{2})$/;

/**
 * The names a harness's model is looked up by, in order: as recorded, in
 * lower case, without a vendor prefix ("vendor/…") and without a
 * trailing release date ("…-20251101", "…@20250805"). A list names a model
 * once; harnesses record it with or without these parts.
 */
function usagePriceNames(model: string): string[] {
  const names = [model];
  const add = (name: string) => {
    if (name && !names.includes(name)) names.push(name);
  };
  let name = model.toLowerCase();
  add(name);
  name = name.slice(name.lastIndexOf("/") + 1);
  add(name);
  add(name.replace(DATE_SUFFIX, ""));
  return names;
}

/** The rates a map holds for a model under any of its names. */
export function usageRatesFor(
  models: Readonly<Record<string, UsageRates>>,
  model: string,
): UsageRates | null {
  for (const name of usagePriceNames(model))
    if (Object.hasOwn(models, name)) return models[name]!;
  return null;
}

/** Where your own rates come from: Settings, the older file entry, or none. */
export type UsageOwnRatesSource = "settings" | "file" | null;

/** What World estimates cost with now, published for every view. */
export type UsagePriceStatus = {
  /** The list under your own rates: the built-in one or the daily download. */
  list: "built-in" | "daily";
  /** The date that list's prices are from (UTC, YYYY-MM-DD). */
  list_date: string;
  /** Whether the daily download is on. */
  refresh: UsagePriceRefresh;
  /** When a download last finished, well or not (ms); null when never. */
  last_attempt_at: number | null;
  /** Why the last download failed; null after a good one or none. */
  failure: string | null;
  /**
   * Your own rates, how many and where they are kept (so Settings shows the
   * older file entry's rates before they are saved there).
   */
  own: {
    count: number;
    from: UsageOwnRatesSource;
    models: Record<string, UsageRates>;
  };
  /** The estimates' price table version, as usage rows carry it. */
  version: string;
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A published status, or null when malformed (the browser's check). */
export function parseUsagePriceStatus(value: unknown): UsagePriceStatus | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const own = (v.own ?? {}) as Record<string, unknown>;
  const models = parseUsageRateMap(own.models ?? {}, USAGE_OWN_RATES_LIMIT);
  if (
    !models ||
    (v.list !== "built-in" && v.list !== "daily") ||
    typeof v.list_date !== "string" ||
    !ISO_DAY.test(v.list_date) ||
    !parseUsagePriceRefresh(v.refresh) ||
    (v.last_attempt_at !== null &&
      (typeof v.last_attempt_at !== "number" ||
        !Number.isFinite(v.last_attempt_at))) ||
    (v.failure !== null &&
      (typeof v.failure !== "string" || v.failure.length > 200)) ||
    !Number.isSafeInteger(own.count) ||
    (own.from !== "settings" && own.from !== "file" && own.from !== null) ||
    typeof v.version !== "string" ||
    v.version.length > 80
  )
    return null;
  return {
    list: v.list,
    list_date: v.list_date,
    refresh: v.refresh as UsagePriceRefresh,
    last_attempt_at: v.last_attempt_at as number | null,
    failure: v.failure as string | null,
    own: { count: own.count as number, from: own.from, models: { ...models } },
    version: v.version,
  };
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/**
 * "Built-in price list from 2026-12-29 · 2 own rates", then, after a failed
 * download, why and that the last good list is kept.
 */
export function usagePriceText(status: UsagePriceStatus): string {
  const list =
    status.list === "daily"
      ? `Daily price list, updated ${status.list_date}`
      : `Built-in price list from ${status.list_date}`;
  const own = status.own.count
    ? ` · ${status.own.count} own ${status.own.count === 1 ? "rate" : "rates"}`
    : "";
  const failed =
    status.refresh === "on" && status.failure
      ? `. Last download failed${
          status.last_attempt_at === null
            ? ""
            : ` on ${dayOf(status.last_attempt_at)}`
        } (${status.failure}); the list from ${status.list_date} is kept`
      : "";
  return `${list}${own}${failed}`;
}
