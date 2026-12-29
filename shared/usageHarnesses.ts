/**
 * The usage reader seam (#1029): what World can read about each harness's
 * usage. Every harness World supports gets World's own measurement (time at
 * work and waiting on you, and runs, from agent status); a harness listed
 * here also has a reader for what it records itself. Tokens and cost of any
 * other harness are not available, never zero. Later analysers plug in here.
 */
export type UsageReader = {
  /** Token counts (and any recorded cost) from the harness's session logs. */
  tokens: "session-log" | null;
  /** Subscription windows, from where the harness records them. */
  limits: "status-line" | "session-log" | null;
};

/** Harnesses whose session logs the host reader counts tokens from. */
export const USAGE_TOKEN_HARNESSES = [
  "claude",
  "codex",
  "pi",
  "gemini",
] as const;

const READERS: Readonly<Record<string, UsageReader>> = {
  claude: { tokens: "session-log", limits: "status-line" },
  codex: { tokens: "session-log", limits: "session-log" },
  pi: { tokens: "session-log", limits: null },
  gemini: { tokens: "session-log", limits: null },
};
const WORLD_ONLY: UsageReader = { tokens: null, limits: null };

/** The readers for one harness (World's own measurement always applies). */
export function usageReader(harness: string | null | undefined): UsageReader {
  return (
    (harness &&
      Object.prototype.hasOwnProperty.call(READERS, harness) &&
      READERS[harness]) ||
    WORLD_ONLY
  );
}

/** True when World can count this harness's tokens. */
export const usageReadsTokens = (harness: string | null | undefined) =>
  usageReader(harness).tokens !== null;

/**
 * The model vendors of the harnesses above, as LiteLLM's public price list
 * names them (its `litellm_provider`), whose prices World's built-in list and
 * optional daily download keep (#1890). Resellers and clouds that re-price
 * the same models are left out.
 */
export const USAGE_PRICE_PROVIDERS: ReadonlySet<string> = new Set([
  "anthropic",
  "openai",
  "gemini",
  "xai",
  "deepseek",
  "mistral",
  "moonshot",
  "zai",
  "minimax",
]);

/**
 * A downloaded price list must price at least one model starting with each
 * of these, so an empty or foreign file never replaces a good list.
 */
export const USAGE_PRICE_LIST_REQUIRED = ["claude-", "gpt-"] as const;

/** The one line for subscribers on a flat plan. */
export const USAGE_SUBSCRIBER_NOTE =
  "On a flat plan (Claude Max, ChatGPT Pro), the dollars are what this use would cost at API prices, not what you pay.";
