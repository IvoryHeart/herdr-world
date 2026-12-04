import {
  COLLEGE_HARNESSES,
  type College,
  collegeState,
  sanitizeHostCollege,
} from "../../../shared/harnessColleges";
import type { HarnessReadiness } from "../../../shared/harnessReadiness";
import { sshCommandArgv } from "../terminal/ssh-command";
import type { CoreHost } from "../herdr-core/host";
import { shQuote } from "../utils/process-utils";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";
import { type CollegeHostInput, collegeHostProgram } from "./college-host";

/**
 * Where the college program runs: one POSIX `sh` script on the host, locally
 * or over SSH, for a Herdr TUI connection or a herdr-core host alike.
 */
export type CollegeRunner = {
  /** World's own computer: World's executable runs the program. */
  local: boolean;
  windows: boolean;
  run(
    script: string,
    timeoutMs: number,
  ): Promise<{ code: number; stdout: string }>;
};

export function tuiCollegeRunner(options: {
  host?: string;
  windows: boolean;
  run: RunProcessWithCodeTimeout;
}): CollegeRunner {
  const { host, windows, run } = options;
  return {
    local: !host,
    windows,
    run: (script, timeoutMs) =>
      run(
        host
          ? sshCommandArgv(host, `sh -c ${shQuote(script)}`)
          : ["/bin/sh", "-c", script],
        timeoutMs,
      ),
  };
}

export function coreCollegeRunner(host: CoreHost): CollegeRunner {
  return {
    local: !host.destination,
    windows: host.windows,
    run: (script, timeoutMs) => host.run(script, timeoutMs),
  };
}

/** The `sh` line that runs the program with Bun or Node on the host. */
function collegeHostCommand(local: boolean, input: CollegeHostInput) {
  const program = shQuote(collegeHostProgram());
  const argument = shQuote(JSON.stringify(input));
  if (local)
    return `cd / && BUN_BE_BUN=1 ${shQuote(process.execPath)} --no-env-file -e ${program} ${argument}`;
  return `cd / && P=${program}; A=${argument}; for k in bun node; do p=$(command -v "$k" 2>/dev/null) && break; p=; done; [ -n "$p" ] || exit 3; if [ "$k" = bun ]; then BUN_BE_BUN=1 "$p" --no-env-file -e "$P" "$A"; else "$p" -e "$P" "$A"; fi`;
}

class CollegeHostError extends Error {}

/** Run the college program once; its one JSON line, or a CollegeHostError. */
export async function runCollegeHost(
  runner: CollegeRunner,
  input: CollegeHostInput,
  timeoutMs = 15_000,
): Promise<Record<string, unknown>> {
  if (runner.windows)
    throw new CollegeHostError(
      "World cannot read colleges on a Windows host yet.",
    );
  const result = await runner.run(
    collegeHostCommand(runner.local, input),
    timeoutMs,
  );
  if (result.code === 3)
    throw new CollegeHostError(
      "The host has neither Bun nor Node to read colleges with.",
    );
  if (result.code !== 0)
    throw new CollegeHostError("World could not read this host's colleges.");
  try {
    const parsed: unknown = JSON.parse(result.stdout.trim());
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed as Record<string, unknown>;
  } catch {}
  throw new CollegeHostError("The host's colleges could not be read.");
}

/**
 * Every college on one host: readiness for each harness, and the skills and
 * servers of the harnesses whose attachment World supports (D5). Without a
 * room, only user, shared, plugin and built-in items: repository items
 * depend on the room and are read again at each launch. `live` sweeps
 * per-launch files.
 */
export async function readHostColleges(
  runner: CollegeRunner,
  readiness: () => Promise<HarnessReadiness[]>,
  options: {
    cwd?: string;
    live?: { owner: string; terminals: readonly string[] };
  } = {},
): Promise<College[]> {
  const [ready, read] = await Promise.all([
    readiness().catch(() => [] as HarnessReadiness[]),
    runCollegeHost(runner, {
      mode: "read",
      ...(options.cwd ? { cwd: options.cwd } : {}),
      ...(options.live
        ? {
            live: {
              owner: options.live.owner,
              terminals: [...options.live.terminals],
            },
          }
        : {}),
    }),
  ]);
  return COLLEGE_HARNESSES.map((harness) => {
    const listed = sanitizeHostCollege(read[harness]);
    const readiness = ready.find((row) => row.kind === harness) ?? null;
    return {
      harness,
      readiness,
      state: collegeState(readiness),
      ...listed,
    };
  });
}
