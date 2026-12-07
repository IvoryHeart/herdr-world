import {
  buildHandoverPrompt,
  isSafeEnvName,
  type SharedRunEvent,
  type SharedRunHarness,
  type SharedRunOptions,
  type SharedRunToken,
} from "./types";

const SUMMARY_LIMIT = 200;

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

export const claudeSharedRun: SharedRunHarness = {
  id: "claude",
  support: { state: "supported" },
  vaultSecret: "claude.token",

  headlessArgv(prompt: string, options: SharedRunOptions = {}): string[] {
    const argv = [
      "claude",
      "-p",
      prompt,
      "--output-format",
      "stream-json",
      "--verbose",
    ];
    if (options.model) argv.push("--model", options.model);
    if (options.resumeSessionId) argv.push("--resume", options.resumeSessionId);
    if (
      options.maxTurns !== undefined &&
      Number.isInteger(options.maxTurns) &&
      options.maxTurns > 0
    )
      argv.push("--max-turns", String(options.maxTurns));
    return argv;
  },

  credentialEnv(token: SharedRunToken): Record<string, string> {
    const name =
      token.kind === "oauth" ? "CLAUDE_CODE_OAUTH_TOKEN" : "ANTHROPIC_API_KEY";
    if (!isSafeEnvName(name)) throw new Error("Unsafe credential variable.");
    return { [name]: token.value };
  },

  readOutputLine(line: string): SharedRunEvent {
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
