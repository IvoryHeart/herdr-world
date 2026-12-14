/**
 * Real git on both sides (openspec share-world, D3 and decision 5): a
 * copy-in sends only the branch's current commit, never older history, and
 * push and pull keep working from there. The container is a local folder
 * (`testing/directory-container.ts`); every git call the share code makes
 * runs for real in temporary folders.
 */
import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CopyInPorts, copyIn } from "./copy-in";
import { spawnCopyProcess } from "./copy-process";
import { applyPull, applyPush, previewPull, previewPush } from "./share-update";
import { directoryContainer, workspaceIn } from "./testing/directory-container";

const target = { engine: "podman", shareId: "demo" } as const;
/** A synthetic secret, built at run time so no token-looking text is committed. */
const secret = ["xo", "xb-", "1234567890-abcdefghij"].join("");

let root = "";
let top = "";
let temp = "";
let box = "";
let counter = 0;
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "share-tip-test-")));
  top = join(root, "home", "src", "checkout-api");
  temp = join(root, "temp");
  box = join(workspaceIn(join(root, "container")), "checkout-api");
  await mkdir(top, { recursive: true });
  await mkdir(temp);
  await mkdir(workspaceIn(join(root, "container")), { recursive: true });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const ports = (): CopyInPorts => ({
  process: directoryContainer(join(root, "container"), "podman"),
  homeDir: join(root, "home"),
  tempRoot: temp,
  newId: () => `n${++counter}`,
});

