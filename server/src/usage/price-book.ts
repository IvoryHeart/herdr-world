/**
 * The price book (#1890): which prices World estimates usage cost with, and
 * the optional daily download of the public price list. One per service;
 * the usage reads, the published World snapshot and the CLI all read it.
 *
 * - The built-in list ships with each release (prices-builtin.json).
 * - With the daily download on (World setting `usagePriceRefresh`), the
 *   public LiteLLM list is fetched from one fixed address at most once a
 *   day, an hour after a failure, kept in `usage-prices.json` in the data
 *   folder and laid over the built-in list. The request carries no
 *   credentials, cookies or user data; a failed, oversized, slow or
 *   malformed download keeps the last good list and is reported.
 * - Your own rates (World setting `usagePriceRates`, or until saved there
 *   the older `custom.world_usage_prices_v1` entry) win over both.
 */

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import {
  parseUsagePriceRatesSetting,
  parseUsagePriceRefresh,
  USAGE_PRICE_RATES_SETTING_KEY,
  USAGE_PRICE_REFRESH_DEFAULT,
  USAGE_PRICE_REFRESH_SETTING_KEY,
  type UsageOwnRatesSource,
  type UsagePriceRefresh,
  type UsagePriceStatus,
  type UsageRates,
} from "../../../shared/usagePrices";
import { replaceDataFile } from "../config/data-paths";
import type { Clock, Scheduler } from "../service/clock";
import builtinFile from "./prices-builtin.json";
import {
  litellmPriceList,
  parseUsagePriceList,
  USAGE_PRICE_LIST_MAX_BYTES,
  USAGE_PRICE_LIST_TIMEOUT_MS,
  USAGE_PRICE_LIST_URL,
  type UsagePriceList,
} from "./price-list";
import { parseUsagePrices, type UsagePrices } from "./totals";

/** @internal A good list is downloaded again after a day. */
export const USAGE_PRICE_REFRESH_MS = 24 * 60 * 60_000;
/** @internal A failed download is tried again after an hour. */
export const USAGE_PRICE_RETRY_MS = 60 * 60_000;
/** The kept download is ignored beyond this size. */
const CACHE_MAX_BYTES = 2 * 1024 * 1024;

type BuiltinList = UsagePriceList & { version: string };
type Downloaded = UsagePriceList & { fetched_at: number };
type PriceFetch = (
  url: string,
  init: RequestInit & { signal: AbortSignal },
) => Promise<Response>;

export type UsagePriceBookOptions = {
  /** World's settings file: its `ui` settings and the older `custom` entry. */
  settings: {
    read(): Promise<{
      ui: Record<string, unknown>;
      custom: Record<string, unknown>;
    }>;
  };
  clock: Clock;
  scheduler: Scheduler;
  /** `usage-prices.json` in the data folder. */
  path: string;
  /** The network seam; the real fetch in production. */
  fetch?: PriceFetch;
  /** The shipped list; tests pass their own. */
  builtin?: BuiltinList;
};

const parseBuiltin = (value: unknown): BuiltinList => {
  const list = parseUsagePriceList(value);
  const version = (value as { version?: unknown }).version;
  if (!list || typeof version !== "string")
    throw new Error("the built-in price list is malformed");
  return { ...list, version };
};

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex").slice(0, 12);

class DownloadError extends Error {}

