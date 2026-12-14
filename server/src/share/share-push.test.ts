import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CopyInPorts } from "./copy-in";
import { sha256Of } from "./file-source";
import { applyPush, previewPush } from "./share-update";
import type { FakeCall } from "./testing/copy-process";
import { insideCommand } from "./testing/copy-process";
import { initialState, NEW, OLD, updateWorld } from "./testing/update-world";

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
    .map((call) => insideCommand(call.argv).join(" "));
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
    `git --no-replace-objects -C /workspace/checkout-api ${quiet} merge --ff-only --no-overwrite-ignore --quiet ${NEW}`,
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
    "stat --format=%F:%s -- /workspace/shared/plan.md",
    "dd if=/workspace/shared/plan.md iflag=nofollow bs=1M status=none",
    "mkdir -p -- /workspace/.herdr-copy-in",
    "dd of=/workspace/.herdr-copy-in/n1.part bs=1M conv=excl status=none",
    "stat --format=%F:%s -- /workspace/shared/plan.md",
    "dd if=/workspace/shared/plan.md iflag=nofollow bs=1M status=none",
    "mv -T -f -- /workspace/.herdr-copy-in/n1.part /workspace/shared/plan.md",
    "rm -f -- /workspace/.herdr-copy-in/n1.part",
  ]);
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
