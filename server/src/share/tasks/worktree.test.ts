import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ShareHost } from "../state-file";
import { fakeContainer } from "../testing/container";
import {
  addShareWorktree,
  checkShareWorktree,
  removeShareWorktree,
  SHARE_WORKTREE_ADD_SCRIPT,
} from "./worktree";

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

/** The scripts run by real git, with `/workspace` in a temporary folder. */
async function realGit() {
  const root = await mkdtemp(join(tmpdir(), "share-worktree-"));
  const workspace = join(root, "workspace");
  const repo = join(workspace, "checkout-api");
  await Bun.$`mkdir -p ${repo} && git -C ${repo} init -q -b main && git -C ${repo} -c user.name=Example -c user.email=dev@example.test commit -q --allow-empty -m first`.quiet();
  const host: ShareHost = {
    run: async () => ({ code: 1, stdout: "" }),
    async runInput(script, input) {
      const child = Bun.spawn(
        ["sh", "-c", script.replaceAll("/workspace", workspace)],
        { stdin: new Blob([input]), stdout: "pipe", stderr: "ignore" },
      );
      const stdout = await new Response(child.stdout).text();
      return { code: await child.exited, stdout };
    },
  };
  return { root, repo, workspace, host };
}

test("with real git, an attempt is complete, partial or absent, and only its own is taken back", async () => {
  const { root, repo, workspace, host } = await realGit();
  try {
    await addShareWorktree(host, "checkout-api", "t-keep0001");
    await addShareWorktree(host, "checkout-api", "t-gone0002");
    expect(await checkShareWorktree(host, "checkout-api", "t-gone0002")).toBe(
      "complete",
    );
    // git made the branch, but its worktree went missing.
    await rm(join(workspace, "tasks", "t-gone0002"), {
      recursive: true,
      force: true,
    });
    expect(await checkShareWorktree(host, "checkout-api", "t-gone0002")).toBe(
      "partial",
    );
    await removeShareWorktree(host, "checkout-api", "t-gone0002");
    expect(await checkShareWorktree(host, "checkout-api", "t-gone0002")).toBe(
      "absent",
    );
    expect(await checkShareWorktree(host, "checkout-api", "t-keep0001")).toBe(
      "complete",
    );
    const branches =
      await Bun.$`git -C ${repo} branch --list ${"share/*"} --format=${"%(refname:short)"}`.text();
    expect(branches.trim().split("\n")).toEqual(["share/t-keep0001"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a take-back that leaves the branch says so, to be tried again", async () => {
  const box = fakeContainer({ repositories: ["checkout-api"] });
  await addShareWorktree(box, "checkout-api", "t-abcd1234");
  box.failRemove = true;
  await expect(
    removeShareWorktree(box, "checkout-api", "t-abcd1234"),
  ).rejects.toThrow("World tries again");
  expect(box.worktrees.has("t-abcd1234")).toBe(true);
});
