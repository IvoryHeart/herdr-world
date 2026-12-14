import { expect, test } from "bun:test";
import { parseShareReply } from "./shareReply";

test("a stored, refused or failed reply keeps the service's sentence and the task it made", () => {
  expect(
    parseShareReply({ id: "x", state: "stored", task_id: "t-abcd1234" }),
  ).toEqual({
    state: "stored",
    taskId: "t-abcd1234",
  });
  expect(
    parseShareReply({
      id: "x",
      state: "refused",
      detail: "This task changed since you looked; look again.",
    }),
  ).toEqual({
    state: "refused",
    detail: "This task changed since you looked; look again.",
  });
  expect(parseShareReply({ state: "failed", detail: "No route." }).state).toBe(
    "failed",
  );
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
    expect(() => parseShareReply(reply)).toThrow(/not understood/);
});

test("a driver reply carries no task and keeps the service's sentence", () => {
  expect(
    parseShareReply({
      id: "x",
      state: "refused",
      detail: "Dev B is driving this terminal; one driver at a time.",
    }),
  ).toEqual({
    state: "refused",
    detail: "Dev B is driving this terminal; one driver at a time.",
  });
});
