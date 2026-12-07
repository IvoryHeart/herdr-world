/**
 * The adapter every harness plugs in through for a shared run (share-world
 * design D12). Adding a harness is one adapter plus its tests.
 */

export type SharedRunSupport = {
  state: "supported" | "planned" | "not_supported";
  reason?: string;
};

export type SharedRunToken = {
  kind: "oauth" | "api_key";
  value: string;
};

export type SharedRunOptions = {
  model?: string;
  resumeSessionId?: string;
  maxTurns?: number;
};

/** One line of harness output, read into a small event. Never holds a token. */
export type SharedRunEvent =
  | { type: "progress"; kind: "text" | "tool"; summary: string }
  | {
      type: "finished";
      sessionId?: string;
      costUsd?: number;
      usage?: { inputTokens?: number; outputTokens?: number };
      result?: string;
    }
  | { type: "failed"; reason: string; sessionId?: string }
  | { type: "quota_exhausted"; reason: string; resetsAt?: number }
  | { type: "ignored" };

export type HandoverInput = {
  task: string;
  summary: string;
  gitState: string;
};

export interface SharedRunHarness {
  /** Herdr's agent id, as in shared/harnessRegistry.ts. */
  readonly id: string;
  readonly support: SharedRunSupport;
  /** The Vault secret that holds this harness's token. */
  readonly vaultSecret: string;
  /** The full argv, program first. The prompt is one element, never joined. */
  headlessArgv(prompt: string, options?: SharedRunOptions): string[];
  /** Environment variables for the run; names are safe for herdr-core. */
  credentialEnv(token: SharedRunToken): Record<string, string>;
  /** Reads one output line; unknown or malformed lines are `ignored`. */
  readOutputLine(line: string): SharedRunEvent;
  isQuotaExhausted(event: SharedRunEvent): boolean;
  handoverPrompt(input: HandoverInput): string;
}

/** Variable names herdr-core accepts (server/src/herdr-core/run-params.ts). */
export const SHARED_ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

export function isSafeEnvName(name: string): boolean {
  return SHARED_ENV_NAME.test(name) && !name.startsWith("HC_");
}

/** Shared handover text, the same for every harness. */
export function buildHandoverPrompt(input: HandoverInput): string {
  return [
    "You are continuing a task another agent started. That agent stopped before finishing.",
    "",
    "Task:",
    input.task.trim(),
    "",
    "What was done so far:",
    input.summary.trim(),
    "",
    "Current git state:",
    input.gitState.trim(),
    "",
    "Continue from here. Check the git state first, do not redo finished work, and finish the task.",
  ].join("\n");
}
