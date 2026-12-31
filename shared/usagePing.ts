/**
 * The opt-in usage ping (#1936, openspec change usage-ping): World's one
 * "I'm running" signal, off until the user says yes. This module holds the
 * shapes the service, the World snapshot and the views share; the service
 * (server/src/service/usage-ping.ts) derives the status and sends the ping.
 */

/** The World setting (`ui.usagePing` in settings.json) holding the choice. */
export const USAGE_PING_SETTING_KEY = "usagePing";

/** The user's answer; absent means World never asked. */
export type UsagePingChoice = "on" | "off" | "later";

export function parseUsagePingChoice(value: unknown): UsagePingChoice | null {
  return value === "on" || value === "off" || value === "later" ? value : null;
}

/** How World was installed, told from where its executable lives. */
const USAGE_PING_CHANNELS = [
  "homebrew",
  "npm",
  "plugin",
  "installer",
  "binary",
  "source",
] as const;
export type UsagePingChannel = (typeof USAGE_PING_CHANNELS)[number];

/** Everything a ping carries; nothing else is ever sent. */
export type UsagePingPayload = {
  schema: 1;
  /** World's version. */
  version: string;
  /** The runtime's platform name: linux, darwin, win32. */
  os: string;
  /** The runtime's processor name: x64, arm64. */
  arch: string;
  channel: UsagePingChannel;
  /** Days World ran in the last seven, 1–7. */
  days_active: number;
};

/** What World publishes about the ping, so every view shows the same. */
export type UsagePingStatus = {
  /** The saved choice; null when World never asked. */
  choice: UsagePingChoice | null;
  /** Whether World sends the ping now (consent, no override, an address). */
  sending: boolean;
  /** Whether views show the consent card. */
  ask: boolean;
  /** The install forces it off (`HERDR_WORLD_USAGE_PING=off`). */
  forced_off: boolean;
  /** The configured address, or null when none is set or it is invalid. */
  endpoint: string | null;
  /** Exactly what a ping would carry now. */
  payload: UsagePingPayload;
  /** When World last tried to send, ms since the epoch. */
  last_attempt_at: number | null;
};

const VERSION = /^[0-9A-Za-z.+-]{1,64}$/;
const NAME = /^[a-z0-9_]{1,32}$/;

/**
 * A payload as sent, or null when it is not one (the fake endpoint checks it).
 *
 * @internal
 */
export function parseUsagePingPayload(value: unknown): UsagePingPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v).sort().join(",");
  if (keys !== "arch,channel,days_active,os,schema,version") return null;
  if (
    v.schema !== 1 ||
    typeof v.version !== "string" ||
    !VERSION.test(v.version) ||
    typeof v.os !== "string" ||
    !NAME.test(v.os) ||
    typeof v.arch !== "string" ||
    !NAME.test(v.arch) ||
    !USAGE_PING_CHANNELS.includes(v.channel as UsagePingChannel) ||
    !Number.isInteger(v.days_active) ||
    (v.days_active as number) < 1 ||
    (v.days_active as number) > 7
  )
    return null;
  return value as UsagePingPayload;
}

/** The published status, or undefined when absent or malformed. */
export function parseUsagePingStatus(
  value: unknown,
): UsagePingStatus | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const v = value as Record<string, unknown>;
  const payload = parseUsagePingPayload(v.payload);
  if (
    !payload ||
    (v.choice !== null && !parseUsagePingChoice(v.choice)) ||
    typeof v.sending !== "boolean" ||
    typeof v.ask !== "boolean" ||
    typeof v.forced_off !== "boolean" ||
    (v.endpoint !== null && typeof v.endpoint !== "string") ||
    (v.last_attempt_at !== null && typeof v.last_attempt_at !== "number")
  )
    return undefined;
  return {
    choice: v.choice as UsagePingChoice | null,
    sending: v.sending,
    ask: v.ask,
    forced_off: v.forced_off,
    endpoint: v.endpoint as string | null,
    payload,
    last_attempt_at: v.last_attempt_at as number | null,
  };
}