/** The body as text, refused once it passes `max` bytes. */
async function readCapped(response: Response, max: number): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max)
    throw new DownloadError("the list is too large");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new DownloadError("the list is too large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export class UsagePriceBook {
  readonly #options: UsagePriceBookOptions;
  readonly #builtin: BuiltinList;
  readonly #listeners = new Set<() => void>();
  #downloaded: Downloaded | null;
  #refresh: UsagePriceRefresh | null = null;
  #lastAttemptAt: number | null = null;
  #failure: string | null = null;
  #downloading: Promise<void> | null = null;
  #abort: AbortController | null = null;
  #timer: { cancel(): void } | null = null;
  #closed = false;
  #memo: {
    key: string;
    value: UsagePrices & { status: UsagePriceStatus };
  } | null = null;

  constructor(options: UsagePriceBookOptions) {
    this.#options = options;
    this.#builtin = options.builtin ?? parseBuiltin(builtinFile);
    this.#downloaded = this.#readKept();
  }

  /** The table estimates use now and its status. */
  async current(): Promise<UsagePrices & { status: UsagePriceStatus }> {
    const settings = await this.#options.settings.read();
    const refresh =
      parseUsagePriceRefresh(settings.ui[USAGE_PRICE_REFRESH_SETTING_KEY]) ??
      USAGE_PRICE_REFRESH_DEFAULT;
    if (refresh !== this.#refresh) {
      this.#refresh = refresh;
      this.#arm();
    }
    const own = this.#own(settings);
    const daily =
      refresh === "on" &&
      this.#downloaded !== null &&
      this.#downloaded.date >= this.#builtin.date
        ? this.#downloaded
        : null;
    const key = JSON.stringify([
      refresh,
      daily?.fetched_at ?? null,
      this.#lastAttemptAt,
      this.#failure,
      own,
    ]);
    if (this.#memo?.key === key) return this.#memo.value;
    const list = daily
      ? { ...this.#builtin.models, ...daily.models }
      : this.#builtin.models;
    const base = daily ? `daily-${daily.date}` : this.#builtin.version;
    const ownCount = own ? Object.keys(own.models).length : 0;
    const version = own
      ? `${base}.own-${digest(JSON.stringify(own.models))}`
      : base;
    const status: UsagePriceStatus = {
      list: daily ? "daily" : "built-in",
      list_date: daily ? daily.date : this.#builtin.date,
      refresh,
      last_attempt_at: this.#lastAttemptAt,
      failure: this.#failure,
      own: {
        count: ownCount,
        from: own?.from ?? null,
        models: { ...(own?.models ?? {}) },
      },
      version,
    };
    const value = {
      table: { version, models: own?.models ?? {}, list },
      status,
    };
    this.#memo = { key, value };
    return value;
  }

  /** What the estimates are priced with, as World publishes it. */
  async status(): Promise<UsagePriceStatus> {
    return (await this.current()).status;
  }

  /** Called after each download, good or failed. */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Stops the schedule and any download in flight. */
  async close(): Promise<void> {
    this.#closed = true;
    this.#timer?.cancel();
    this.#timer = null;
    this.#abort?.abort();
    await this.#downloading;
  }

  #own(settings: {
    ui: Record<string, unknown>;
    custom: Record<string, unknown>;
  }): { models: Record<string, UsageRates>; from: UsageOwnRatesSource } | null {
    // Saved in Settings: that is your list, even when empty.
    if (Object.hasOwn(settings.ui, USAGE_PRICE_RATES_SETTING_KEY)) {
      const saved = parseUsagePriceRatesSetting(
        settings.ui[USAGE_PRICE_RATES_SETTING_KEY],
      );
      return saved && Object.keys(saved.models).length
        ? { models: saved.models, from: "settings" }
        : null;
    }
    const legacy = parseUsagePrices(settings.custom.world_usage_prices_v1);
    return legacy && Object.keys(legacy.models).length
      ? { models: { ...legacy.models }, from: "file" }
      : null;
  }

  #readKept(): Downloaded | null {
    try {
      if (statSync(this.#options.path).size > CACHE_MAX_BYTES) return null;
      const saved = JSON.parse(readFileSync(this.#options.path, "utf8"));
      const list = parseUsagePriceList(saved);
      const at = (saved as { fetched_at?: unknown }).fetched_at;
      return list && typeof at === "number" && Number.isFinite(at)
        ? { ...list, fetched_at: at }
        : null;
    } catch {
      return null;
    }
  }

  /** The next download's due time, or null with the download off. */
  #due(): number | null {
    if (this.#refresh !== "on") return null;
    if (this.#failure !== null && this.#lastAttemptAt !== null)
      return this.#lastAttemptAt + USAGE_PRICE_RETRY_MS;
    return this.#downloaded
      ? this.#downloaded.fetched_at + USAGE_PRICE_REFRESH_MS
      : 0;
  }

  #arm() {
    this.#timer?.cancel();
    this.#timer = null;
    const due = this.#due();
    if (this.#closed || due === null || this.#downloading) return;
    const { clock, scheduler } = this.#options;
    const timer = scheduler.schedule(
      () => {
        if (this.#timer !== timer) return;
        this.#timer = null;
        if (clock.now() >= due) void this.#download();
        else this.#arm();
      },
      Math.min(60_000, Math.max(0, due - clock.now())),
    );
    timer.unref?.();
    this.#timer = timer;
  }

  #download(): Promise<void> {
    const run = this.#fetchList().finally(() => {
      this.#downloading = null;
      this.#abort = null;
      if (this.#closed) return;
      this.#memo = null;
      for (const listener of this.#listeners) listener();
      this.#arm();
    });
    this.#downloading = run;
    return run;
  }

  async #fetchList(): Promise<void> {
    const { clock, scheduler } = this.#options;
    const fetcher: PriceFetch = this.#options.fetch ?? fetch;
    const abort = new AbortController();
    this.#abort = abort;
    let timedOut = false;
    const timer = scheduler.schedule(() => {
      timedOut = true;
      abort.abort();
    }, USAGE_PRICE_LIST_TIMEOUT_MS);
    timer.unref?.();
    try {
      let response: Response;
      try {
        response = await fetcher(USAGE_PRICE_LIST_URL, {
          signal: abort.signal,
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
          headers: { accept: "application/json" },
        });
      } catch {
        throw new DownloadError(
          timedOut ? "no answer in time" : "could not reach the price list",
        );
      }
      if (!response.ok)
        throw new DownloadError(`the server answered ${response.status}`);
      let value: unknown;
      try {
        value = JSON.parse(
          await readCapped(response, USAGE_PRICE_LIST_MAX_BYTES),
        );
      } catch (error) {
        if (error instanceof DownloadError) throw error;
        throw new DownloadError(
          timedOut ? "no answer in time" : "the list is not JSON",
        );
      }
      const list = litellmPriceList(value);
      if ("error" in list) throw new DownloadError(list.error);
      const fetched_at = clock.now();
      const downloaded: Downloaded = {
        date: dayOf(fetched_at),
        models: list.models,
        fetched_at,
      };
      if (this.#closed) return;
      try {
        replaceDataFile(
          this.#options.path,
          JSON.stringify({
            version: 1,
            fetched_at,
            date: downloaded.date,
            source: USAGE_PRICE_LIST_URL,
            models: list.models,
          }),
        );
      } catch {
        // Not kept across a restart, but good for this run.
      }
      this.#downloaded = downloaded;
      this.#failure = null;
    } catch (error) {
      this.#failure =
        error instanceof DownloadError ? error.message : "the download failed";
    } finally {
      timer.cancel();
      this.#lastAttemptAt = clock.now();
    }
  }
}
