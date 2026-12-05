import {
  ATTACH_HARNESSES,
  type HostHarness,
  harnessState,
  sanitizeHostHarness,
} from "../../../shared/hostHarnesses";
import type { HarnessReadiness } from "../../../shared/harnessReadiness";
import { sshCommandArgv } from "../terminal/ssh-command";
import type { CoreHost } from "../herdr-core/host";
import type { CoreHostFileMethod } from "../herdr-core/client";
import type {
  RunProcessWithCodeTimeout,
  RunProcessWithInputTimeout,
} from "../workspace/file-types";
import {
  commandHarnessRunner,
  coreHarnessRunner,
  HarnessHostError,
  type HarnessRunner,
} from "./harness-access";
import { runHarnessHost } from "./harness-host";

export {
  coreHarnessRunner,
  HarnessHostError,
  type HarnessRunner,
  runHarnessHost,
};

/**
 * A Herdr TUI host's harness files: Herdr has no file API, so one plain
 * command per file or listing, over the connection's SSH or with `sh` on
 * this computer (agent-university D5). Writes need `runInput`.
 */
export function tuiHarnessRunner(options: {
  host?: string;
  windows: boolean;
  run: RunProcessWithCodeTimeout;
  runInput?: RunProcessWithInputTimeout;
}): HarnessRunner {
  const { host, windows, run, runInput } = options;
  const argv = (line: string) =>
    host
      ? sshCommandArgv(host, line, [], "harness-host")
      : ["/bin/sh", "-c", line];
  return commandHarnessRunner({
    windows,
    run: (line, timeoutMs, input) =>
      input === undefined
        ? run(argv(line), timeoutMs)
        : runInput
          ? runInput(argv(line), input, timeoutMs)
          : Promise.reject(
              new HarnessHostError(
                "World cannot write harness files on this host.",
              ),
            ),
  });
}

type CoreFileSource = {
  manager: {
    list(): { id: string }[];
    readyRuntimeLease(id: string): {
      isCurrent(): boolean;
      runtime: unknown;
    } | null;
  };
  host(connectionId: string): CoreHost | null;
};

/** A core runtime that reads its host's files (`CoreConnectionRuntime`). */
export const coreFiles = (runtime: unknown) =>
  runtime &&
  typeof (runtime as { hostFiles?: unknown }).hostFiles === "function"
    ? (runtime as {
        hostFiles(
          method: CoreHostFileMethod,
          params: Record<string, unknown>,
          timeoutMs: number,
        ): Promise<unknown>;
      })
    : null;

/**
 * A TUI connection's host files through herdr-core where World has a ready
 * core connection on the same host (the same SSH destination, or both on
 * this computer): core's own file API, so plain commands are only the
 * fallback for a host without hc (D5). That core connection's current
 * lease answers; null when there is none.
 */
export function sameHostCoreRunner(
  core: CoreFileSource | null | undefined,
  destination: string | undefined,
  windows: boolean,
): HarnessRunner | null {
  if (!core || windows) return null;
  for (const { id } of core.manager.list()) {
    const host = core.host(id);
    if (!host || host.windows || host.destination !== destination) continue;
    const lease = core.manager.readyRuntimeLease(id);
    const files = lease?.isCurrent() ? coreFiles(lease.runtime) : null;
    if (files) return coreHarnessRunner(files, false);
  }
  return null;
}

type IntegrationRow = { target?: unknown; available?: unknown };

/**
 * A Herdr TUI host's readiness with Herdr's own answer for which harnesses
 * are installed: `integration.list` (its `available`: the harness's program
 * is on that host). Login state stays the readiness probe's. A Herdr without
 * that list keeps the probe's answer.
 */
export async function withHerdrIntegrations(
  call: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  probe: () => Promise<HarnessReadiness[]>,
): Promise<HarnessReadiness[]> {
  const [ready, listed] = await Promise.all([
    probe(),
    call("integration.list", {}).catch(() => null),
  ]);
  const rows = (listed as { integrations?: unknown } | null)?.integrations;
  if (!Array.isArray(rows)) return ready;
  const available = new Map<string, boolean>();
  for (const row of rows as IntegrationRow[])
    if (typeof row?.target === "string" && typeof row.available === "boolean")
      available.set(
        row.target === "antigravity" ? "agy" : row.target,
        row.available,
      );
  return ready.map((row) =>
    available.has(row.kind)
      ? { ...row, installed: available.get(row.kind)! }
      : row,
  );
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
