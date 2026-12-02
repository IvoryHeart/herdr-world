/**
 * The session a core agent's launch arguments name, Chat's fallback after
 * the process's own record (agent/process-session.ts) names none. Core has
 * no session-report API.
 */
import { isAbsolute } from "node:path";
import type { HarnessSession } from "../agent/process-session";

/** Resume flags verified in Herdr's agent_resume.rs, not guessed filenames,
 * and the caller-chosen IDs World launches with (operations.ts). */
export function argvSession(
  agent: string,
  argv: unknown,
): HarnessSession | undefined {
  if (!Array.isArray(argv)) return;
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
