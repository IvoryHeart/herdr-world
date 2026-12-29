/**
 * Price lists in World's shape (#1890): the built-in list shipped with each
 * release and the optional daily download are both made from LiteLLM's
 * public model price file (MIT licence, see UPSTREAM.md), converted here.
 * `scripts/usage-prices-builtin.ts` writes the built-in list with the same
 * conversion the daily download uses.
 */

import {
  parseUsageRateMap,
  USAGE_PRICE_LIST_LIMIT,
  USAGE_RATE_MAX,
  usageModelNameValid,
  type UsageRates,
} from "../../../shared/usagePrices";
import {
  USAGE_PRICE_LIST_REQUIRED,
  USAGE_PRICE_PROVIDERS,
} from "../../../shared/usageHarnesses";

/** The one address the daily download reads; nothing else is ever fetched. */
export const USAGE_PRICE_LIST_URL =
  "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";
/** The download is refused beyond this size (the file was about 7 MB in 2026). */
export const USAGE_PRICE_LIST_MAX_BYTES = 16 * 1024 * 1024;
/** A download that takes longer than this is given up. */
export const USAGE_PRICE_LIST_TIMEOUT_MS = 60_000;

const MODES = new Set(["chat", "responses"]);

/** A list of rates by model, and the date its prices are from. */
export type UsagePriceList = {
  /** UTC date the list was made or downloaded, YYYY-MM-DD. */
  date: string;
  models: Record<string, UsageRates>;
};

const perMillion = (perToken: unknown): number | null =>
  typeof perToken === "number" && Number.isFinite(perToken) && perToken >= 0
    ? Math.round(perToken * 1e6 * 1e6) / 1e6
    : null;

/**
 * LiteLLM's price file as rates by model, or why it is not one. A model is
 * kept when its provider is one of `USAGE_PRICE_PROVIDERS`, it is a chat model and it states
 * input and output prices. A missing cache price is charged at the input
 * price, as an uncached prompt would be. The provider prefix of a name
 * ("vendor/…") is dropped; a name listed both ways keeps the bare entry.
 * The file must price the models of `USAGE_PRICE_LIST_REQUIRED`, so an empty
 * or foreign file never replaces a good list.
 */
export function litellmPriceList(
  value: unknown,
): { models: Record<string, UsageRates> } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return { error: "not a price list" };
  const models: Record<string, UsageRates> = Object.create(null);
  const prefixed = new Set<string>();
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    if (
      typeof row.litellm_provider !== "string" ||
      !USAGE_PRICE_PROVIDERS.has(row.litellm_provider) ||
      !MODES.has(String(row.mode)) ||
      key.startsWith("ft:")
    )
      continue;
    const name = key.slice(key.lastIndexOf("/") + 1);
    const input = perMillion(row.input_cost_per_token);
    const output = perMillion(row.output_cost_per_token);
    if (!usageModelNameValid(name) || input === null || output === null)
      continue;
    const rates = {
      input,
      output,
      cache_read: perMillion(row.cache_read_input_token_cost) ?? input,
      cache_write: perMillion(row.cache_creation_input_token_cost) ?? input,
    };
    if (Object.values(rates).some((rate) => rate > USAGE_RATE_MAX)) continue;
    const bare = name === key;
    if (Object.hasOwn(models, name) && !(bare && prefixed.has(name))) continue;
    models[name] = rates;
    if (bare) prefixed.delete(name);
    else prefixed.add(name);
  }
  const names = Object.keys(models);
  if (names.length > USAGE_PRICE_LIST_LIMIT)
    return { error: "the list names too many models" };
  if (
    !USAGE_PRICE_LIST_REQUIRED.every((prefix) =>
      names.some((name) => name.startsWith(prefix)),
    )
  )
    return { error: "the list misses the main harness models" };
  return { models };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A stored list (built-in or downloaded), or null when malformed. */
export function parseUsagePriceList(value: unknown): UsagePriceList | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const list = value as { date?: unknown; models?: unknown };
  if (typeof list.date !== "string" || !ISO_DAY.test(list.date)) return null;
  const models = parseUsageRateMap(list.models, USAGE_PRICE_LIST_LIMIT);
  return models ? { date: list.date, models } : null;
}