/** Run real git in `cwd`; returns trimmed output and the exit code. */
async function git(cwd: string, ...args: string[]) {
  const result = await spawnCopyProcess(
    [
      "git",
      "-C",
      cwd,
      "-c",
      "user.name=Dev",
      "-c",
      "user.email=dev@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { timeoutMs: 30_000 },
  );
  return {
    code: result.code,
    text: new TextDecoder().decode(result.stdout).trim(),
    stderr: result.stderr,
  };
}
const ok = async (cwd: string, ...args: string[]) => {
  const result = await git(cwd, ...args);
  if (result.code !== 0)
    throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.text;
};
async function commit(
  cwd: string,
  file: string,
  text: string,
  message: string,
) {
  await writeFile(join(cwd, file), text);
  await ok(cwd, "add", "-A");
  await ok(cwd, "commit", "--quiet", "-m", message);
  return ok(cwd, "rev-parse", "HEAD");
}

/** A repository whose first commit holds a key that a later commit deletes. */
async function repositoryWithDeletedKey() {
  await ok(top, "init", "--quiet", "--initial-branch=main");
  await commit(top, "deploy.key", `${secret}\n`, "add key");
  const keyBlob = await ok(top, "rev-parse", "HEAD:deploy.key");
  await ok(top, "rm", "--quiet", "deploy.key");
  await commit(top, "app.txt", "one\n", "drop the key");
  const tip = await commit(top, "app.txt", "two\n", "second");
  return { keyBlob, tip };
}

const item = () => ({ kind: "repository", path: top, branch: "main" }) as const;
const pulling = () =>
  ({
    kind: "repository",
    folder: "checkout-api",
    branch: "main",
    path: top,
  }) as const;

test("a copy-in sends the branch's current commit with its id and none of its older history", async () => {
  const { keyBlob, tip } = await repositoryWithDeletedKey();
  const before = await ok(top, "for-each-ref");
  const status = await ok(top, "status", "--porcelain");
  const [result] = await copyIn([item()], target, ports());
  expect(result).toMatchObject({
    status: "copied",
    destination: "/workspace/checkout-api",
  });
  // Same commit id on both sides, and that is the only commit there.
  expect(await ok(box, "rev-parse", "HEAD")).toBe(tip);
  expect(await ok(box, "rev-list", "--all")).toBe(tip);
  // The deleted key's blob, and every older commit, are absent from the container.
  expect((await git(box, "cat-file", "-e", keyBlob)).code).not.toBe(0);
  expect((await git(box, "cat-file", "-e", `${tip}~1`)).code).not.toBe(0);
  const objects = (await ok(box, "rev-list", "--objects", "--all")).split("\n");
  expect(objects).toHaveLength(3); // the commit, its tree and the one file
  expect(objects.join("\n")).not.toContain("deploy.key");
  expect(await ok(box, "show", "HEAD:app.txt")).toBe("two");
  expect((await git(box, "fsck", "--strict")).code).toBe(0);
  expect(await ok(box, "remote")).toBe("");
  // The source repository and its checkout are exactly as they were.
  expect(await ok(top, "for-each-ref")).toBe(before);
  expect(await ok(top, "status", "--porcelain")).toBe(status);
  expect(await readdir(temp)).toEqual([]);
});

test("a copied repository takes a task worktree, and its commit is pulled onto the person's own history", async () => {
  const { tip } = await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  const worktree = join(root, "container", "workspace", "task-1");
  await ok(box, "worktree", "add", "--quiet", "-b", "task-1", worktree);
  const work = await commit(worktree, "task.txt", "done\n", "task work");
  expect(
    await ok(box, "merge-base", "--is-ancestor", tip, "task-1").catch(
      () => "no",
    ),
  ).toBe("");
  const preview = await previewPull(
    { ...pulling(), branch: "task-1" },
    target,
    ports(),
  );
  expect(preview).toMatchObject({
    status: "ready",
    change: { commits: 1, to: work },
  });
  const applied = await applyPull(
    {
      kind: "repository",
      item: { ...pulling(), branch: "task-1" },
      expected: { old_commit: null, new_commit: work },
    },
    target,
    ports(),
  );
  expect(applied).toMatchObject({
    status: "done",
    destination: "share/demo/task-1",
  });
  const ref = "refs/heads/share/demo/task-1";
  expect(await ok(top, "rev-parse", ref)).toBe(work);
  // The pulled commit sits on the person's real history, so it merges and pushes normally.
  expect(await ok(top, "rev-parse", `${ref}~1`)).toBe(tip);
  expect(await ok(top, "rev-list", "--count", `main..${ref}`)).toBe("1");
  expect(await ok(top, "rev-parse", "main")).toBe(tip);
  expect(
    (await git(top, "merge-base", "--is-ancestor", "main", ref)).code,
  ).toBe(0);
});

test("a push sends only the commits after the container's and the container fast-forwards, never gaining older history", async () => {
  const { keyBlob, tip } = await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  const next = await commit(top, "app.txt", "three\n", "third");
  const preview = await previewPush(item(), target, ports());
  expect(preview).toMatchObject({
    status: "ready",
    change: { from: tip, to: next, commits: 1 },
  });
  const applied = await applyPush(
    {
      kind: "repository",
      item: item(),
      expected: { old_commit: tip, new_commit: next },
    },
    target,
    ports(),
  );
  expect(applied).toMatchObject({ status: "done" });
  expect(await ok(box, "rev-parse", "HEAD")).toBe(next);
  expect(await ok(box, "rev-list", "--count", "--all")).toBe("2");
  expect((await git(box, "cat-file", "-e", keyBlob)).code).not.toBe(0);
  expect(await ok(box, "show", "HEAD:app.txt")).toBe("three");
  expect((await git(box, "fsck", "--strict")).code).toBe(0);
  // Push again after more work, then pull the container's own commit back.
  const more = await commit(box, "box.txt", "from the box\n", "box work");
  const pulled = await previewPull(pulling(), target, ports());
  expect(pulled).toMatchObject({ status: "ready", change: { to: more } });
});

test("a push whose new commits merge in history the container lacks is refused and sends nothing", async () => {
  const { tip } = await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  // A branch that forked before the commit the container holds, merged into main.
  await ok(top, "checkout", "--quiet", "-b", "side", `${tip}~2`);
  const side = await commit(top, "side.txt", "side\n", "side work");
  await ok(top, "checkout", "--quiet", "main");
  await ok(top, "merge", "--quiet", "--no-ff", "-m", "merge side", side);
  const merged = await ok(top, "rev-parse", "main");
  const preview = await previewPush(item(), target, ports());
  expect(preview.status).toBe("refused");
  expect(preview).toMatchObject({
    reason: expect.stringContaining("bring in history"),
  });
  const applied = await applyPush(
    {
      kind: "repository",
      item: item(),
      expected: { old_commit: tip, new_commit: merged },
    },
    target,
    ports(),
  );
  expect(applied).toMatchObject({ status: "refused" });
  expect(await ok(box, "rev-parse", "HEAD")).toBe(tip);
  expect((await git(box, "cat-file", "-e", side)).code).not.toBe(0);
  expect(await readdir(temp)).toEqual([]);
});

test("a push of a commit that descends from the container's, with a merge of work made after it, goes through", async () => {
  const { tip } = await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  await ok(top, "checkout", "--quiet", "-b", "side");
  const side = await commit(top, "side.txt", "side\n", "side work");
  await ok(top, "checkout", "--quiet", "main");
  await commit(top, "main.txt", "main\n", "main work");
  await ok(top, "merge", "--quiet", "--no-ff", "-m", "merge side", side);
  const merged = await ok(top, "rev-parse", "main");
  const applied = await applyPush(
    {
      kind: "repository",
      item: item(),
      expected: { old_commit: tip, new_commit: merged },
    },
    target,
    ports(),
  );
  expect(applied).toMatchObject({ status: "done" });
  expect(await ok(box, "rev-parse", "HEAD")).toBe(merged);
  expect((await git(box, "fsck", "--strict")).code).toBe(0);
});

test("a pull with nothing new is unchanged, and later pulls move the share ref forward only", async () => {
  const { tip } = await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  expect(await previewPull(pulling(), target, ports())).toMatchObject({
    status: "unchanged",
  });
  const first = await commit(box, "one.txt", "1\n", "box one");
  const pull = async (from: string | null, to: string) =>
    applyPull(
      {
        kind: "repository",
        item: pulling(),
        expected: { old_commit: from, new_commit: to },
      },
      target,
      ports(),
    );
  expect(await pull(null, first)).toMatchObject({ status: "done" });
  const second = await commit(box, "two.txt", "2\n", "box two");
  expect(await pull(first, second)).toMatchObject({
    status: "done",
    change: { commits: 1, from: first, to: second },
  });
  const ref = "refs/heads/share/demo/main";
  expect(await ok(top, "rev-list", "--count", `${tip}..${ref}`)).toBe("2");
  expect(await ok(top, "rev-parse", "main")).toBe(tip);
});

test("a pull into a repository that never held the copied commit is refused and changes nothing", async () => {
  await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  await commit(box, "one.txt", "1\n", "box one");
  const other = join(root, "home", "src", "other-api");
  await mkdir(other, { recursive: true });
  await ok(other, "init", "--quiet", "--initial-branch=main");
  await commit(other, "x.txt", "x\n", "unrelated");
  const before = await ok(other, "for-each-ref");
  const preview = await previewPull(
    { ...pulling(), path: other },
    target,
    ports(),
  );
  expect(preview).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("started from"),
  });
  expect(await ok(other, "for-each-ref")).toBe(before);
});

