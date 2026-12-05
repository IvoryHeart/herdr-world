import type * as Fs from "node:fs/promises";
import type { LimitObservation } from "./projection";

/** Harnesses whose subscription limits World reads through their own login. */
export const USAGE_ACCOUNT_HARNESSES = ["claude", "codex"] as const;
export type UsageAccountHarness = (typeof USAGE_ACCOUNT_HARNESSES)[number];

/**
 * One account read's outcome, numbers only:
 * - `read`: the harness's account endpoint answered with its windows;
 * - `signed-out`: the harness keeps no subscription login on this host;
 * - `sign-in`: its login has expired or the endpoint refused it, so the
 *   harness must sign in again (World never refreshes a token);
 * - `none`: the harness is not set up here, or uses an API key without
 *   subscription limits, or this host's runtime cannot make the request;
 * - `store`: the harness keeps its login where World does not read it (Codex
 *   set to its system keyring or to memory only), so World cannot ask and
 *   says so rather than claiming a sign-out;
 * - `failed`: anything else (network, rate limit, unexpected answer).
 */
export type AccountLimitRead =
  | { harness: UsageAccountHarness; state: "read"; limit: LimitObservation }
  | {
      harness: UsageAccountHarness;
      state: AccountLimitOutcome;
    };
type AccountLimitOutcome =
  | "signed-out"
  | "sign-in"
  | "none"
  | "store"
  | "failed";
/** Every outcome a host may report, as the wire validator accepts them. */
export const ACCOUNT_LIMIT_STATES: readonly AccountLimitRead["state"][] = [
  "read",
  "signed-out",
  "sign-in",
  "none",
  "store",
  "failed",
];

/** @internal The response shape the account read needs; tests build it. */
export type AccountResponse = {
  status: number;
  body: {
    getReader(): {
      read(): Promise<{ done: boolean; value?: Uint8Array }>;
      cancel(): Promise<void>;
    };
  } | null;
};
export type AccountPorts = {
  fs: Pick<typeof Fs, "lstat" | "readFile">;
  env: Record<string, string | undefined>;
  join(...parts: string[]): string;
  platform: string;
  /** The host runtime's fetch; absent on runtimes without one. */
  fetch?(
    url: string,
    init: {
      method: "GET";
      headers: Record<string, string>;
      redirect: "error";
      signal: AbortSignal;
    },
  ): Promise<AccountResponse>;
  /** macOS only: a generic password's value from the login keychain. */
  keychain?(service: string): Promise<string | null>;
  /** One request's deadline, from the host program's own timer. */
  deadline(): AbortSignal;
};

/**
 * Read one harness's subscription-limit windows through the login that
 * harness already holds on this host, with the same account request the
 * harness makes for its own usage view (docs/usage.md).
 *
 * The credential is read from the harness's own file (or macOS keychain
 * item) into a local variable, sent only in this one request's headers to
 * the harness's own endpoint, and dropped. Nothing else leaves this function
 * but window lengths, percentages and reset times: no token, account ID,
 * plan, error text or raw body. It never writes the harness's files and
 * never refreshes a token: an expired or refused login reads `sign-in`.
 *
 * Self-contained: the exact same function runs in the local Worker and, for a remote host, in World.
 */
