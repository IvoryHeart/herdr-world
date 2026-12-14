import { expect, test } from "bun:test";
import { fakeContainer } from "../testing/container";
import {
  addShareWorktree,
  SHARE_WORKTREE_ADD_SCRIPT,
  shareRepositoryName,
} from "./worktree";

test("only a plain folder name under /workspace is a repository", () => {
  expect(shareRepositoryName("checkout-api")).toBe("checkout-api");
  expect(shareRepositoryName("web.v2_x")).toBe("web.v2_x");
  for (const bad of [
    "",
    "..",
    ".git",
    "a/b",
    "a b",
    "home",
    "state",
    "tasks",
    "ssh",
    7,
  ])
    expect(shareRepositoryName(bad)).toBeNull();
});

test("the script reads its values from standard input, never from its text", async () => {
  const box = fakeContainer({ repositories: ["checkout-api"] });
  const inputs: string[] = [];
  const realInput = box.runInput;
  box.runInput = async (script, input, timeout) => {
    inputs.push(input);
    expect(script).toBe(SHARE_WORKTREE_ADD_SCRIPT);
    return realInput(script, input, timeout);
  };
  await addShareWorktree(box, "checkout-api", "t-abcd1234");
  expect(inputs).toEqual(["checkout-api\nt-abcd1234\n"]);
  expect(SHARE_WORKTREE_ADD_SCRIPT).toContain('worktree add -b "share/$id"');
  expect(SHARE_WORKTREE_ADD_SCRIPT).not.toContain("checkout-api");
});

test("a missing repository, a git failure and a bad name are refused plainly", async () => {
  const box = fakeContainer({ repositories: ["checkout-api"] });
  await expect(addShareWorktree(box, "other", "t-abcd1234")).rejects.toThrow(
    "There is no repository other in the shared container; copy it in first.",
  );
  await addShareWorktree(box, "checkout-api", "t-abcd1234");
  await expect(
    addShareWorktree(box, "checkout-api", "t-abcd1234"),
  ).rejects.toThrow(
    "git did not make the task's worktree: fatal: already exists",
  );
  await expect(
    addShareWorktree(box, "checkout-api", "x; rm -rf /"),
  ).rejects.toThrow("not valid");
});
