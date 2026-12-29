/**
 * Writes the built-in usage price list World ships with each release
 * (server/src/usage/prices-builtin.json) from a downloaded copy of LiteLLM's
 * model price file, with the same conversion the daily download uses:
 *
 *   curl -fsSL -o <scratch>/prices.json <USAGE_PRICE_LIST_URL>
 *   bun scripts/usage-prices-builtin.ts <scratch>/prices.json [YYYY-MM-DD]
 *
 * The date defaults to today (UTC). See docs/release.md.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  litellmPriceList,
  USAGE_PRICE_LIST_MAX_BYTES,
  USAGE_PRICE_LIST_URL,
} from "../server/src/usage/price-list";

const [file, day = new Date().toISOString().slice(0, 10)] =
  process.argv.slice(2);
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
  console.error(
    "Usage: bun scripts/usage-prices-builtin.ts <prices.json> [YYYY-MM-DD]",
  );
  process.exit(2);
}
const text = readFileSync(file, "utf8");
if (Buffer.byteLength(text) > USAGE_PRICE_LIST_MAX_BYTES) {
  console.error("The price file is larger than the download limit.");
  process.exit(1);
}
const list = litellmPriceList(JSON.parse(text));
if ("error" in list) {
  console.error(`Not a usable price list: ${list.error}.`);
  process.exit(1);
}
const models = Object.fromEntries(
  Object.keys(list.models)
    .sort()
    .map((name) => [name, list.models[name]]),
);
const out = join(import.meta.dir, "../server/src/usage/prices-builtin.json");
writeFileSync(
  out,
  `${JSON.stringify(
    {
      version: `builtin-${day}`,
      date: day,
      source: USAGE_PRICE_LIST_URL,
      models,
    },
    null,
    1,
  )}\n`,
);
console.log(`Wrote ${Object.keys(models).length} models to ${out}.`);
