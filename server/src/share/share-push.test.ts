import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pushSummary } from "../features/containers/share-update";
import { type CopyInPorts, copyIn } from "./copy-in";
import { sha256Of } from "./file-source";
import { IF_CHECKED_OUT_SCRIPT, REPLACE_SCRIPT } from "./pair-box-update";
import { applyPush, previewPush } from "./share-update";
import type { FakeCall } from "./testing/copy-process";
import { insideCommand } from "./testing/copy-process";
import { workspaceIn } from "./testing/directory-container";
import { commit, ok, realShare } from "./testing/real-git";
import {
  commandLine,
  initialState,
  NEW,
  OLD,
  updateWorld,
} from "./testing/update-world";

const target = { engine: "podman", shareId: "demo" } as const;
const token = ["xo", "xb-", "1234567890-abcdefghij"].join("");

let root = "";
let home = "";
let temp = "";
let top = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "share-push-test-")));
  home = join(root, "home");
  temp = join(root, "temp");
  top = join(home, "src", "checkout-api");
  await mkdir(top, { recursive: true });
  await mkdir(temp);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const ports = (process: CopyInPorts["process"]): CopyInPorts => ({
  process,
  homeDir: home,
  tempRoot: temp,
  newId: () => "n1",
});
const repository = () =>
  ({ kind: "repository", path: top, branch: "main" }) as const;
const container = (calls: FakeCall[]) =>
  calls
    .filter((call) => call.argv[0] === "podman")
    .map((call) => commandLine(insideCommand(call.argv)));
const localGit = (calls: FakeCall[]) =>
  calls
    .filter((call) => call.argv[0] === "git")
    .map((call) => call.argv.slice(4).join(" "));

