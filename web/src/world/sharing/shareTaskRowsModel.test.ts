import { expect, test } from "bun:test";
import { shareTaskListOf } from "./shareTaskRowsModel";
import { me, other, published, task } from "./shareTask.fixture";

test("a host with no published list is not shared", () => {
  expect(shareTaskListOf(undefined, "box")).toBeNull();
  expect(shareTaskListOf(published([]), "elsewhere")).toBeNull();
});

test("what a person may do comes from the published owner, offer, helpers and run", () => {
  const list = shareTaskListOf(
    published([
      task("t-aaaa1111"),
      task("t-bbbb2222", { owner: other, offer: { to: me, at: 1 } }),
      task("t-cccc3333", { owner: other }),
      task("t-dddd4444", { run: { by: me, help: false, startedAt: 1 } }),
    ]),
    "box",
  );
  expect(list?.actions.get("t-aaaa1111")).toEqual(["offer", "remove"]);
  expect(list?.actions.get("t-bbbb2222")).toEqual([
    "accept",
    "decline",
    "help",
  ]);
  expect(list?.actions.get("t-cccc3333")).toEqual(["help"]);
  // A going run refuses a removal, so it is not offered.
  expect(list?.actions.get("t-dddd4444")).toEqual(["offer"]);
  expect(list?.target).toEqual({ connection_id: "box", generation: 4 });
  expect(list?.people).toEqual([other]);
});

test("a list being read or unavailable offers no change and says why", () => {
  for (const state of ["reading", "unavailable"] as const) {
    const list = shareTaskListOf(published([task("t-aaaa1111")], state), "box");
    expect(list?.ready).toBe(false);
    expect(list?.notice).not.toBeNull();
    expect(list?.actions.get("t-aaaa1111")).toEqual([]);
  }
});
