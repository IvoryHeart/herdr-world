/**
 * The opt-in usage ping (#1936, openspec change usage-ping). One per
 * service: World's only "I'm running" signal, off until the user says yes.
 *
 * - Sent only while the World setting `usagePing` is "on", the environment
 *   does not force it off (`HERDR_WORLD_USAGE_PING=off`) and an address is
 *   configured (`HERDR_WORLD_USAGE_PING_URL`); releases ship with none.
 * - It carries exactly `UsagePingPayload` (shared/usagePing.ts): version,
 *   OS, processor, install channel and days active in the last seven. The
 *   executable path the channel is told from is never sent.
 * - The first ping goes within an hour of the yes, later ones at least a day
 *   after the previous attempt, each with a random delay of up to an hour.
 *   The attempt is saved before the request, so a restart never sends twice
 *   in a day; a failure is silent and waits for the next day.
 * - While it is on, the UTC days World runs are noted (the last seven) in
 *   `custom.world_usage_ping` in settings.json, beside the attempt time.
 */

import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  parseUsagePingChoice,
  USAGE_PING_SETTING_KEY,
  type UsagePingChannel,
  type UsagePingPayload,
  type UsagePingStatus,
} from "../../../shared/usagePing";
import type { GuiSettings, GuiSettingsStore } from "../config/gui-settings";
import type { Clock, Scheduler } from "./clock";

/**
 * settings.json `custom` entry with the days noted and the last attempt.
 *
 * @internal
 */
export const USAGE_PING_STATE_KEY = "world_usage_ping";
/** @internal At most one attempt a day. */
export const USAGE_PING_INTERVAL_MS = 24 * 60 * 60_000;
/** @internal Each ping waits a random delay of up to this. */
export const USAGE_PING_JITTER_MS = 60 * 60_000;
/** @internal A ping with no answer in this time is given up. */
export const USAGE_PING_TIMEOUT_MS = 10_000;
const DAYS_KEPT = 7;
const DAY_MS = 24 * 60 * 60_000;

type PingFetch = (
  url: string,
  init: RequestInit & { signal: AbortSignal },
) => Promise<Response>;

type PingState = { days: string[]; last_attempt_at: number | null };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

function parseState(value: unknown): PingState {
  const v = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const days = Array.isArray(v.days)
    ? v.days
        .filter((day): day is string => typeof day === "string")
        .filter((day) => ISO_DAY.test(day))
        .slice(-DAYS_KEPT)
    : [];
  const at = v.last_attempt_at;
  return {
    days,
    last_attempt_at: typeof at === "number" && Number.isFinite(at) ? at : null,
  };
}

