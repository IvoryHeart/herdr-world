import { expect, test } from "bun:test";
import { me, other, task } from "./shareTask.fixture";
import { promptOf, runLabel, taskRunOf } from "./shareRunModel";

test("the owner starts a run, a helper helps, and anyone else may not", () => {
  expect(taskRunOf(task("t-aaaa1111"), me, true).way).toBe("start");
  expect(
    taskRunOf(task("t-aaaa1111", { owner: other, helpers: [me] }), me, true)
      .way,
  ).toBe("help");
  expect(
    taskRunOf(task("t-aaaa1111", { owner: other }), me, true).way,
  ).toBeNull();
});

test("no run starts while another goes, or while the list is not ready", () => {
  const running = task("t-aaaa1111", {
    run: { by: other, help: true, startedAt: 1, terminal: "term-7" },
  });
  expect(taskRunOf(running, me, true)).toMatchObject({
    way: null,
    terminal: "term-7",
  });
  expect(taskRunOf(task("t-aaaa1111"), me, false).way).toBeNull();
});

test("a run is first told the title and the description, bounded", () => {
  expect(promptOf({ title: "Fix it", body: "" })).toBe("Fix it");
  expect(promptOf({ title: "Fix it", body: "Line one\nLine two" })).toBe(
    "Fix it\n\nLine one\nLine two",
  );
  expect(promptOf({ title: "T", body: "x".repeat(20_000) })).toHaveLength(
    16_000,
  );
  expect(runLabel("y".repeat(100))).toHaveLength(64);
});
