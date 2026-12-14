import { expect, test } from "bun:test";
import { parseShareTaskReply } from "./shareTaskReply";

test("a stored, refused or failed reply keeps the service's sentence and the task it made", () => {
  expect(
    parseShareTaskReply({ id: "x", state: "stored", task_id: "t-abcd1234" }),
  ).toEqual({
    state: "stored",
    taskId: "t-abcd1234",
  });
  expect(
    parseShareTaskReply({
      id: "x",
      state: "refused",
      detail: "This task changed since you looked; look again.",
    }),
  ).toEqual({
    state: "refused",
    detail: "This task changed since you looked; look again.",
  });
  expect(
    parseShareTaskReply({ state: "failed", detail: "No route." }).state,
  ).toBe("failed");
});

test("a reply of another shape is refused", () => {
  for (const reply of [
    null,
    [],
    "stored",
    {},
    { state: "observed" },
    { state: "refused", detail: 5 },
  ])
    expect(() => parseShareTaskReply(reply)).toThrow(/not understood/);
});
