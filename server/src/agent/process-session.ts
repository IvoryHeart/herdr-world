/**
 * The conversation a harness process names, from its own records on the
 * agent's host (local or over SSH), whichever runtime runs it. A runtime
 * says only which process is in front of a terminal; this reads what that
 * process holds. World's conversation claim (world/process-conversations.ts)
 * and Chat for herdr-core terminals (herdr-core/agent-sessions.ts) use it.
 */
import type { ProcessUnknown } from "./process-transcript";
import type { AgentSessionFileAccess } from "./session-file-access";
import { harnessName, harnessOfArgv } from "../herdr-core/harness";

/** A session named by ID or by an absolute transcript path. */
export type HarnessSession = { kind: "id" | "path"; value: string };

/** A process a runtime lists in front of a terminal. */
export type FrontProcess = { pid?: unknown; name?: unknown; argv?: unknown };

/**
 * A native session record or writable transcript owned by the foreground,
 * read on the agent's host. Only the harness process itself counts: a
 * wrapper in front (a shell running a script that starts the harness) is no
 * evidence. A failed read is no evidence either. A Codex read that names no
 * single current thread is `unknown`: the caller keeps the conversation
 * unknown rather than fall back to an older claim such as launch arguments.
 */
export async function processSession(
  agent: string,
  foreground: FrontProcess | undefined,
  files: AgentSessionFileAccess,
): Promise<HarnessSession | ProcessUnknown | undefined> {
  if (
    (agent !== "claude" && agent !== "codex") ||
    typeof foreground?.pid !== "number" ||
    (harnessOfArgv(foreground.argv) ?? harnessName(foreground.name)) !== agent
  )
    return;
  if (agent === "claude") {
    const id = await files
      .findClaudeSessionForProcess?.(foreground.pid)
      .catch(() => null);
    if (id) return { kind: "id", value: id };
  }
  const session = await files
    .findAgentSessionForProcess?.(agent, foreground.pid)
    .catch(() => null);
  // A caller can choose any --debug-file name, including another UUID.
  // Only the native default debug filename supplies session evidence.
  if (
    agent === "claude" &&
    session?.kind === "id" &&
    (!Array.isArray(foreground.argv) ||
      foreground.argv.some(
        (arg) =>
          typeof arg === "string" &&
          (arg === "--debug-file" || arg.startsWith("--debug-file=")),
      ))
  )
    return;
  return session ?? undefined;
}
