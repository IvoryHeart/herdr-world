import { expect, test } from "bun:test";
import {
  coreTaskRunTokens,
  taskCommandId,
  taskRunEndedAt,
  taskRunOf,
  taskRunText,
} from "./worldTaskRuns";

const id = taskCommandId("bun run test");

test("a run's state comes from its exit code alone", () => {
  const running = taskRunOf({
    world_task: "test",
    world_task_from: "package.json",
    world_task_id: id,
    world_task_at: "1000",
  });
  expect(running).toEqual({
    name: "test",
    from: "package.json",
    id,
    state: "running",
    started_at: 1_000_000,
  });
  expect(taskRunText(running!)).toBe("test: running");
  const passed = taskRunOf({
    world_task: "test",
    world_task_from: "package.json",
    world_task_at: "1000",
    world_task_exit: "0",
    world_task_secs: "3",
  })!;
  expect(passed.state).toBe("passed");
  expect(taskRunText(passed)).toBe("test: passed in 3 s");
  expect(taskRunEndedAt(passed)).toBe(1_003_000);
  const failed = taskRunOf({
    world_task: "test",
    world_task_from: "package.json",
    world_task_exit: "1",
    world_task_secs: "125",
  })!;
  expect(failed).toMatchObject({ state: "failed", exit_code: 1 });
  expect(taskRunText(failed)).toBe("test: failed (exit 1) after 2 min 5 s");
  expect(taskRunEndedAt(failed)).toBeNull();
});

test("lost contact shows unknown, and junk tokens report no run", () => {
  const run = taskRunOf({
    world_task: "build",
    world_task_from: "package.json",
  })!;
  expect(taskRunText(run, "lost")).toBe("build: unknown, World lost contact");
  expect(taskRunOf({ world_task: "x" })).toBeUndefined();
  expect(taskRunOf(null)).toBeUndefined();
  expect(
    taskRunOf({
      world_task: "x",
      world_task_from: "package.json",
      world_task_exit: "failed",
      world_task_id: "not-hex",
    }),
  ).toEqual({ name: "x", from: "package.json", state: "running" });
});

test("herdr-core labels read as the same tokens", () => {
  expect(
    coreTaskRunTokens({
      "herdr-world.task-name": "test",
      "herdr-world.task-from": "package.json",
      "herdr-world.task-exit": "2",
      "herdr-world.task-secs": "",
      other: "kept out",
    }),
  ).toEqual({
    world_task: "test",
    world_task_from: "package.json",
    world_task_exit: "2",
  });
});