/** Stand-ins (`refs/replace`) that make the branch's secret look clean to git. */
const standIns = {
  async commit(tip: string) {
    const tree = await ok(top, "rev-parse", `${tip}~1^{tree}`);
    const clean = await ok(top, "commit-tree", "-m", "clean", tree);
    await ok(top, "replace", tip, clean);
  },
  async blob(tip: string) {
    const leaked = await ok(top, "rev-parse", `${tip}:settings.txt`);
    const clean = await ok(top, "rev-parse", `${tip}:app.txt`);
    await ok(top, "replace", leaked, clean);
  },
};

test.each(["commit", "blob"] as const)(
  "a secret hidden behind a replaced %s is found, and neither a copy-in nor a push sends it",
  async (kind) => {
    const { tip: shared } = await repositoryWithDeletedKey();
    await copyIn([item()], target, ports());
    const tip = await commit(top, "settings.txt", `${secret}\n`, "leak");
    await standIns[kind](tip);
    expect(await previewPush(item(), target, ports())).toMatchObject({
      status: "refused",
      reason: expect.stringContaining("settings.txt"),
    });
    expect(await ok(box, "rev-parse", "HEAD")).toBe(shared);
    await rm(box, { recursive: true });
    const [copied] = await copyIn([item()], target, ports());
    expect(copied).toMatchObject({
      status: "refused",
      reason: expect.stringContaining("settings.txt"),
    });
    expect(await readdir(workspaceIn(join(root, "container")))).not.toContain(
      "checkout-api",
    );
  },
);

