/**
 * One way to call a container engine's command line for every container
 * module (engine probes, placements): a fixed argv through the injected
 * `EngineRun`, bounded by its timeout, with the result classified so a
 * caller can tell "not installed" and "didn't answer" from a real failure.
 * The engine's raw text is kept only for classification; callers turn it
 * into plain sentences.
 */
import type { EngineRun } from "./engines";

export type EngineCallOutcome =
  | { kind: "ok"; stdout: string }
  | { kind: "failed"; output: string }
  | { kind: "missing" }
  | { kind: "timeout" };

const TIMED_OUT = / timed out after \d+ms$/;
const NOT_FOUND = /ENOENT|not found|No such file|Executable not found/i;

/** Run one engine command and classify how it ended. */
export async function callEngine(
  run: EngineRun,
  argv: string[],
  timeoutMs: number,
): Promise<EngineCallOutcome> {
  try {
    const result = await run(argv, timeoutMs);
    return result.code === 0
      ? { kind: "ok", stdout: result.stdout }
      : { kind: "failed", output: `${result.stderr}\n${result.stdout}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (TIMED_OUT.test(message)) return { kind: "timeout" };
    if (errorCode(error) === "ENOENT" || NOT_FOUND.test(message))
      return { kind: "missing" };
    return { kind: "failed", output: message };
  }
}

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

/** A plain JSON object, or null. */
export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** One JSON object from an engine's output, or null when it is anything else. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(text.trim()));
  } catch {
    return null;
  }
}
