import { expect, test } from "bun:test";
import { PAIR_BOX } from "../containers/share-container";
import { harnessInvocation } from "../herdr-core/harness";
import type { CoreMirrorTerminal } from "../herdr-core/mirror";
import { coreDeskProcess, coreDeskStatus } from "../herdr-core/topology";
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
  const run = sharedRunProgram(claudeSharedRun, "Fix the failing test").argv;
  expect(sharedRunView(view, run)).toEqual({
    argv: [...PAIR_BOX.runView, view, ...run],
    env: { HOME: PAIR_BOX.home, PATH: PAIR_BOX.path },
  });
  for (const other of [
    "/tmp/pair-box-view-AbC123/../x.sock",
    "/workspace/view.sock",
    "/tmp/pair-box-view-AbC123/view.sock; id",
  ])
    expect(() => sharedRunView(other, run)).toThrow();
});

test("World sees the run's terminal as its agent at work, as when the run was the terminal's own program", () => {
  const run = sharedRunProgram(claudeSharedRun, "Fix the failing test").argv;
  const { argv } = sharedRunView("/tmp/pair-box-view-AbC123/view.sock", run);
  // As core reports the terminal while the viewer is in front.
  const record = {
    address: "t1",
    argv,
    pid: 40,
    foreground: { pid: 41, name: "node", argv },
  } as unknown as CoreMirrorTerminal;
  const desk = coreDeskProcess(record);
  expect(desk.running).toEqual({ harness: "claude", headless: true });
  expect(desk.running).toEqual(harnessInvocation(run));
  expect(coreDeskStatus(record, desk)).toBe("working");
  // The prompt is the run's standard input, never in a command line.
  expect(argv.join(" ")).not.toContain("Fix the failing test");
});

test("every shared-run adapter names an absolute program outside the account's home", () => {
  for (const { adapter } of listSharedRunHarnesses())
    if (adapter) {
      expect(adapter.pairBoxExecutable.startsWith("/")).toBe(true);
      expect(adapter.pairBoxExecutable.startsWith(PAIR_BOX.home)).toBe(false);
      expect(adapter.pairBoxExecutable.startsWith("/workspace")).toBe(false);
    }
});
