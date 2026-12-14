import { expect, test } from "bun:test";
import { checkNewTask, EMPTY_NEW_TASK } from "./shareTaskForm";

test("a valid draft becomes the task to send, trimmed", () => {
  expect(
    checkNewTask({
      title: "  Fix the login form ",
      body: " Details ",
      repository: " app ",
    }),
  ).toEqual({
    task: { title: "Fix the login form", body: "Details", repository: "app" },
  });
  expect(
    checkNewTask({ ...EMPTY_NEW_TASK, title: "T", repository: "app" }),
  ).toEqual({
    task: { title: "T", body: "", repository: "app" },
  });
});

test("each wrong field is named, and only that field", () => {
  const blank = checkNewTask(EMPTY_NEW_TASK);
  expect("problems" in blank && Object.keys(blank.problems).sort()).toEqual([
    "repository",
    "title",
  ]);
  const odd = checkNewTask({
    title: "a\nb",
    body: "x".repeat(4001),
    repository: "tasks",
  });
  expect("problems" in odd && Object.keys(odd.problems).sort()).toEqual([
    "body",
    "repository",
    "title",
  ]);
});
