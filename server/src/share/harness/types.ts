/**
 * The adapter every harness plugs in through for a shared run (share-world
 * design D12). Adding a harness is one adapter plus its tests.
 */

import type { HarnessTokenKind } from "../../../../shared/harnessToken";

export type SharedRunSupport = {
  state: "supported" | "planned" | "not_supported";
  reason?: string;
};

export type SharedRunToken = {
  kind: HarnessTokenKind;
  value: string;
};

/**
 * The model calls a harness's run needs, which World makes for it (D5). The
 * run itself gets the relay's address and a placeholder, never a credential.
 */
export type ModelAccess = {
  /** The provider's one address, `https` and nothing but an origin. */
  readonly origin: string;
  /** The only calls passed on: method, and path with its query, as sent. */
  readonly calls: readonly { method: string; target: string }[];
  /** Lower case names; one ending in `*` stands for all it begins. */
  readonly requestHeaders: readonly string[];
  readonly responseHeaders: readonly string[];
  /** The header each kind of credential travels in, and what is before it. */
  readonly credentialHeader: Record<
    HarnessTokenKind,
    { name: string; prefix: string }
  >;
  /**
   * What each call asks of the model, for the run's allowance (R2-A1): the
   * models a run may name (one ending in `*` stands for all it begins) and
   * how a call's body says which model and how many output tokens at most.
   * `read` gives null for a body it can't read; World refuses that call.
   */
  readonly meter: {
    readonly models: readonly string[];
    read(body: Uint8Array): { model: string; outputTokens: number } | null;
  };
};

/** What a run is given in place of a credential. */
export type RunAccess = {
  /** Where the relay listens, on the container's own loopback. */
  address: string;
  /** Worth something only to this run's broker, and only while it runs. */
  placeholder: string;
  kind: HarnessTokenKind;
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

/** What to start for a headless run: the prompt travels on stdin, not argv. */
export type HeadlessCommand = { argv: string[]; stdin: string };

export interface SharedRunHarness {
  /** Herdr's agent id, as in shared/harnessRegistry.ts. */
  readonly id: string;
  readonly support: SharedRunSupport;
  /**
   * Where the harness saves a login, relative to the container account's
   * home. World mounts an empty read-only file over each, so a login saved
   * by hand in a shared container can't be reused by later runs (D5).
   */
  readonly savedLoginFiles: readonly string[];
  /**
   * Where the pair-box image installs the harness: an absolute, root-owned
   * path (containers/pair-box/Containerfile). A shared run starts exactly
   * this program; it is never looked up on the account's PATH or in its
   * home, which the other person writes.
   */
  readonly pairBoxExecutable: string;
  /**
   * The headless command: argv (program first, options only) and the prompt
   * as stdin, so a prompt can never be read as an option. Throws a plain
   * error for an option value the harness would not accept.
   */
  headlessArgv(prompt: string, options?: SharedRunOptions): HeadlessCommand;
  /** The model calls World makes for its runs. */
  readonly model: ModelAccess;
  /** Environment variables for the run; names are safe for herdr-core. */
  runEnv(access: RunAccess): Record<string, string>;
  /** Reads one output line; unknown or malformed lines are `ignored`. */
  readOutputLine(line: string): SharedRunEvent;
  isQuotaExhausted(event: SharedRunEvent): boolean;
  handoverPrompt(input: HandoverInput): string;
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
