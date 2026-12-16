import { isCoreEnvName } from "../../herdr-core/run-params";
import {
  buildHandoverPrompt,
  type HeadlessCommand,
  type RunAccess,
  type SharedRunEvent,
  type SharedRunHarness,
  type SharedRunOptions,
} from "./types";

const SUMMARY_LIMIT = 200;
/** A longer output line is not a stream event; it is dropped unparsed. */
const MAX_LINE_LENGTH = 1_000_000;
/** Models and session ids: letters, digits and `._:-`, never leading `-`. */
const OPTION_VALUE = /^[A-Za-z0-9._:][A-Za-z0-9._:-]{0,127}$/;
const MAX_TURNS_LIMIT = 1000;

function clip(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > SUMMARY_LIMIT
    ? `${flat.slice(0, SUMMARY_LIMIT - 1)}…`
    : flat;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v ? v : undefined;

const QUOTA_TEXT =
  /usage limit|rate limit|limit reached|quota|out of (extra )?usage/i;

/** "...limit reached|1700000000" carries the reset as epoch seconds. */
function resetFromText(text: string): number | undefined {
  const m = /\|(\d{9,13})\b/.exec(text);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n > 1e11 ? Math.floor(n / 1000) : n;
}

function readAssistant(message: unknown): SharedRunEvent {
  const content = isRecord(message) ? message.content : undefined;
  if (!Array.isArray(content)) return { type: "ignored" };
  for (const part of content) {
    if (!isRecord(part)) continue;
    if (part.type === "tool_use") {
      const name = str(part.name) ?? "tool";
      return { type: "progress", kind: "tool", summary: clip(`Using ${name}`) };
    }
    if (part.type === "text") {
      const text = str(part.text);
      if (text?.trim())
        return { type: "progress", kind: "text", summary: clip(text) };
    }
  }
  return { type: "ignored" };
}

function readResult(obj: Record<string, unknown>): SharedRunEvent {
  const sessionId = str(obj.session_id);
  const text = str(obj.result) ?? "";
  if (obj.is_error === true || (str(obj.subtype) ?? "").startsWith("error")) {
    if (QUOTA_TEXT.test(text)) {
      return {
        type: "quota_exhausted",
        reason: clip(text.replace(/\|\d+$/, "")),
        resetsAt: resetFromText(text),
      };
    }
    const subtype = str(obj.subtype);
    return {
      type: "failed",
      reason: clip(text) || (subtype ? `Run ended: ${subtype}` : "Run failed."),
      sessionId,
    };
  }
  if (obj.is_error === false) {
    const usage = isRecord(obj.usage)
      ? {
          inputTokens: num(obj.usage.input_tokens),
          outputTokens: num(obj.usage.output_tokens),
        }
      : undefined;
    return {
      type: "finished",
      sessionId,
      costUsd: num(obj.total_cost_usd) ?? num(obj.cost_usd),
      usage,
      result: text ? clip(text) : undefined,
    };
  }
  return { type: "ignored" };
}

/** The value of a `--model` or `--resume` option, or a plain error. */
function checkOptionValue(label: string, value: string): string {
  if (!OPTION_VALUE.test(value)) throw new Error(`The ${label} is not valid.`);
  return value;
}

/** The options of a headless run; every value is checked before use. */
function optionArgs(options: SharedRunOptions): string[] {
  const args: string[] = [];
  if (options.model !== undefined)
    args.push("--model", checkOptionValue("model", options.model));
  if (options.resumeSessionId !== undefined)
    args.push(
      "--resume",
      checkOptionValue("session id", options.resumeSessionId),
    );
  if (options.maxTurns !== undefined) {
    const turns = options.maxTurns;
    if (!Number.isInteger(turns) || turns < 1 || turns > MAX_TURNS_LIMIT)
      throw new Error("The turn limit is not valid.");
    args.push("--max-turns", String(turns));
  }
  return args;
}

export const claudeSharedRun: SharedRunHarness = {
  id: "claude",
  support: { state: "supported" },
  savedLoginFiles: [".claude/.credentials.json"],
  // `npm install -g` as root in the image: a root-owned link to the
  // package's native binary.
  pairBoxExecutable: "/usr/local/bin/claude",

  headlessArgv(
    prompt: string,
    options: SharedRunOptions = {},
  ): HeadlessCommand {
    // `-p` without a prompt argument reads the prompt from stdin, so no
    // prompt text is ever parsed as an option.
    return {
      argv: [
        "claude",
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        ...optionArgs(options),
      ],
      stdin: prompt,
    };
  },

  // What `claude -p` 2.1.337 asks with a base address of its own and
  // nonessential traffic off: seen with a stand-in provider (design D5).
  model: {
    origin: "https://api.anthropic.com",
    calls: [
      "/v1/messages",
      "/v1/messages?beta=true",
      "/v1/messages/count_tokens",
      "/v1/messages/count_tokens?beta=true",
    ].map((target) => ({ method: "POST", target })),
    requestHeaders: [
      "accept",
      "content-type",
      "user-agent",
      "anthropic-beta",
      "anthropic-version",
      "anthropic-dangerous-direct-browser-access",
      "x-app",
      "x-claude-code-session-id",
      "x-stainless-*",
    ],
    // Not the account's own name (`anthropic-organization-id`).
    responseHeaders: [
      "content-type",
      "request-id",
      "retry-after",
      "x-should-retry",
      "anthropic-ratelimit-*",
    ],
    credentialHeader: {
      oauth: { name: "authorization", prefix: "Bearer " },
      api_key: { name: "x-api-key", prefix: "" },
    },
    // Messages and token counts name their model; a message call says the
    // most it may answer with (`max_tokens`), a count asks for none.
    meter: {
      models: ["claude-*"],
      read(body) {
        try {
          const call: unknown = JSON.parse(new TextDecoder().decode(body));
          if (!isRecord(call) || typeof call.model !== "string") return null;
          const most = call.max_tokens;
          if (most === undefined) return { model: call.model, outputTokens: 0 };
          return typeof most === "number" && Number.isInteger(most) && most >= 0
            ? { model: call.model, outputTokens: most }
            : null;
        } catch {
          return null;
        }
      },
    },
  },

  runEnv({ address, placeholder, kind }: RunAccess): Record<string, string> {
    const env = {
      ANTHROPIC_BASE_URL: address,
      [kind === "oauth" ? "CLAUDE_CODE_OAUTH_TOKEN" : "ANTHROPIC_API_KEY"]:
        placeholder,
      // The container has no network for updates, reports or telemetry.
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    };
    if (!Object.keys(env).every(isCoreEnvName))
      throw new Error("Unsafe credential variable.");
    return env;
  },

  readOutputLine(line: string): SharedRunEvent {
    if (line.length > MAX_LINE_LENGTH) return { type: "ignored" };
    let obj: unknown;
    try {
      obj = JSON.parse(line);
    } catch {
      return { type: "ignored" };
    }
    if (!isRecord(obj)) return { type: "ignored" };
    try {
      if (obj.type === "assistant") return readAssistant(obj.message);
      if (obj.type === "result") return readResult(obj);
      if (obj.type === "rate_limit_event") {
        const info = isRecord(obj.rate_limit_info) ? obj.rate_limit_info : {};
        if (info.status === "rejected") {
          return {
            type: "quota_exhausted",
            reason: "Usage limit reached.",
            resetsAt: num(info.resetsAt),
          };
        }
      }
    } catch {
      return { type: "ignored" };
    }
    return { type: "ignored" };
  },

  isQuotaExhausted(event: SharedRunEvent): boolean {
    return event.type === "quota_exhausted";
  },

  handoverPrompt: buildHandoverPrompt,
};