/** Where a copy-in keeps what is on its way into the container. */
const staging = () =>
  join(workspaceIn(join(root, "container")), ".herdr-copy-in");

test("a copy-in cut off half way leaves nothing in the repository's place, and the next one works", async () => {
  const { tip } = await repositoryWithDeletedKey();
  const working = ports();
  // World is killed during the checkout: no later command runs, tidying included.
  let dead = false;
  const dying: CopyInPorts = {
    ...working,
    process: async (argv, options) => {
      dead ||= argv[0] === "podman" && argv.includes("reset");
      if (dead) throw new Error("killed");
      return working.process(argv, options);
    },
  };
  expect(await copyIn([item()], target, dying)).toMatchObject([
    { status: "failed" },
  ]);
  expect(await readdir(workspaceIn(join(root, "container")))).toEqual([
    ".herdr-copy-in",
  ]);
  expect(await previewPush(item(), target, ports())).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("copy it in first"),
  });
  expect(await copyIn([item()], target, ports())).toMatchObject([
    { status: "copied" },
  ]);
  expect(await ok(box, "rev-parse", "HEAD")).toBe(tip);
});

test("of two copy-ins of one repository at once, one is copied and the other refused, and the copy is whole", async () => {
  const { tip } = await repositoryWithDeletedKey();
  // Both look for the folder before either has made it.
  const working = ports();
  const looked = Promise.withResolvers<void>();
  let looking = 0;
  const together: CopyInPorts = {
    ...working,
    process: async (argv, options) => {
      const result = await working.process(argv, options);
      if (argv.includes("test") && looking < 2) {
        looking += 1;
        if (looking === 2) looked.resolve();
        await looked.promise;
      }
      return result;
    },
  };
  const results = (
    await Promise.all([
      copyIn([item()], target, together),
      copyIn([item()], target, together),
    ])
  ).flat();
  expect(results.map(({ status }) => status).sort()).toEqual([
    "copied",
    "refused",
  ]);
  expect(results.find(({ status }) => status === "refused")?.reason).toContain(
    "already in the container",
  );
  expect(await ok(box, "rev-parse", "HEAD")).toBe(tip);
  expect(await ok(box, "status", "--porcelain")).toBe("");
  expect(await readdir(staging())).toEqual([]);
});

test("what a cut-off copy left long ago is cleared; a recent one and what a link points at are kept", async () => {
  await repositoryWithDeletedKey();
  const outside = join(root, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "keep.txt"), "keep\n");
  await mkdir(join(staging(), "old.repo"), { recursive: true });
  await writeFile(join(staging(), "old.repo", "half.txt"), "half\n");
  await symlink(outside, join(staging(), "old.repo", "link"));
  await mkdir(join(staging(), "recent.repo"));
  const longAgo = new Date("2020-01-01T00:00:00Z");
  await utimes(join(staging(), "old.repo"), longAgo, longAgo);
  await copyIn([item()], target, ports());
  expect(await readdir(staging())).toEqual(["recent.repo"]);
  expect(await readdir(outside)).toEqual(["keep.txt"]);
});

/** A worktree of the shared copy with `branch` checked out, as an agent's task has. */
async function boxWorktree(branch: string) {
  const path = join(workspaceIn(join(root, "container")), "tasks", "t-1");
  await ok(box, "worktree", "add", "--quiet", path, branch);
  return path;
}
/** Copies `main` in, leaves the copy on another branch, and commits here. */
async function pushReady() {
  const { tip } = await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  await ok(box, "checkout", "--quiet", "-b", "elsewhere");
  const next = await commit(top, "app.txt", "three\n", "third");
  const push = () =>
    applyPush(
      {
        kind: "repository",
        item: item(),
        expected: { old_commit: tip, new_commit: next },
      },
      target,
      ports(),
    );
  return { tip, next, push };
}

test("a push to a branch checked out in a task's worktree moves that worktree's files too", async () => {
  const { next, push } = await pushReady();
  const worktree = await boxWorktree("main");
  expect(await push()).toMatchObject({ status: "done" });
  expect(await ok(worktree, "rev-parse", "HEAD")).toBe(next);
  expect(await ok(worktree, "status", "--porcelain")).toBe("");
  // The agent's next commit adds to the pushed work; it doesn't undo it.
  await commit(worktree, "task.txt", "done\n", "task work");
  expect(await ok(worktree, "show", "HEAD:app.txt")).toBe("three");
  expect(await ok(box, "branch", "--show-current")).toBe("elsewhere");
});

