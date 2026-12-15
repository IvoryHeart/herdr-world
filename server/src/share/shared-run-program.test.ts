import { expect, test } from "bun:test";
import { PAIR_BOX } from "../containers/share-container";
import { claudeSharedRun } from "./harness/claude";
import { listSharedRunHarnesses } from "./harness/registry";
import { sharedRunProgram, sharedRunView } from "./shared-run-program";

test("a shared run starts the image's own program directly, its prompt only on standard input", () => {
  const prompt = "fix it; rm -rf / && echo '--dangerously-skip-permissions'";
  const program = sharedRunProgram(claudeSharedRun, prompt);
  // Golden: the adapter's headless argv at the fixed path. No shell, no
  // account shell (`-ic`, `$SHELL`), no bare program name, no PATH lookup.
  expect(program.argv).toEqual([
    "/usr/local/bin/claude",
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
  ]);
  expect(program.argv.join("\n")).not.toContain("rm -rf");
  expect(program.stdin).toBe(prompt);
  // A fixed, minimal environment; git runs no hook or monitor the other
  // person may have written into the shared workspace.
  expect(program.env).toEqual({
    PATH: "/usr/local/bin:/usr/bin:/bin",
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "core.hooksPath",
    GIT_CONFIG_VALUE_0: "/dev/null",
    GIT_CONFIG_KEY_1: "core.fsmonitor",
    GIT_CONFIG_VALUE_1: "false",
  });
});

test("the run's terminal runs only the image's viewer of the relay's own view", () => {
  const view = "/tmp/pair-box-view-AbC123/view.sock";
  expect(sharedRunView(view)).toEqual({
    argv: [...PAIR_BOX.runView, view],
    env: { HOME: PAIR_BOX.home, PATH: PAIR_BOX.path },
  });
  for (const other of [
    "/tmp/pair-box-view-AbC123/../x.sock",
    "/workspace/view.sock",
    "/tmp/pair-box-view-AbC123/view.sock; id",
  ])
    expect(() => sharedRunView(other)).toThrow();
});

test("every shared-run adapter names an absolute program outside the account's home", () => {
  for (const { adapter } of listSharedRunHarnesses())
    if (adapter) {
      expect(adapter.pairBoxExecutable.startsWith("/")).toBe(true);
      expect(adapter.pairBoxExecutable.startsWith(PAIR_BOX.home)).toBe(false);
      expect(adapter.pairBoxExecutable.startsWith("/workspace")).toBe(false);
    }
});
