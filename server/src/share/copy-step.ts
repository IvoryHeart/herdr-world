/**
 * One step of a copy-in (openspec share-world, task 2.4): a fixed argv
 * through the injected `CopyProcess`, with how it ended turned into a plain
 * sentence. A step that fails throws a `CopyInError`, which ends only the
 * item it belongs to; the process's raw output never reaches a person.
 */
import {
  type CopyProcess,
  type CopyProcessOptions,
  type CopyProcessResult,
  CopyProcessTimeout,
} from "./copy-process";

/**
 * Why one item didn't copy. `refused`: something the person can change (not
 * a repository, a secret found, already there). `failed`: a tool or the
 * container didn't do what it was asked.
 */
export class CopyInError extends Error {
  readonly status: "refused" | "failed";
  constructor(status: "refused" | "failed", message: string) {
    super(message);
    this.name = "CopyInError";
    this.status = status;
  }
}

/**
 * How an item that threw ended: its own refusal or failure with its plain
 * sentence, or, for anything unexpected, a failure with `general` (never the
 * error's raw text).
 */
export function failureOf(
  error: unknown,
  general: string,
): { status: "refused" | "failed"; reason: string } {
  return error instanceof CopyInError
    ? { status: error.status, reason: error.message }
    : { status: "failed", reason: general };
}

/** Throw a refusal with one plain sentence. */
export function refuse(message: string): never {
  throw new CopyInError("refused", message);
}

/** A Node file-system or spawn error's `code` ("ENOENT" and the like), if any. */
export function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

/**
 * Run one step. `tool` names the program for the person ("Git", "Docker"),
 * `doing` what it was asked ("make the bundle"). A non-zero exit is returned
 * when `allowExit` lists it, so a caller can read "no such branch" or
 * "already there" from an exit code; any other ends the item as failed.
 */
export async function runStep(
  process: CopyProcess,
  argv: readonly string[],
  options: CopyProcessOptions,
  words: { tool: string; doing: string; allowExit?: readonly number[] },
): Promise<CopyProcessResult> {
  let result: CopyProcessResult;
  try {
    result = await process(argv, options);
  } catch (error) {
    if (error instanceof CopyProcessTimeout)
      throw new CopyInError(
        "failed",
        `${words.tool} didn't ${words.doing} in time.`,
      );
    if (errorCode(error) === "ENOENT")
      throw new CopyInError(
        "failed",
        `${words.tool} isn't installed on this computer.`,
      );
    throw new CopyInError("failed", `${words.tool} couldn't ${words.doing}.`);
  }
  if (result.code !== 0 && !words.allowExit?.includes(result.code))
    throw new CopyInError("failed", `${words.tool} couldn't ${words.doing}.`);
  return result;
}

/** A step's standard output as text. */
export function textOf(result: CopyProcessResult): string {
  return new TextDecoder().decode(result.stdout);
}
