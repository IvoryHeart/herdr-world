import { homedir } from "node:os";
import { configuredHome } from "./harness-folders";

/**
 * Claude Code's own record of the session one process runs, for Chat on a
 * runtime that reports no session (herdr-core).
 *
 * Claude Code registers interactive processes (and headless processes in newer releases) in
 * `${CLAUDE_CONFIG_DIR:-~/.claude}/sessions/<pid>.json` with its `pid`, the
 * `sessionId` it runs now (rewritten on every switch: `/clear`, `/resume`)
 * and `procStart`, the process's start time as the OS reports it: field 22
 * of `/proc/<pid>/stat` on Linux, `ps -o lstart=` (C locale, UTC) elsewhere.
 * A record is evidence for a process only while that start time is still
 * the live process's: a record left by a killed agent whose pid was reused
 * never names the new process's conversation.
 */

/**
 * This machine's Claude configuration directory as the host command below
 * resolves it in a child of this service: `$CLAUDE_CONFIG_DIR` when set and
 * non-empty, else `$HOME/.claude`. A transcript found by the record's ID is
 * looked up under the same directory.
 */
/** @internal */
export function claudeConfigDirectory(
  env: Record<string, string | undefined> = process.env,
): string {
  return configuredHome("claude", { env, home: env.HOME || homedir() });
}

/** @internal Claude Code reads no more of a record than this. */
export const CLAUDE_PROCESS_RECORD_LIMIT = 262_144;

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The session ID the record names for `pid`, or null unless the live
 * process's start time was the same before and after the read and equals
 * the record's `procStart`. Anything missing, torn or contradicting is no
 * evidence: Chat then asks for a link rather than guess.
 */
export function claudeProcessSession(
  pid: number,
  output: string,
): string | null {
  const first = output.indexOf("\n");
  const second = output.indexOf("\n", first + 1);
  if (first < 0 || second < 0) return null;
  const before = output.slice(0, first);
  const after = output.slice(first + 1, second);
  const text = output.slice(second + 1);
  if (!before || before !== after || text.length > CLAUDE_PROCESS_RECORD_LIMIT)
    return null;
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof record !== "object" || record === null) return null;
  const {
    pid: owner,
    procStart,
    sessionId,
  } = record as Record<string, unknown>;
  return owner === pid &&
    procStart === before &&
    typeof sessionId === "string" &&
    UUID.test(sessionId)
    ? sessionId
    : null;
}

/** Process record adapter for the host evidence reader. */
export const processRecord = {
  kind: "claude",
  limit: CLAUDE_PROCESS_RECORD_LIMIT,
  parse: claudeProcessSession,
};