/** The environment turns the ping off for managed installs. */
export function usagePingForcedOff(
  env: Record<string, string | undefined>,
): boolean {
  const value = env.HERDR_WORLD_USAGE_PING?.trim().toLowerCase();
  return (
    value === "off" || value === "0" || value === "false" || value === "no"
  );
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The usage-ping address as World uses it; throws when it is not one:
 * HTTPS, or HTTP to a loopback address, with no credentials, query or
 * fragment.
 */
export function normalizeUsagePingUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("must be an HTTP(S) URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error("must be an HTTP(S) URL");
  const loopback =
    LOOPBACK.has(url.hostname) || /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
  if (url.protocol === "http:" && !loopback)
    throw new Error("must use HTTPS unless the address is loopback");
  if (url.username || url.password)
    throw new Error("must not contain credentials");
  if (url.search || url.hash)
    throw new Error("must not contain a query or fragment");
  return url.href;
}

/**
 * The configured address, or null when none is set or it is invalid.
 *
 * @internal
 */
export function usagePingEndpoint(
  env: Record<string, string | undefined>,
): string | null {
  const value = env.HERDR_WORLD_USAGE_PING_URL?.trim();
  if (!value) return null;
  try {
    return normalizeUsagePingUrl(value);
  } catch {
    return null;
  }
}

/**
 * How World was installed, from its executable's path: Bun running the
 * source, a Homebrew keg, an npm package, a Herdr plugin, the installer's
 * default folder or any other binary.
 *
 * @internal
 */
export function usagePingChannel(
  execPath: string,
  home: string,
  exists: (path: string) => boolean = existsSync,
): UsagePingChannel {
  const name = basename(execPath).toLowerCase();
  if (name === "bun" || name === "bun.exe") return "source";
  let resolved = execPath;
  try {
    resolved = realpathSync(execPath);
  } catch {
    // Keep the path as given.
  }
  for (const path of [execPath, resolved]) {
    if (
      path.includes("/Cellar/") ||
      path.startsWith("/opt/homebrew/") ||
      path.includes("/.linuxbrew/")
    )
      return "homebrew";
  }
  for (const path of [execPath, resolved]) {
    if (/[\\/]node_modules[\\/]/.test(path)) return "npm";
  }
  const folder = dirname(resolved);
  if (exists(join(dirname(folder), "herdr-plugin.toml"))) return "plugin";
  if (folder === join(home, ".local", "bin")) return "installer";
  return "binary";
}

export type UsagePingOptions = {
  settings: Pick<GuiSettingsStore, "read" | "update">;
  clock: Clock;
  scheduler: Scheduler;
  version: string;
  os: string;
  arch: string;
  channel: UsagePingChannel;
  /** The service's environment: the off switch and the address. */
  env: Record<string, string | undefined>;
  /** The network seam; the real fetch in production. */
  fetch?: PingFetch;
  /** The random delay's source, 0 ≤ n < 1; Math.random in production. */
  random?: () => number;
};

export class UsagePing {
  readonly #options: UsagePingOptions;
  readonly #listeners = new Set<() => void>();
  readonly #forcedOff: boolean;
  readonly #endpoint: string | null;
  /** A choice was saved during this run: "later" then hides the card. */
  #choseThisRun = false;
  /** Whether the last look found the ping on. */
  #on = false;
  /** When it was first found on in this run, for the first ping's delay. */
  #onSince: number | null = null;
  /** The random delay for the next ping, drawn once per attempt. */
  #jitter: number | null = null;
  /** The UTC day last noted as active, so a day is written once. */
  #notedDay: string | null = null;
  /**
   * After settings could not be written for an attempt, none is due before
   * this time. Kept in memory only, so a full or read-only disk is tried
   * again a day later, never in a loop.
   */
  #deferredUntil: number | null = null;
  #timer: { cancel(): void } | null = null;
  #sending: Promise<void> | null = null;
  #abort: AbortController | null = null;
  #closed = false;

  constructor(options: UsagePingOptions) {
    this.#options = options;
    this.#forcedOff = usagePingForcedOff(options.env);
    this.#endpoint = usagePingEndpoint(options.env);
  }

  /** Read the saved choice and start the schedule when it is on. */
  async start(): Promise<void> {
    await this.#look();
  }

  /** A choice was just saved through World: look again. */
  async chosen(): Promise<void> {
    this.#choseThisRun = true;
    await this.#look();
  }

  /** What World publishes about the ping. */
  async status(): Promise<UsagePingStatus> {
    const { choice, state } = await this.#look();
    return {
      choice,
      sending: this.#on,
      ask:
        !this.#forcedOff &&
        (choice === null || (choice === "later" && !this.#choseThisRun)),
      forced_off: this.#forcedOff,
      endpoint: this.#endpoint,
      payload: this.#payload(state),
      last_attempt_at: state.last_attempt_at,
    };
  }

  /** Called after each attempt. */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Stops the schedule and any ping in flight. */
  async close(): Promise<void> {
    this.#closed = true;
    this.#timer?.cancel();
    this.#timer = null;
    this.#abort?.abort();
    await this.#sending;
  }

  async #look() {
    const settings = await this.#options.settings.read();
    const choice = parseUsagePingChoice(settings.ui[USAGE_PING_SETTING_KEY]);
    const state = parseState(settings.custom[USAGE_PING_STATE_KEY]);
    const on = !this.#forcedOff && choice === "on" && this.#endpoint !== null;
    if (on !== this.#on) {
      this.#on = on;
      this.#onSince = on ? this.#options.clock.now() : null;
      this.#jitter = null;
      this.#arm(state);
    }
    return { choice, state };
  }

  /** Exactly what a ping would carry now; today counts as active. */
  #payload(state: PingState): UsagePingPayload {
    const today = this.#options.clock.now();
    const recent = new Set(
      Array.from({ length: DAYS_KEPT }, (_, back) =>
        dayOf(today - back * DAY_MS),
      ),
    );
    const days = new Set(
      [...state.days, dayOf(today)].filter((day) => recent.has(day)),
    );
    const { version, os, arch, channel } = this.#options;
    return {
      schema: 1,
      version,
      os,
      arch,
      channel,
      days_active: Math.min(DAYS_KEPT, Math.max(1, days.size)),
    };
  }

  #due(state: PingState): number {
    this.#jitter ??= Math.floor(
      (this.#options.random ?? Math.random)() * USAGE_PING_JITTER_MS,
    );
    const from =
      state.last_attempt_at === null
        ? (this.#onSince ?? this.#options.clock.now())
        : state.last_attempt_at + USAGE_PING_INTERVAL_MS;
    return Math.max(from + this.#jitter, this.#deferredUntil ?? 0);
  }

  #arm(state: PingState) {
    this.#timer?.cancel();
    this.#timer = null;
    if (this.#closed || !this.#on || this.#sending) return;
    const { clock, scheduler } = this.#options;
    const due = this.#due(state);
    const timer = scheduler.schedule(
      () => {
        if (this.#timer !== timer) return;
        this.#timer = null;
        void this.#wake(due).catch(() => {});
      },
      Math.min(60_000, Math.max(0, due - clock.now())),
    );
    timer.unref?.();
    this.#timer = timer;
  }

  async #wake(due: number) {
    if (this.#closed || !this.#on) return;
    const attempt = this.#options.clock.now() >= due;
    let noted: { state: PingState; attempted: boolean; off?: boolean };
    try {
      noted = await this.#noteToday(attempt);
    } catch {
      // Settings could not be written: no ping without a saved attempt, and
      // no new write until the next day, so a failing disk is not retried in
      // a loop.
      const now = this.#options.clock.now();
      this.#notedDay = dayOf(now);
      if (attempt) this.#deferredUntil = now + USAGE_PING_INTERVAL_MS;
      noted = { state: await this.#saved(), attempted: false };
    }
    const { state, attempted } = noted;
    // Turned off in the file since the last look: look again, which stops.
    if (noted.off) {
      const { state: now } = await this.#look();
      if (this.#on && !this.#timer) this.#arm(now);
      return;
    }
    if (!attempted || this.#closed || !this.#on) {
      if (!this.#closed) this.#arm(state);
      return;
    }
    const sending = this.#send(state).finally(() => {
      this.#sending = null;
      this.#abort = null;
      this.#jitter = null;
      if (this.#closed) return;
      this.#arm(state);
      for (const listener of this.#listeners) listener();
    });
    this.#sending = sending;
    await sending;
  }

  async #saved(): Promise<PingState> {
    const settings = await this.#options.settings.read().catch(() => null);
    return parseState(settings?.custom[USAGE_PING_STATE_KEY]);
  }

  /**
   * Note today as active and, for an attempt, its time: written before the
   * request so a restart never sends twice in a day. Settings are written
   * only when the day is new or for an attempt.
   */
  async #noteToday(
    attempt: boolean,
  ): Promise<{ state: PingState; attempted: boolean; off: boolean }> {
    const now = this.#options.clock.now();
    const today = dayOf(now);
    if (!attempt && this.#notedDay === today)
      return { state: await this.#saved(), attempted: false, off: false };
    let next: PingState = { days: [], last_attempt_at: null };
    let attempted = false;
    let off = false;
    await this.#options.settings.update((current: GuiSettings) => {
      const state = parseState(current.custom[USAGE_PING_STATE_KEY]);
      next = state;
      // Only while it is still on; turned off since, nothing is noted.
      if (parseUsagePingChoice(current.ui[USAGE_PING_SETTING_KEY]) !== "on") {
        off = true;
        return current;
      }
      const days = state.days.includes(today)
        ? state.days
        : [...state.days, today].slice(-DAYS_KEPT);
      next = { days, last_attempt_at: attempt ? now : state.last_attempt_at };
      attempted = attempt;
      if (attempt) this.#deferredUntil = null;
      return {
        ...current,
        custom: { ...current.custom, [USAGE_PING_STATE_KEY]: next },
      };
    });
    if (next.days.includes(today)) this.#notedDay = today;
    return { state: next, attempted, off };
  }

  async #send(state: PingState): Promise<void> {
    if (!this.#endpoint) return;
    const { scheduler } = this.#options;
    const fetcher: PingFetch = this.#options.fetch ?? fetch;
    const abort = new AbortController();
    this.#abort = abort;
    const timer = scheduler.schedule(
      () => abort.abort(),
      USAGE_PING_TIMEOUT_MS,
    );
    timer.unref?.();
    try {
      const response = await fetcher(this.#endpoint, {
        method: "POST",
        body: JSON.stringify(this.#payload(state)),
        headers: {
          "content-type": "application/json",
          "user-agent": "herdr-world",
        },
        signal: abort.signal,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
      });
      await response.body?.cancel().catch(() => {});
    } catch {
      // Silent: the next attempt is a day later.
    } finally {
      timer.cancel();
    }
  }
}

/** This process's ping: its platform, install channel and environment. */
export function startServiceUsagePing(
  options: Pick<
    UsagePingOptions,
    "settings" | "clock" | "scheduler" | "version"
  >,
  warn: (line: string) => void,
): UsagePing {
  const ping = new UsagePing({
    ...options,
    os: process.platform,
    arch: process.arch,
    channel: usagePingChannel(process.execPath, homedir()),
    env: process.env,
  });
  void ping.start().catch((error) => warn(`World usage ping: ${error}`));
  return ping;
}
