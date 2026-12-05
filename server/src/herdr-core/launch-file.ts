/**
 * A herdr-core launch's per-launch file (towns-per-host D4, agent-university
 * D7): core keeps it beside the agent's terminal with `terminal.put` and
 * removes it with the terminal, so World stores nothing else on the host.
 * Core only writes a file for a live terminal, so the launch starts first
 * and waits for one line, the file's path, which World types once core has
 * written it; the path then stands in for `CORE_LAUNCH_FILE_ARG`.
 */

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
