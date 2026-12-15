/**
 * What a run in a shared container starts (openspec share-world, D5, D8 and
 * D17). The run itself is the harness adapter's headless command at the
 * image's own root-owned path, with a fixed minimal environment, never
 * through an account's shell, its rc files, its PATH or `~/.local/bin`,
 * which the other person writes. The relay starts it under the starter's own
 * account (`broker/runs.ts`) with the prompt as its standard input; the
 * prompt never reaches an argument or a file. The run's terminal in
 * herdr-core runs only the image's viewer of the run's output, as `box`.
 */
import { PAIR_BOX } from "../containers/share-container";
import type { CoreLaunchProgram } from "../herdr-core/launch-file";
import type { SharedRunHarness } from "./harness/types";

/** The run the relay starts: argv, environment beside its access, prompt. */
export type SharedRunCommand = {
  argv: string[];
  env: Record<string, string>;
  stdin: string;
};

/**
 * Git commands a run makes in the shared workspace run none of its hooks
 * and no file-system monitor: the other person writes `.git` there, and a
 * run's identity is its starter's (D17). Command-line configuration wins
 * over every repository's own.
 */
const GIT_GUARD = {
  GIT_CONFIG_COUNT: "2",
  GIT_CONFIG_KEY_0: "core.hooksPath",
  GIT_CONFIG_VALUE_0: "/dev/null",
  GIT_CONFIG_KEY_1: "core.fsmonitor",
  GIT_CONFIG_VALUE_1: "false",
};

/** The headless run of one prompt, as the relay starts it. */
export function sharedRunProgram(
  adapter: SharedRunHarness,
  prompt: string,
): SharedRunCommand {
  const headless = adapter.headlessArgv(prompt);
  return {
    argv: [adapter.pairBoxExecutable, ...headless.argv.slice(1)],
    env: { PATH: PAIR_BOX.path, ...GIT_GUARD },
    stdin: headless.stdin,
  };
}

/**
 * The run's terminal: the image's viewer of the run's output, and nothing
 * else. After the view it names the run's own command (`run`, which holds
 * no prompt and no access), which the viewer ignores: World reads a
 * terminal's command line to know which agent runs there and that it runs
 * headless (`harnessInvocation`), so the run's desk shows that agent at
 * work, as when the run was the terminal's own program.
 */
export function sharedRunView(
  view: string,
  run: readonly string[],
): CoreLaunchProgram {
  if (!PAIR_BOX.runViewPath.test(view)) throw new Error("not a run's view");
  return {
    argv: [...PAIR_BOX.runView, view, ...run],
    env: { HOME: PAIR_BOX.home, PATH: PAIR_BOX.path },
  };
}
