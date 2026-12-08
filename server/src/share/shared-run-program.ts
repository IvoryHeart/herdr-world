/**
 * The program a run in a shared container starts (openspec share-world, D5
 * and D8): the harness adapter's headless command at the image's own
 * root-owned path, with a fixed minimal environment, never through the
 * account's shell, its rc files, its PATH or its `~/.local/bin`, which the
 * other person writes. The prompt is the run's standard input: core keeps
 * it as the run's per-launch file beside the terminal (`launch-file.ts`),
 * and a plain `/bin/sh` (no rc file is read by a non-interactive `sh`) waits
 * for its path, then starts the harness reading it. The prompt never
 * reaches an argument.
 */
import { PAIR_BOX } from "../containers/share-container";
import {
  CORE_LAUNCH_FILE_ARG,
  type CoreLaunchProgram,
  coreLaunchFileArgv,
} from "../herdr-core/launch-file";
import type { SharedRunHarness } from "./harness/types";

/** @internal Core's name for the prompt file beside the run's terminal. */
export const SHARED_RUN_PROMPT_FILE = "prompt.txt";

/** `$1` is the prompt file; the rest is the program, run reading it. */
const STDIN_FROM_FILE = 'f=$1; shift; exec "$@" <"$f"';

/** The full launch of one headless shared run for `prompt`. */
export function sharedRunProgram(
  adapter: SharedRunHarness,
  prompt: string,
): CoreLaunchProgram {
  const headless = adapter.headlessArgv(prompt);
  return {
    argv: coreLaunchFileArgv([
      "/bin/sh",
      "-c",
      STDIN_FROM_FILE,
      "world-run",
      CORE_LAUNCH_FILE_ARG,
      adapter.pairBoxExecutable,
      ...headless.argv.slice(1),
    ]),
    env: { HOME: PAIR_BOX.home, PATH: PAIR_BOX.path },
    file: { name: SHARED_RUN_PROMPT_FILE, content: headless.stdin },
  };
}
