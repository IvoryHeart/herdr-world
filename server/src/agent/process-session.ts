/**
 * The conversation a harness process names, from its own records on the
 * agent's host (local or over SSH), whichever runtime runs it. A runtime
 * says only which process is in front of a terminal; this reads what that
 * process holds. World's conversation claim (world/process-conversations.ts)
 * uses it; Chat reads the conversation World publishes.
 */
import { isAbsolute } from "node:path";
import type { ProcessUnknown } from "./process-transcript";
import type { AgentSessionFileAccess } from "./session-file-access";
import { harnessName, harnessOfArgv } from "../herdr-core/harness";
import { HostUnavailableError } from "../host-access/host";

/** A session named by ID or by an absolute transcript path. */
export type HarnessSession = { kind: "id" | "path"; value: string };

/** A process a runtime lists in front of a terminal. */
export type FrontProcess = { pid?: unknown; name?: unknown; argv?: unknown };

/**
 * A native session record or writable transcript owned by the foreground,
 * read on the agent's host. Only the harness process itself counts: a
 * wrapper in front (a shell running a script that starts the harness) is no
 * evidence. A failed read is no evidence either; when the host itself could
 * not be read and nothing named a conversation, that failure is thrown so the
 * caller can say so. A Codex read that names no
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
  // A read the host could not answer is no evidence, but it is not "names
  // nothing" either: it is thrown when nothing else named a conversation.
  let unread: HostUnavailableError | undefined;
  const failed = (error: unknown) => {
    if (error instanceof HostUnavailableError) unread ??= error;
    return null;
  };
  if (agent === "claude") {
    const id = await files
      .findClaudeSessionForProcess?.(foreground.pid)
      .catch(failed);
    if (id) return { kind: "id", value: id };
  }
  const session = await files
    .findAgentSessionForProcess?.(agent, foreground.pid)
    .catch(failed);
  if (!session && unread) throw unread;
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

/** Harnesses whose launch arguments can name their session. */
export const LAUNCH_SESSION_HARNESSES: ReadonlySet<string> = new Set([
  "claude",
  "codex",
  "pi",
  "kimi",
  "omp",
]);

/**
 * The session a harness process's launch arguments name: World's weakest
 * claim, taken only when the process's own record and the runtime's report
 * name nothing (a `/clear` after `--resume` starts another). Resume flags
 * are verified in Herdr's agent_resume.rs, not guessed filenames, plus the
 * caller-chosen IDs World launches with (herdr-core/operations.ts).
 */
export function launchSession(
  agent: string,
  argv: unknown,
): HarnessSession | undefined {
  if (!Array.isArray(argv) || !LAUNCH_SESSION_HARNESSES.has(agent)) return;
  const flags =
    agent === "claude"
      ? ["--resume", "--session-id"]
      : agent === "pi"
        ? ["--session", "--session-id"]
        : agent === "kimi"
          ? ["--session"]
          : agent === "omp"
            ? ["--resume"]
            : [];
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (typeof arg !== "string") continue;
    const flag = flags.find((f) => arg === f || arg.startsWith(`${f}=`));
    const value = flag
      ? arg.includes("=")
        ? arg.slice(flag.length + 1)
        : argv[i + 1]
      : agent === "codex" && arg === "resume"
        ? argv[i + 1]
        : undefined;
    if (typeof value === "string" && value && !value.startsWith("-"))
      return { kind: isAbsolute(value) ? "path" : "id", value };
  }
}
