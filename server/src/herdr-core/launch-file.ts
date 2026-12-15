/**
 * A herdr-core launch's per-launch file (towns-per-host D4, agent-university
 * D7): core keeps it beside the agent's terminal with `terminal.put` and
 * removes it with the terminal, so World stores nothing else on the host.
 * Core only writes a file for a live terminal, so the launch starts first
 * and waits for one line, the file's path, which World types once core has
 * written it; the path then stands in for `CORE_LAUNCH_FILE_ARG`.
 */

import type { CoreClient } from "./client";

/** Stands for the file's path in a launch's arguments until it is known. */
export const CORE_LAUNCH_FILE_ARG = "@world-launch-file@";

/** Core's name for the file in the terminal's own folder. */
export const CORE_LAUNCH_FILE_NAME = "mcp.json";

// Reads the path without echoing it, swaps it in for the placeholder and
// runs the harness; no path, no start.
const WAIT_FOR_FILE = [
  "stty -echo 2>/dev/null",
  "IFS= read -r f",
  "stty echo 2>/dev/null",
  '[ -n "$f" ] || exit 1',
  `for a; do shift; [ "$a" = ${CORE_LAUNCH_FILE_ARG} ] && a=$f; set -- "$@" "$a"; done`,
  'exec "$@"',
].join("\n");

/**
 * A launch World built in full: its argv runs as given (an absolute
 * program, no account shell, no executable lookup), with `env` beside the
 * run's secret environment, and `file` as its per-launch file. A shared
 * container's headless run is one (`share/shared-run-program.ts`).
 */
export type CoreLaunchProgram = {
  argv: string[];
  env: Record<string, string>;
  file?: { name: string; content: string };
};

/**
 * The argv that waits for the file's path, then runs `argv` with it: the
 * program and its arguments stay positional, never shell code.
 */
export const coreLaunchFileArgv = (argv: readonly string[]): string[] => [
  "/bin/sh",
  "-c",
  WAIT_FOR_FILE,
  "world-launch",
  ...argv,
];

/**
 * A launch file was not handed over and core did not confirm the terminal
 * ended: it may still run, so its start is uncertain, never failed.
 */
export class CoreLaunchFileUncertain extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoreLaunchFileUncertain";
  }
}

/**
 * Hands a terminal World just started its per-launch file: core keeps it
 * beside the terminal (`terminal.put`) and removes it with the terminal,
 * and its path is typed as the line the launch waits for. When either
 * fails the terminal is ended, so nothing runs without its file; the
 * error says which step failed, never what the file holds. When core does
 * not confirm that end either, `CoreLaunchFileUncertain` says so.
 */
export async function keepCoreLaunchFile(
  client: Pick<CoreClient, "put" | "sendText" | "kill">,
  address: string,
  file: { name: string; content: string },
): Promise<void> {
  const what = file.name === CORE_LAUNCH_FILE_NAME ? "MCP file" : "launch file";
  const end = (step: string) => async (error: unknown) => {
    const ended = await client.kill(address).then(
      () => true,
      () => false,
    );
    const why = (error as Error).message;
    throw ended
      ? new Error(
          `herdr-core could not ${step}, so the agent was ended: ${why}`,
        )
      : new CoreLaunchFileUncertain(
          `herdr-core could not ${step}, and did not confirm the agent ended: ${why}`,
        );
  };
  const put = await client
    .put(address, file.name, new TextEncoder().encode(file.content))
    .catch(end(`keep its ${what}`));
  const path = put.path;
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    /[\x00-\x1f\x7f]/.test(path)
  )
    await end(`keep its ${what}`)(new Error("no file path came back"));
  await client
    .sendText(address, path as string, { force: true, timeoutMs: 15_000 })
    .catch(end(`hand it its ${what}`));
}