test("a push to a branch no worktree has checked out moves only the branch", async () => {
  const { next, push } = await pushReady();
  expect(await push()).toMatchObject({ status: "done" });
  expect(await ok(box, "rev-parse", "main")).toBe(next);
  expect(await ok(box, "show", "HEAD:app.txt")).toBe("two");
});

test("a push is refused, preview included, while the branch's worktree holds uncommitted work", async () => {
  const { tip, push } = await pushReady();
  const worktree = await boxWorktree("main");
  await writeFile(join(worktree, "app.txt"), "agent's work\n");
  const words = {
    status: "refused",
    reason: expect.stringContaining(
      "1 uncommitted change in /workspace/tasks/t-1",
    ),
  };
  expect(await previewPush(item(), target, ports())).toMatchObject(words);
  expect(await push()).toMatchObject(words);
  expect(await ok(box, "rev-parse", "main")).toBe(tip);
  expect(await readFile(join(worktree, "app.txt"), "utf8")).toBe(
    "agent's work\n",
  );
});

test.each([
  ["untracked", ""],
  ["ignored", "notes.txt\n"],
])(
  "a push that would overwrite an %s file is refused and the file kept",
  async (_kind, ignored) => {
    const { tip } = await pushReady();
    const worktree = await boxWorktree("main");
    await writeFile(join(root, "exclude"), ignored);
    await ok(box, "config", "core.excludesFile", join(root, "exclude"));
    await writeFile(join(worktree, "notes.txt"), "agent's notes\n");
    const next = await commit(top, "notes.txt", "my notes\n", "notes");
    const pushed = await applyPush(
      {
        kind: "repository",
        item: item(),
        expected: { old_commit: tip, new_commit: next },
      },
      target,
      ports(),
    );
    expect(pushed).toMatchObject({ status: "refused" });
    expect(await ok(box, "rev-parse", "main")).toBe(tip);
    expect(await readFile(join(worktree, "notes.txt"), "utf8")).toBe(
      "agent's notes\n",
    );
  },
);

test("a push to a branch checked out twice is refused; one whose worktree is gone goes through", async () => {
  const { tip, next, push } = await pushReady();
  const worktree = await boxWorktree("main");
  await ok(box, "checkout", "--quiet", "--ignore-other-worktrees", "main");
  expect(await push()).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("more than one folder"),
  });
  expect(await ok(box, "rev-parse", "main")).toBe(tip);
  await ok(box, "checkout", "--quiet", "elsewhere");
  await rm(worktree, { recursive: true });
  expect(await push()).toMatchObject({ status: "done" });
  expect(await ok(box, "rev-parse", "main")).toBe(next);
});

test("a pull says what is not committed in the branch's own worktree, and nothing once it is", async () => {
  await repositoryWithDeletedKey();
  await copyIn([item()], target, ports());
  const worktree = join(workspaceIn(join(root, "container")), "tasks", "t-1");
  await ok(box, "worktree", "add", "--quiet", "-b", "task-1", worktree);
  await writeFile(join(worktree, "app.txt"), "changed\n");
  await writeFile(join(worktree, "new.txt"), "new\n");
  const task = { ...pulling(), branch: "task-1" };
  const note = expect.stringContaining(
    "2 uncommitted changes in /workspace/tasks/t-1",
  );
  expect(await previewPull(task, target, ports())).toMatchObject({
    status: "unchanged",
    note,
  });
  // Another branch's work is not this branch's.
  expect((await previewPull(pulling(), target, ports())).note).toBeUndefined();
  const done = await commit(worktree, "app.txt", "changed\n", "work");
  await writeFile(join(worktree, "a.txt"), "a\n");
  await writeFile(join(worktree, "b.txt"), "b\n");
  const ready = await previewPull(task, target, ports());
  expect(ready).toMatchObject({ status: "ready", note });
  const request = {
    kind: "repository",
    item: task,
    expected: { old_commit: null, new_commit: done },
  } as const;
  expect(await applyPull(request, target, ports())).toMatchObject({
    status: "done",
    note,
  });
});
