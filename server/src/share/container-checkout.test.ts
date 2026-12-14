import { expect, test } from "bun:test";
import { checkoutFolder, foldersOf } from "./container-checkout";
import type { GitRunner } from "./git-history";

const MAIN = "refs/heads/main";
const entry = (folder: string, ...lines: string[]) =>
  [`worktree ${folder}`, "HEAD 1", ...lines].join("\0");
const listing = (...entries: string[]) => `${entries.join("\0\0")}\0\0`;

const printing =
  (text: string): GitRunner =>
  async () => ({ code: 0, stdout: new TextEncoder().encode(text), stderr: "" });

test("only worktrees that have the branch and still have their folder count", () => {
  expect(
    foldersOf(
      listing(
        entry("/workspace/shop", "branch refs/heads/other"),
        entry("/workspace/tasks/a", `branch ${MAIN}`),
        entry("/workspace/tasks/b", `branch ${MAIN}`, "prunable gone"),
        entry("/workspace/tasks/c", "detached"),
        entry("/workspace/tasks/d", `branch ${MAIN}-2`),
      ),
      MAIN,
    ),
  ).toEqual(["/workspace/tasks/a"]);
  expect(foldersOf("", MAIN)).toEqual([]);
});

test.each([
  ["outside the workspace", "/etc"],
  ["climbing out of it", "/workspace/../etc"],
  ["with a control character", "/workspace/a\nb"],
  ["that turns text around", "/workspace/a‮b"],
  ["without end", `/workspace/${"a".repeat(600)}`],
])("a folder %s is never used or shown", async (_what, folder) => {
  const refused = await checkoutFolder(
    printing(listing(entry(folder, `branch ${MAIN}`))),
    "main",
  ).catch((error: Error) => error.message);
  expect(refused).toBe(
    '"main" is checked out in a folder of the container that World doesn\'t use.',
  );
});
