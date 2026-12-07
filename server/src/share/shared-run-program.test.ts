import { expect, test } from "bun:test";
import { PAIR_BOX } from "../containers/share-container";
import {
  CORE_LAUNCH_FILE_ARG,
  coreLaunchFileArgv,
} from "../herdr-core/launch-file";
import { claudeSharedRun } from "./harness/claude";
import { listSharedRunHarnesses } from "./harness/registry";
import { SHARED_RUN_PROMPT_FILE, sharedRunProgram } from "./shared-run-program";

test("a shared run starts the image's own program directly, reading its prompt from core's file", () => {
  const prompt = "fix it; rm -rf / && echo '--dangerously-skip-permissions'";
  const program = sharedRunProgram(claudeSharedRun, prompt);
  // Golden: the launch-file wait, a plain sh that redirects stdin, then the
  // adapter's headless argv at the fixed path. No account shell (`-ic`,
  // `$SHELL`), no bare program name, no PATH lookup.
  expect(program.argv).toEqual([
    ...coreLaunchFileArgv([]),
    "/bin/sh",
    "-c",
    'f=$1; shift; exec "$@" <"$f"',
    "world-run",
    CORE_LAUNCH_FILE_ARG,
    "/usr/local/bin/claude",
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
  ]);
  expect(program.argv.join(" ")).not.toContain("SHELL");
  expect(program.argv).not.toContain("-ic");
  // The prompt is the file only, never an argument.
  expect(program.argv.join("\n")).not.toContain("rm -rf");
  expect(program.file).toEqual({
    name: SHARED_RUN_PROMPT_FILE,
    content: prompt,
  });
  // A fixed, minimal environment of the image's own folders.
  expect(program.env).toEqual({
    HOME: PAIR_BOX.home,
    PATH: "/usr/local/bin:/usr/bin:/bin",
  });
});

test("every shared-run adapter names an absolute program outside the account's home", () => {
  for (const { adapter } of listSharedRunHarnesses())
    if (adapter) {
      expect(adapter.pairBoxExecutable.startsWith("/")).toBe(true);
      expect(adapter.pairBoxExecutable.startsWith(PAIR_BOX.home)).toBe(false);
      expect(adapter.pairBoxExecutable.startsWith("/workspace")).toBe(false);
    }
});
