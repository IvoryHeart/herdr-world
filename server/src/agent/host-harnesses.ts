import {
  ATTACH_HARNESSES,
  type HostHarness,
  harnessState,
  sanitizeHostHarness,
} from "../../../shared/hostHarnesses";
import type { HarnessReadiness } from "../../../shared/harnessReadiness";
import { sshCommandArgv } from "../terminal/ssh-command";
import type { CoreHost } from "../herdr-core/host";
import { shQuote } from "../utils/process-utils";
import type {
  RunProcessWithCodeTimeout,
  RunProcessWithInputTimeout,
} from "../workspace/file-types";
import {
  HarnessHostError,
  type HarnessRunner,
  runHarnessHost,
} from "./harness-host";

export { HarnessHostError, type HarnessRunner, runHarnessHost };

/** A host's harness files can take input only where World can send it. */
const noInput = () =>
  Promise.reject(
    new HarnessHostError("World cannot write harness files on this host."),
  );

export function tuiHarnessRunner(options: {
  host?: string;
  windows: boolean;
  run: RunProcessWithCodeTimeout;
  runInput?: RunProcessWithInputTimeout;
}): HarnessRunner {
  const { host, windows, run, runInput } = options;
  const argv = (script: string) =>
    host
      ? sshCommandArgv(host, `sh -c ${shQuote(script)}`)
      : ["/bin/sh", "-c", script];
  return {
    windows,
    run: (script, timeoutMs, input) =>
      input === undefined
        ? run(argv(script), timeoutMs)
        : runInput
          ? runInput(argv(script), input, timeoutMs)
          : noInput(),
  };
}

export function coreHarnessRunner(host: CoreHost): HarnessRunner {
  return {
    windows: host.windows,
    run: (script, timeoutMs, input) =>
      input === undefined
        ? host.run(script, timeoutMs)
        : host.runInput
          ? host.runInput(script, input, timeoutMs)
          : noInput(),
  };
}

/**
 * Every harness on one host: readiness for each harness, and the skills and
 * servers of the harnesses whose attachment World supports (D5). Without a
 * room, only user, shared, plugin and built-in items: repository items
 * depend on the room and are read again at each launch. `live` sweeps
 * per-launch files.
 */
export async function readHostHarnesses(
  runner: HarnessRunner,
  readiness: () => Promise<HarnessReadiness[]>,
  options: {
    cwd?: string;
    live?: { owner: string; terminals: readonly string[] };
  } = {},
): Promise<HostHarness[]> {
  const [ready, read] = await Promise.all([
    readiness().catch(() => [] as HarnessReadiness[]),
    runHarnessHost(runner, {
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
  return ATTACH_HARNESSES.map((harness) => {
    const listed = sanitizeHostHarness(read[harness]);
    const readiness = ready.find((row) => row.kind === harness) ?? null;
    return {
      harness,
      readiness,
      state: harnessState(readiness),
      ...listed,
    };
  });
}