export async function readAccountLimits(
  harness: UsageAccountHarness,
  /** The harness's configuration folder, resolved as the log reader does. */
  root: string,
  ports: AccountPorts,
  now: number,
): Promise<AccountLimitRead> {
  const outcome = (state: AccountLimitOutcome) => ({
    harness,
    state,
  });
  const isFile = async (path: string) => {
    try {
      const info = await ports.fs.lstat(path);
      return info.isFile() && info.size > 0 && info.size <= 65536;
    } catch {
      return false;
    }
  };
  const isDirectory = async (path: string) => {
    try {
      return (await ports.fs.lstat(path)).isDirectory();
    } catch {
      return false;
    }
  };
  const parse = (text: string | null) => {
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  const number = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  const percent = (value: unknown) => {
    const n = number(value);
    return n === null || n < 0 || n > 1000 ? null : Math.min(100, n);
  };
  const resetAt = (value: unknown) =>
    Number.isSafeInteger(value) &&
    (value as number) > now - 60_000 &&
    (value as number) < 1e14
      ? (value as number)
      : null;
  // A bounded body: at most 64 KiB is read, then the stream is cancelled.
  const request = async (url: string, headers: Record<string, string>) => {
    if (typeof ports.fetch !== "function") return null;
    try {
      const response = await ports.fetch(url, {
        method: "GET",
        headers,
        redirect: "error",
        signal: ports.deadline(),
      });
      if (response.status !== 200 || !response.body)
        return { status: response.status, value: null };
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          size += next.value?.length ?? 0;
          if (size > 65536) return { status: 0, value: null };
          if (next.value) chunks.push(next.value);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      return { status: 200, value: parse(new TextDecoder().decode(bytes)) };
    } catch {
      return { status: 0, value: null };
    }
  };
  const answered = (
    response: { status: number; value: any } | null,
    windows: LimitObservation["windows"] | null,
  ): AccountLimitRead => {
    if (!response) return outcome("none");
    if (response.status === 401 || response.status === 403)
      return outcome("sign-in");
    if (response.status !== 200 || !windows || !windows.length)
      return outcome("failed");
    return {
      harness,
      state: "read",
      limit: {
        at: now,
        source: harness === "claude" ? "claude-account" : "codex-account",
        windows,
      },
    };
  };
  try {
    if (harness === "claude") {
      const file = ports.join(root, ".credentials.json");
      let text: string | null = null;
      if (await isFile(file)) text = await ports.fs.readFile(file, "utf8");
      else if (
        ports.platform === "darwin" &&
        !ports.env.CLAUDE_CONFIG_DIR &&
        ports.keychain
      )
        text = await ports.keychain("Claude Code-credentials");
      if (!text)
        return outcome((await isDirectory(root)) ? "signed-out" : "none");
      const login = parse(text)?.claudeAiOauth;
      text = null;
      let token: string | null =
        typeof login?.accessToken === "string" && login.accessToken.length
          ? login.accessToken
          : null;
      if (!token) return outcome("signed-out");
      const expires = number(login.expiresAt);
      if (expires !== null && expires <= now) return outcome("sign-in");
      const response = await request(
        "https://api.anthropic.com/api/oauth/usage",
        {
          Authorization: `Bearer ${token}`,
          "anthropic-beta": "oauth-2025-04-20",
          Accept: "application/json",
        },
      );
      token = null;
      const windows: LimitObservation["windows"] = [];
      for (const [key, minutes] of [
        ["five_hour", 300],
        ["seven_day", 10080],
      ] as const) {
        const window = response?.value?.[key];
        const used = percent(window?.utilization);
        if (used === null) continue;
        const parsed =
          typeof window.resets_at === "string"
            ? Date.parse(window.resets_at)
            : NaN;
        windows.push({
          window_minutes: minutes,
          used_percent: used,
          resets_at: resetAt(Number.isFinite(parsed) ? parsed : null),
        });
      }
      return answered(response, windows);
    }
    // Codex's `cli_auth_credentials_store` (config.toml, top level; default
    // `file`) says where its login lives. `keyring` and `ephemeral` never
    // keep auth.json, and `auto` keeps it only when the keyring failed, so a
    // missing file there is not a sign-out. World does not read the keyring.
    const config = ports.join(root, "config.toml");
    let store = "file";
    if (await isFile(config))
      for (const line of (await ports.fs.readFile(config, "utf8")).split(
        "\n",
      )) {
        if (/^\s*\[/.test(line)) break;
        const match =
          /^\s*cli_auth_credentials_store\s*=\s*["']?([a-z]+)["']?\s*(?:#.*)?$/.exec(
            line,
          );
        if (match) store = match[1]!;
      }
    if (store === "keyring" || store === "ephemeral") return outcome("store");
    const file = ports.join(root, "auth.json");
    if (!(await isFile(file)))
      return outcome(
        store === "auto"
          ? "store"
          : (await isDirectory(root))
            ? "signed-out"
            : "none",
      );
    const tokens = parse(await ports.fs.readFile(file, "utf8"))?.tokens;
    let token: string | null =
      typeof tokens?.access_token === "string" && tokens.access_token.length
        ? tokens.access_token
        : null;
    // An API-key login has no subscription windows to read.
    if (!token) return outcome("none");
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    if (typeof tokens.account_id === "string" && tokens.account_id.length)
      headers["ChatGPT-Account-Id"] = tokens.account_id;
    token = null;
    const response = await request(
      "https://chatgpt.com/backend-api/wham/usage",
      headers,
    );
    for (const key of Object.keys(headers)) delete headers[key];
    const windows: LimitObservation["windows"] = [];
    for (const key of ["primary_window", "secondary_window"]) {
      const window = response?.value?.rate_limit?.[key];
      const used = percent(window?.used_percent);
      const seconds = number(window?.limit_window_seconds);
      if (used === null || seconds === null || seconds <= 0) continue;
      const minutes = Math.round(seconds / 60);
      if (minutes <= 0 || minutes > 366 * 24 * 60) continue;
      if (windows.some((w) => w.window_minutes === minutes)) continue;
      const reset = number(window.reset_at);
      const after = number(window.reset_after_seconds);
      windows.push({
        window_minutes: minutes,
        used_percent: used,
        resets_at: resetAt(
          reset !== null
            ? Math.round(reset * 1000)
            : after !== null
              ? now + Math.round(after * 1000)
              : null,
        ),
      });
    }
    return answered(response, windows);
  } catch {
    return outcome("failed");
  }
}