test("a repository push previews the fast-forward, then sends only the new commits and moves the branch forward", async () => {
  const state = initialState(top);
  const fake = updateWorld(state);
  const preview = await previewPush(repository(), target, ports(fake.process));
  expect(preview).toEqual({
    item: repository(),
    status: "ready",
    change: {
      kind: "repository",
      branch: "main",
      ref: "refs/heads/main",
      from: OLD,
      to: NEW,
      commits: 2,
      files: ["src/a.ts", "README.md"],
      files_total: 2,
    },
    expected: { old_commit: OLD, new_commit: NEW },
  });
  // A preview changes nothing in the container.
  expect(container(fake.calls)).toEqual([
    "test -d /workspace/checkout-api/.git",
    `git --no-replace-objects -C /workspace/checkout-api rev-parse --verify --quiet --end-of-options refs/heads/main^{commit}`,
    "git --no-replace-objects -C /workspace/checkout-api worktree list --porcelain -z",
    "git --no-replace-objects -C /workspace/checkout-api --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=no",
  ]);
  fake.calls.length = 0;
  const result = await applyPush(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({
    status: "done",
    destination: "/workspace/checkout-api",
  });
  const quiet =
    "-c core.hooksPath=/dev/null -c core.fsmonitor=false -c gc.auto=0 -c fetch.fsckObjects=true";
  expect(container(fake.calls)).toEqual([
    "test -d /workspace/checkout-api/.git",
    `git --no-replace-objects -C /workspace/checkout-api rev-parse --verify --quiet --end-of-options refs/heads/main^{commit}`,
    "git --no-replace-objects -C /workspace/checkout-api worktree list --porcelain -z",
    "git --no-replace-objects -C /workspace/checkout-api --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=no",
    "mkdir -p -- /workspace/.herdr-copy-in",
    "dd of=/workspace/.herdr-copy-in/n1.part bs=1M conv=excl status=none",
    `git --no-replace-objects -C /workspace/checkout-api ${quiet} fetch --quiet --no-tags --no-write-fetch-head --no-recurse-submodules -- /workspace/.herdr-copy-in/n1.part refs/heads/main`,
    "git --no-replace-objects -C /workspace/checkout-api worktree list --porcelain -z",
    "git --no-replace-objects -C /workspace/checkout-api --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=no",
    `sh -c <if-checked-out> sh /workspace/checkout-api refs/heads/main ${OLD} git --no-replace-objects -C /workspace/checkout-api ${quiet} merge --ff-only --no-overwrite-ignore --quiet ${NEW}`,
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
  ]);
  const git = localGit(fake.calls);
  expect(git).toContain(
    `merge-base --is-ancestor --end-of-options ${OLD} ${NEW}`,
  );
  expect(git).toContain(`rev-list --objects --end-of-options ${OLD}..${NEW}`);
  expect(git.find((line) => line.startsWith("bundle create"))).toEndWith(
    `${OLD}..refs/heads/main`,
  );
  expect(await readdir(temp)).toEqual([]);
});

test("a push that isn't a fast-forward is refused before anything is scanned or sent", async () => {
  const state = { ...initialState(top), ancestor: false };
  const fake = updateWorld(state);
  const preview = await previewPush(repository(), target, ports(fake.process));
  expect(preview.status).toBe("refused");
  expect(preview.reason).toContain("pull first");
  expect(fake.calls.some((call) => call.argv.includes("--objects"))).toBe(
    false,
  );
  const result = await applyPush(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result.status).toBe("refused");
  expect(container(fake.calls)).not.toContain(
    "mkdir -p -- /workspace/.herdr-copy-in",
  );
  expect(await readdir(temp)).toEqual([]);
});

test("when the container's branch moves after the preview, the push is refused: pull first", async () => {
  const state = initialState(top);
  const fake = updateWorld(state);
  const preview = await previewPush(repository(), target, ports(fake.process));
  expect(preview.expected).toEqual({ old_commit: OLD, new_commit: NEW });
  state.containerMain = "c".repeat(40);
  const result = await applyPush(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({
    status: "refused",
    reason:
      "The shared copy of checkout-api changed since you saw it; pull first.",
  });
  expect(
    fake.calls.some((call) => insideCommand(call.argv).includes("fetch")),
  ).toBe(false);
});

test("a branch that moves in the container during the fast-forward is refused, never forced", async () => {
  const fake = updateWorld(initialState(top), (argv) =>
    insideCommand(argv).includes("merge") ? { code: 1 } : undefined,
  );
  const result = await applyPush(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result.status).toBe("refused");
  expect(result.reason).toContain("pull first");
  expect(container(fake.calls).at(-1)).toBe(
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
  );
  expect(fake.calls.some((call) => call.argv.includes("--force"))).toBe(false);
});

test("a branch not checked out in the container moves only by a compare-and-swap from the previewed commit", async () => {
  const fake = updateWorld(initialState(top), (argv) =>
    insideCommand(argv).includes("worktree")
      ? {
          stdout:
            "worktree /workspace/checkout-api\0branch refs/heads/other\0\0",
        }
      : undefined,
  );
  await applyPush(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  const swap = container(fake.calls).find((line) =>
    line.includes("update-ref"),
  );
  expect(swap).toEndWith(
    `update-ref -m World push refs/heads/main ${NEW} ${OLD}`,
  );
});

test("a secret inside a binary blob the new commits add refuses the push too", async () => {
  const state = {
    ...initialState(top),
    newBlob: `\u0000\u0001${token}\u0000`,
  };
  const fake = updateWorld(state);
  const preview = await previewPush(repository(), target, ports(fake.process));
  expect(preview).toMatchObject({
    status: "refused",
    reason:
      "World found what looks like a secret, so this wasn't pushed: src/a.ts: Slack token.",
  });
});

test("a secret in a blob the new commits add refuses the push by path and kind, never the secret", async () => {
  const state = {
    ...initialState(top),
    newBlob: `const slack = "${token}";\n`,
  };
  const fake = updateWorld(state);
  const preview = await previewPush(repository(), target, ports(fake.process));
  expect(preview).toMatchObject({
    status: "refused",
    reason:
      "World found what looks like a secret, so this wasn't pushed: src/a.ts: Slack token.",
  });
  expect(JSON.stringify(preview)).not.toContain(token);
  const result = await applyPush(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result.status).toBe("refused");
  expect(fake.calls.some((call) => insideCommand(call.argv)[0] === "dd")).toBe(
    false,
  );
});

test("a branch already the same is unchanged, and a repository never copied in is refused", async () => {
  const same = updateWorld({ ...initialState(top), containerMain: NEW });
  expect(
    await previewPush(repository(), target, ports(same.process)),
  ).toMatchObject({
    status: "unchanged",
  });
  const absent = updateWorld({
    ...initialState(top),
    containerRepository: false,
  });
  const preview = await previewPush(
    repository(),
    target,
    ports(absent.process),
  );
  expect(preview).toMatchObject({
    status: "refused",
    reason:
      "No repository named checkout-api is in the container; copy it in first.",
  });
});

test("a file push previews sizes and a text summary, then replaces the shared file by renaming a staged copy", async () => {
  const plan = join(home, "plan.md");
  await writeFile(plan, "one\nthree\n");
  const state = initialState(top);
  const fake = updateWorld(state);
  const item = { kind: "file", path: plan } as const;
  const preview = await previewPush(item, target, ports(fake.process));
  const expected = {
    container_sha256: sha256Of(new TextEncoder().encode("one\ntwo\n")),
    local_sha256: sha256Of(new TextEncoder().encode("one\nthree\n")),
  };
  expect(preview).toEqual({
    item,
    status: "ready",
    change: {
      kind: "file",
      size_before: 8,
      size_after: 10,
      differs: true,
      text: {
        added: 1,
        removed: 1,
        lines: ["- two", "+ three"],
        truncated: false,
      },
    },
    expected,
  });
  fake.calls.length = 0;
  const result = await applyPush(
    { kind: "file", item, expected },
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({
    status: "done",
    destination: "/workspace/shared/plan.md",
  });
  expect(container(fake.calls)).toEqual([
    "sh -c <read> sh /workspace/shared plan.md 16777216",
    "mkdir -p -- /workspace/.herdr-copy-in",
    "dd of=/workspace/.herdr-copy-in/n1.part bs=1M conv=excl status=none",
    `sh -c <replace> sh /workspace/shared plan.md /workspace/.herdr-copy-in/n1.part ${expected.container_sha256} plan.md.replaced-n1 /workspace/state/herdr-shared-files.lock`,
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
  ]);
  expect(state.sharedFile).toBe("one\nthree\n");
  expect(await readdir(temp)).toEqual([]);
});

test("a shared file changed since the preview, or this computer's file changed, is refused", async () => {
  const plan = join(home, "plan.md");
  await writeFile(plan, "one\nthree\n");
  const state = initialState(top);
  const fake = updateWorld(state);
  const item = { kind: "file", path: plan } as const;
  const preview = await previewPush(item, target, ports(fake.process));
  const expected = {
    container_sha256: "0".repeat(64),
    local_sha256: "0".repeat(64),
  };
  state.sharedFile = "one\ntwo\nmore\n";
  const moved = await applyPush(
    {
      kind: "file",
      item,
      expected: {
        ...expected,
        local_sha256: sha256Of(new TextEncoder().encode("one\nthree\n")),
      },
    },
    target,
    ports(fake.process),
  );
  expect(moved).toMatchObject({
    status: "refused",
    reason: "The shared copy of plan.md changed since you saw it; pull first.",
  });
  expect(preview.status).toBe("ready");
  state.sharedFile = "one\ntwo\n";
  await writeFile(plan, "edited again\n");
  const edited = await applyPush(
    {
      kind: "file",
      item,
      expected: {
        container_sha256: sha256Of(new TextEncoder().encode("one\ntwo\n")),
        local_sha256: sha256Of(new TextEncoder().encode("one\nthree\n")),
      },
    },
    target,
    ports(fake.process),
  );
  expect(edited).toMatchObject({ status: "refused" });
  expect(edited.reason).toContain("preview again");
  expect(fake.calls.some((call) => insideCommand(call.argv)[0] === "mv")).toBe(
    false,
  );
  expect(await readdir(temp)).toEqual([]);
});

test("a shared file that changes between the apply's checks and the rename is refused and its staged copy removed", async () => {
  const plan = join(home, "plan.md");
  await writeFile(plan, "one\nthree\n");
  const state = initialState(top);
  const fake = updateWorld(state, (argv) => {
    // The staged copy has landed; the shared file changes before the rename.
    if (
      insideCommand(argv)[0] === "dd" &&
      insideCommand(argv)[1]?.startsWith("of=")
    )
      state.sharedFile = "someone else\n";
    return undefined;
  });
  const result = await applyPush(
    {
      kind: "file",
      item: { kind: "file", path: plan },
      expected: {
        container_sha256: sha256Of(new TextEncoder().encode("one\ntwo\n")),
        local_sha256: sha256Of(new TextEncoder().encode("one\nthree\n")),
      },
    },
    target,
    ports(fake.process),
  );
  expect(result.status).toBe("refused");
  expect(container(fake.calls).at(-1)).toBe(
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
  );
  expect(container(fake.calls).some((line) => line.startsWith("mv"))).toBe(
    false,
  );
});

test("a file push refuses a secret, a link in the container and a file never copied in", async () => {
  const leaky = join(home, "settings.yml");
  await writeFile(leaky, `slack: ${token}\n`);
  const secret = await previewPush(
    { kind: "file", path: leaky },
    target,
    ports(updateWorld({ ...initialState(top), sharedFile: "old\n" }).process),
  );
  expect(secret.status).toBe("refused");
  expect(secret.reason).not.toContain(token);
  const plan = join(home, "plan.md");
  await writeFile(plan, "x\n");
  const link = await previewPush(
    { kind: "file", path: plan },
    target,
    ports(
      updateWorld({ ...initialState(top), sharedType: "symbolic link" })
        .process,
    ),
  );
  expect(link).toMatchObject({
    status: "refused",
    reason: "/workspace/shared/plan.md isn't a regular file in the container.",
  });
  const absent = await previewPush(
    { kind: "file", path: plan },
    target,
    ports(updateWorld({ ...initialState(top), sharedFile: null }).process),
  );
  expect(absent.reason).toContain("copy it in first");
  expect(await readdir(temp)).toEqual([]);
});

/** A real repository copied into a real-git share, ready for a push. */
async function copiedShare() {
  const share = await realShare(root);
  await ok(share.top, "init", "--quiet", "--initial-branch=main");
  await commit(share.top, "app.txt", "one\n", "first");
  const tip = await commit(share.top, "sample.env.txt", "PORT=1\n", "second");
  const [copied] = await copyIn([realItem(share.top)], target, share.ports());
  expect(copied).toMatchObject({ status: "copied" });
  return { ...share, tip };
}
const realItem = (path: string) =>
  ({ kind: "repository", path, branch: "main" }) as const;

/** What the container's copy holds, to show nothing moved there. */
async function boxState(box: string) {
  return {
    refs: await ok(box, "for-each-ref"),
    head: await ok(box, "symbolic-ref", "HEAD"),
    status: await ok(box, "status", "--porcelain"),
  };
}

test("a secret only in an outgoing commit's message refuses the push before anything is written in the container, and neither the reason nor the history holds it", async () => {
  const share = await copiedShare();
  await commit(share.top, "app.txt", "two\n", `Deploy with ${token}`);
  const next = await commit(share.top, "app.txt", "three\n", "clean tip");
  const before = await boxState(share.box);
  let writes = 0;
  const watched = share.ports((inner) => async (argv, options) => {
    const command = insideCommand(argv);
    if (["dd", "mv", "sh", "mkdir"].includes(command[0] ?? "")) writes++;
    return inner(argv, options);
  });
  const preview = await previewPush(realItem(share.top), target, watched);
  expect(preview).toMatchObject({ status: "refused" });
  expect(preview.reason).toMatch(
    /^World found what looks like a secret, so this wasn't pushed: commit [0-9a-f]{12}: Slack token\.$/,
  );
  const applied = await applyPush(
    {
      kind: "repository",
      item: realItem(share.top),
      expected: { old_commit: share.tip, new_commit: next },
    },
    target,
    watched,
  );
  expect(applied.status).toBe("refused");
  expect(writes).toBe(0);
  expect(await boxState(share.box)).toEqual(before);
  const history = pushSummary(applied, "herdr-world-share-demo");
  expect(JSON.stringify([preview, applied, history])).not.toContain(token);
});

test.each([
  [
    "a pure rename to a secret file's name",
    async (top: string) => {
      await ok(top, "mv", "sample.env.txt", ".env");
      await ok(top, "commit", "--quiet", "-m", "rename");
    },
  ],
  [
    "a second name for a blob the container already has",
    async (top: string) => {
      await ok(top, "show", "HEAD:sample.env.txt").then((text) =>
        writeFile(join(top, ".env.local"), `${text}\n`),
      );
      await ok(top, "add", "-A");
      await ok(top, "commit", "--quiet", "-m", "copy");
    },
  ],
  [
    "a secret file's name added in an intermediate commit only",
    async (top: string) => {
      await commit(top, "deploy/id_ed25519", "not a key\n", "add");
      await ok(top, "rm", "--quiet", "deploy/id_ed25519");
      await ok(top, "commit", "--quiet", "-m", "remove");
    },
  ],
] as const)("%s is refused before anything is sent", async (_, change) => {
  const share = await copiedShare();
  await change(share.top);
  const next = await ok(share.top, "rev-parse", "HEAD");
  const before = await boxState(share.box);
  const preview = await previewPush(realItem(share.top), target, share.ports());
  expect(preview).toMatchObject({ status: "refused" });
  expect(preview.reason).toMatch(/environment file|private SSH key file/);
  // A refused preview carries nothing of what it would change.
  expect(preview).not.toHaveProperty("change");
  const applied = await applyPush(
    {
      kind: "repository",
      item: realItem(share.top),
      expected: { old_commit: share.tip, new_commit: next },
    },
    target,
    share.ports(),
  );
  expect(applied.status).toBe("refused");
  expect(await boxState(share.box)).toEqual(before);
});

test("a branch switched in the container at the same commit after the push's last check is refused, and no branch or file moves", async () => {
  const share = await copiedShare();
  const next = await commit(share.top, "app.txt", "two\n", "second line");
  const gated = share.ports((inner) => async (argv, options) => {
    // Past the lookup of where "main" is checked out, right before the
    // final write: the folder switches to another branch at that commit.
    if (argv.includes(IF_CHECKED_OUT_SCRIPT))
      await ok(share.box, "checkout", "--quiet", "-b", "other");
    return inner(argv, options);
  });
  const applied = await applyPush(
    {
      kind: "repository",
      item: realItem(share.top),
      expected: { old_commit: share.tip, new_commit: next },
    },
    target,
    gated,
  );
  expect(applied).toMatchObject({
    status: "refused",
    reason: expect.stringContaining('moved off "main"'),
  });
  expect(await ok(share.box, "rev-parse", "main")).toBe(share.tip);
  expect(await ok(share.box, "rev-parse", "other")).toBe(share.tip);
  expect(await ok(share.box, "symbolic-ref", "HEAD")).toBe("refs/heads/other");
  expect(await ok(share.box, "status", "--porcelain")).toBe("");
});

test("of two pushes from the same shared version at once, one goes through, the other is refused, and both versions are kept", async () => {
  const share = await realShare(root);
  const shared = join(workspaceIn(join(root, "container")), "shared");
  await mkdir(shared, { recursive: true });
  await writeFile(join(shared, "plan.md"), "base\n");
  await mkdir(join(root, "home", "a"));
  await mkdir(join(root, "home", "b"));
  const first = join(root, "home", "a", "plan.md");
  const second = join(root, "home", "b", "plan.md");
  await writeFile(first, "mine\n");
  await writeFile(second, "yours\n");
  // Both applies pass their own checks against "base" before either
  // replaces: each waits at the final compare-and-replace for the other.
  let arrived = 0;
  let release = () => {};
  const both = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gated = share.ports((inner) => async (argv, options) => {
    if (argv.includes(REPLACE_SCRIPT)) {
      arrived += 1;
      if (arrived === 2) release();
      await both;
    }
    return inner(argv, options);
  });
  const base = sha256Of(new TextEncoder().encode("base\n"));
  const push = (path: string, text: string) =>
    applyPush(
      {
        kind: "file",
        item: { kind: "file", path },
        expected: {
          container_sha256: base,
          local_sha256: sha256Of(new TextEncoder().encode(text)),
        },
      },
      target,
      gated,
    );
  const results = await Promise.all([
    push(first, "mine\n"),
    push(second, "yours\n"),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual([
    "done",
    "refused",
  ]);
  const refused = results.find((result) => result.status === "refused");
  expect(refused?.reason).toBe(
    "The shared copy of plan.md changed since you saw it; pull first.",
  );
  const winner = results[0]?.status === "done" ? "mine\n" : "yours\n";
  expect(await readFile(join(shared, "plan.md"), "utf8")).toBe(winner);
  // The other version is still where it came from, and nothing else was left.
  expect(await readFile(first, "utf8")).toBe("mine\n");
  expect(await readFile(second, "utf8")).toBe("yours\n");
  expect(await readdir(shared)).toEqual(["plan.md"]);
});

test("a file push preview of a secret on an added line carries no line of it, even after a valid preview of the same file", async () => {
  const plan = join(home, "plan.md");
  await writeFile(plan, "one\nthree\n");
  const fake = updateWorld(initialState(top));
  const item = { kind: "file", path: plan } as const;
  const valid = await previewPush(item, target, ports(fake.process));
  expect(valid).toMatchObject({
    status: "ready",
    change: { text: { lines: ["- two", "+ three"] } },
  });
  await writeFile(plan, `one\nslack: ${token}\n`);
  const refused = await previewPush(item, target, ports(fake.process));
  expect(refused).toEqual({
    item,
    status: "refused",
    reason: `World found what looks like a secret, so this wasn't pushed: ${plan}: Slack token.`,
  });
  expect(JSON.stringify(refused)).not.toContain(token);
});

test("a folder on the way swapped between the pushed file's open and its check refuses the push before anything is staged or sent", async () => {
  const notes = join(home, "notes");
  await mkdir(notes);
  await writeFile(join(notes, "plan.md"), "one\nthree\n");
  const other = join(home, "other");
  await mkdir(other);
  await writeFile(join(other, "plan.md"), "one\nfour\n");
  const fake = updateWorld(initialState(top));
  const preview = await previewPush(
    { kind: "file", path: join(notes, "plan.md") },
    target,
    {
      ...ports(fake.process),
      afterSourceOpen: async () => {
        await rename(notes, join(home, "notes-away"));
        await rename(other, notes);
      },
    },
  );
  expect(preview).toMatchObject({
    status: "refused",
    reason: `${join(notes, "plan.md")} changed while World read it; try again.`,
  });
  expect(fake.calls).toEqual([]);
  expect(await readdir(temp)).toEqual([]);
});
