import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, renameSync, symlinkSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CopyInPorts } from "./copy-in";
import { copyIn } from "./copy-in";
import { sha256Of } from "./file-source";
import { READ_SCRIPT } from "./pair-box-update";
import { applyPull, previewPull } from "./share-update";
import type { FakeCall } from "./testing/copy-process";
import { insideCommand } from "./testing/copy-process";
import { commit, git, ok, realShare } from "./testing/real-git";
import { initialState, NEW, OLD, updateWorld } from "./testing/update-world";

const target = { engine: "docker", shareId: "demo" } as const;
const SHARE_REF = "refs/heads/share/demo/main";

let root = "";
let home = "";
let temp = "";
let top = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "share-pull-test-")));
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
  ({
    kind: "repository",
    folder: "checkout-api",
    branch: "main",
    path: top,
  }) as const;
/** The container is ahead (`NEW`); this computer has no share ref yet. */
const pullState = () => ({
  ...initialState(top),
  localMain: OLD,
  containerMain: NEW,
});
const container = (calls: FakeCall[]) =>
  calls
    .filter((call) => call.argv[0] === "docker")
    .map((call) => insideCommand(call.argv).join(" "));
const localGit = (calls: FakeCall[]) =>
  calls
    .filter((call) => call.argv[0] === "git")
    .map((call) => call.argv.slice(4).join(" "));

test("a repository pull previews the branch, then fetches it into a new share ref only, with no hook and no checkout", async () => {
  const state = pullState();
  const fake = updateWorld(state);
  const preview = await previewPull(repository(), target, ports(fake.process));
  expect(preview).toMatchObject({
    item: repository(),
    status: "ready",
    change: {
      kind: "repository",
      branch: "main",
      ref: SHARE_REF,
      from: null,
      to: NEW,
      commits: 2,
      // Compared with the commit the shared copy started from.
      review: { total: 2, commits: 2 },
    },
    expected: { old_commit: null, new_commit: NEW },
  });
  fake.calls.length = 0;
  const result = await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: null, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({
    status: "done",
    destination: "share/demo/main",
  });
  expect(container(fake.calls).slice(-5)).toEqual([
    "mkdir -p -- /workspace/.herdr-copy-in",
    `git --no-replace-objects -C /workspace/checkout-api bundle create --quiet /workspace/.herdr-copy-in/n1.bundle ${OLD}..refs/heads/main`,
    "stat --format=%F:%s -- /workspace/.herdr-copy-in/n1.bundle",
    "cat -- /workspace/.herdr-copy-in/n1.bundle",
    "rm -f -- /workspace/.herdr-copy-in/n1.bundle",
  ]);
  const cat = fake.calls.find((call) => insideCommand(call.argv)[0] === "cat");
  expect(cat?.argv.slice(0, 2)).toEqual(["docker", "exec"]);
  expect(cat?.argv).not.toContain("-i");
  expect(cat?.options.stdout?.file).toStartWith(
    join(temp, "herdr-world-pull-"),
  );
  const git = localGit(fake.calls);
  const quiet =
    "-c core.hooksPath=/dev/null -c core.fsmonitor=false -c gc.auto=0 -c fetch.fsckObjects=true";
  const fetches = git.filter((line) => line.includes(" fetch "));
  // First into the quarantine, where the commits are checked; then only
  // their objects here, with no ref written by the fetch.
  expect(fetches.at(-1)).toBe(
    `${quiet} fetch --quiet --no-tags --no-write-fetch-head --no-recurse-submodules -- ${cat?.options.stdout?.file} refs/heads/main`,
  );
  // The ref is set once, from "absent" as previewed, never forced.
  expect(git.filter((line) => line.includes("update-ref"))).toEqual([
    `${quiet} update-ref -m World pull ${SHARE_REF} ${NEW} `,
  ]);
  expect(state.localShareRef).toBe(NEW);
  // Nothing checks out, resets, merges or touches another ref here.
  for (const word of ["checkout", "switch", "reset", "merge ", "--force"])
    expect(git.some((line) => line.split(" ").includes(word.trim()))).toBe(
      false,
    );
  expect(await readdir(temp)).toEqual([]);
});

test("a share ref that already exists moves only forward, with only the commits after it packed", async () => {
  const fake = updateWorld({ ...pullState(), localShareRef: OLD });
  const preview = await previewPull(repository(), target, ports(fake.process));
  expect(preview).toMatchObject({
    status: "ready",
    change: { from: OLD, to: NEW, files: ["src/a.ts"] },
  });
  await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: OLD, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(container(fake.calls)).toContain(
    `git --no-replace-objects -C /workspace/checkout-api bundle create --quiet /workspace/.herdr-copy-in/n1.bundle ${OLD}..refs/heads/main`,
  );
  expect(container(fake.calls)).toContain(
    `git --no-replace-objects -C /workspace/checkout-api merge-base --is-ancestor --end-of-options ${OLD} ${NEW}`,
  );
});

test("a share ref that diverged from the shared copy is refused, never overwritten", async () => {
  const fake = updateWorld({
    ...pullState(),
    localShareRef: "c".repeat(40),
    ancestor: false,
  });
  const preview = await previewPull(repository(), target, ports(fake.process));
  expect(preview.status).toBe("refused");
  expect(preview.reason).toContain("never overwrites it");
  const result = await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: "c".repeat(40), new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(result.status).toBe("refused");
  expect(localGit(fake.calls).some((line) => line.includes(" fetch "))).toBe(
    false,
  );
});

test("a pull is refused when the share ref is checked out, or when either side moved since the preview", async () => {
  const checkedOut = updateWorld({ ...pullState(), localHead: SHARE_REF });
  const refused = await previewPull(
    repository(),
    target,
    ports(checkedOut.process),
  );
  expect(refused.reason).toContain("World never changes your checkout");
  const state = pullState();
  const fake = updateWorld(state);
  state.containerMain = "d".repeat(40);
  const moved = await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: null, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(moved).toMatchObject({ status: "refused" });
  expect(moved.reason).toContain("changed since you saw it");
  state.containerMain = NEW;
  state.localShareRef = OLD;
  const here = await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: null, new_commit: NEW },
    },
    target,
    ports(fake.process),
  );
  expect(here.reason).toBe(
    "share/demo/main changed on this computer since you saw it; preview again.",
  );
});

test("a bundle that doesn't name the previewed commit, or a fetch git refuses, saves nothing and tidies both sides", async () => {
  const wrongHead = updateWorld({ ...pullState(), bundleHead: "d".repeat(40) });
  const result = await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: null, new_commit: NEW },
    },
    target,
    ports(wrongHead.process),
  );
  expect(result.status).toBe("refused");
  expect(
    localGit(wrongHead.calls).some((line) => line.includes(" fetch ")),
  ).toBe(false);
  expect(container(wrongHead.calls).at(-1)).toBe(
    "rm -f -- /workspace/.herdr-copy-in/n1.bundle",
  );
  const rejectedState = pullState();
  const rejected = updateWorld(rejectedState, (argv) =>
    argv[0] === "git" && argv.includes("fetch") ? { code: 1 } : undefined,
  );
  const refused = await applyPull(
    {
      kind: "repository",
      item: repository(),
      expected: { old_commit: null, new_commit: NEW },
    },
    target,
    ports(rejected.process),
  );
  expect(refused.status).toBe("failed");
  expect(rejectedState.localShareRef).toBeNull();
  expect(await readdir(temp)).toEqual([]);
});

test("a pull refuses a folder that isn't a work tree's top, or the home folder's hidden folders", async () => {
  const notTop = updateWorld(pullState(), (argv) =>
    argv.includes("--show-prefix")
      ? { stdout: `true\nsub/\n${top}\n` }
      : undefined,
  );
  const inside = await previewPull(repository(), target, ports(notTop.process));
  expect(inside.reason).toContain("choose its top folder");
  const hidden = await previewPull(
    { ...repository(), path: join(home, ".config", "repo") },
    target,
    ports(updateWorld(pullState()).process),
  );
  expect(hidden.reason).toContain("hidden folders");
});

test("a file pull previews the content and writes a new file only", async () => {
  const downloads = join(home, "downloads");
  await mkdir(downloads);
  const fake = updateWorld(initialState(top));
  const item = { kind: "file", name: "plan.md", folder: downloads } as const;
  const preview = await previewPull(item, target, ports(fake.process));
  const sha256 = sha256Of(new TextEncoder().encode("one\ntwo\n"));
  expect(preview).toEqual({
    item,
    status: "ready",
    change: {
      kind: "file",
      size_before: null,
      size_after: 8,
      differs: true,
      text: {
        added: 2,
        removed: 0,
        lines: ["+ one", "+ two"],
        truncated: false,
      },
    },
    expected: { sha256 },
  });
  const result = await applyPull(
    { kind: "file", item, expected: { sha256 } },
    target,
    ports(fake.process),
  );
  expect(result).toMatchObject({
    status: "done",
    destination: join(downloads, "plan.md"),
  });
  expect(await readFile(join(downloads, "plan.md"), "utf8")).toBe("one\ntwo\n");
  // A second pull of the same name is refused: no overwrite.
  const again = await previewPull(item, target, ports(fake.process));
  expect(again.reason).toContain("already exists");
  expect(await readdir(temp)).toEqual([]);
});

test("a file pull refuses a changed shared file, a link folder, a link already at the name, and a shared link", async () => {
  const downloads = join(home, "downloads");
  await mkdir(downloads);
  const state = initialState(top);
  const fake = updateWorld(state);
  const item = { kind: "file", name: "plan.md", folder: downloads } as const;
  state.sharedFile = "changed\n";
  const moved = await applyPull(
    {
      kind: "file",
      item,
      expected: { sha256: sha256Of(new TextEncoder().encode("one\ntwo\n")) },
    },
    target,
    ports(fake.process),
  );
  expect(moved.reason).toContain("changed since you saw it");
  await symlink(downloads, join(home, "linked"));
  const viaLink = await previewPull(
    { ...item, folder: join(home, "linked") },
    target,
    ports(fake.process),
  );
  expect(viaLink.reason).toContain("is a link");
  await symlink(join(root, "elsewhere"), join(downloads, "plan.md"));
  const dangling = await previewPull(item, target, ports(fake.process));
  expect(dangling.reason).toContain("already exists");
  const shared = await previewPull(
    { ...item, folder: home },
    target,
    ports(
      updateWorld({ ...initialState(top), sharedType: "directory" }).process,
    ),
  );
  expect(shared.reason).toContain("isn't a regular file in the container");
  const hidden = await previewPull(
    { ...item, folder: join(home, ".ssh") },
    target,
    ports(fake.process),
  );
  expect(hidden.reason).toContain("hidden folders");
  const missing = await previewPull(
    { ...item, folder: join(home, "nowhere") },
    target,
    ports(fake.process),
  );
  expect(missing.reason).toContain("doesn't exist");
});

/**
 * Replace `folder` while the shared file is being read from the container:
 * the injected process runs `swap` when the read happens.
 */
async function pullWhileSwapped(swap: (folder: string) => void) {
  const downloads = join(home, "downloads");
  await mkdir(downloads);
  const state = initialState(top);
  const item = { kind: "file", name: "plan.md", folder: downloads } as const;
  const sha256 = sha256Of(new TextEncoder().encode("one\ntwo\n"));
  let swapped = false;
  const fake = updateWorld(state, (argv) => {
    if (argv.includes(READ_SCRIPT) && !swapped) {
      swapped = true;
      swap(downloads);
    }
    return undefined;
  });
  const result = await applyPull(
    { kind: "file", item, expected: { sha256 } },
    target,
    ports(fake.process),
  );
  return { result, swapped, downloads };
}

test("a folder swapped for a link while the shared file is read gets nothing, and neither does the folder it pointed to", async () => {
  const elsewhere = join(root, "elsewhere");
  await mkdir(elsewhere);
  const { result, swapped, downloads } = await pullWhileSwapped((folder) => {
    renameSync(folder, `${folder}-moved`);
    symlinkSync(elsewhere, folder);
  });
  expect(swapped).toBe(true);
  expect(result.status).toBe("refused");
  expect(result.reason).toContain("changed while World was getting the file");
  expect(await readdir(elsewhere)).toEqual([]);
  expect(await readdir(`${downloads}-moved`)).toEqual([]);
});

test("a folder swapped for another real folder while the shared file is read gets nothing", async () => {
  const { result, downloads } = await pullWhileSwapped((folder) => {
    renameSync(folder, `${folder}-moved`);
    mkdirSync(folder);
  });
  expect(result.status).toBe("refused");
  expect(await readdir(downloads)).toEqual([]);
  expect(await readdir(`${downloads}-moved`)).toEqual([]);
});

test("a pull preview shows each file's sanitized diff from quarantined objects, flags what tools run by themselves, and runs no filter", async () => {
  const fake = updateWorld({
    ...pullState(),
    localShareRef: OLD,
    reviewDiff: `diff --git a/f b/f\n--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old\n+new \u001b[31mred\u202eevil\r\n${"x".repeat(400)}\n`,
  });
  const preview = await previewPull(repository(), target, ports(fake.process));
  if (preview.change?.kind !== "repository") throw new Error("repository");
  const review = preview.change.review!;
  // Flagged first: the workflow (new, a CI file), then the file that became executable.
  expect(review.entries.map((entry) => entry.path)).toEqual([
    ".github/workflows/ci.yml",
    "src/a.ts",
  ]);
  expect(review.entries[0]?.flags).toEqual([
    { kind: "auto", label: "a CI workflow" },
  ]);
  expect(review.entries[1]?.flags).toEqual([
    { kind: "executable", label: "becomes executable" },
  ]);
  expect(review.attention).toEqual([
    "Executable (new, or made executable): 1 file.",
    "Files tools run or read by themselves (hooks, CI, package files, scripts, editor and agent settings): 1 file.",
  ]);
  const diff = review.entries[0]!.diff!;
  expect(diff[0]).toBe("@@ -1 +1 @@");
  // Escape, bidi override and carriage return are shown as marks, long lines cut.
  expect(diff[2]).toBe("+new \uFFFD[31mred\uFFFDevil\uFFFD");
  expect(diff[3]).toBe(`${"x".repeat(300)}…`);
  // Every read of the container's objects: in the quarantine, no filter.
  const reads = localGit(fake.calls).filter((line) => line.includes("diff"));
  expect(reads.length).toBeGreaterThan(0);
  for (const line of reads) {
    expect(line).toContain("--no-ext-diff");
    expect(line).toContain("--no-textconv");
  }
  const calls = fake.calls.filter((call) => call.argv[0] === "git");
  const quarantine = calls.filter(
    (call) =>
      call.argv.includes("-C") &&
      call.argv[call.argv.indexOf("-C") + 1]?.endsWith("review.git"),
  );
  expect(quarantine.length).toBeGreaterThan(0);
  // The person's checkout is only asked where its objects are.
  const ofTop = calls.filter(
    (call) => call.argv[call.argv.indexOf("-C") + 1] === top,
  );
  expect(ofTop.some((call) => call.argv.includes("diff"))).toBe(false);
  expect(await readdir(temp)).toEqual([]);
});

test("a file name from the container is shown with its unsafe characters marked, and read by its real name", async () => {
  const name = "docs/\u202egnp.sh";
  const fake = updateWorld({ ...pullState(), localShareRef: OLD }, (argv) => {
    if (argv.includes("--raw"))
      return {
        stdout: `:000000 100644 ${"0".repeat(40)} ${"3".repeat(40)} A\0${name}\0`,
      };
    if (argv.includes("--numstat")) return { stdout: `1\t0\t${name}\0` };
    if (argv.includes("--name-only")) return { stdout: `${name}\0` };
    return undefined;
  });
  const { change } = await previewPull(
    repository(),
    target,
    ports(fake.process),
  );
  if (change?.kind !== "repository") throw new Error("repository");
  expect(change.files).toEqual(["docs/\uFFFDgnp.sh"]);
  expect(change.review?.entries[0]?.path).toBe("docs/\uFFFDgnp.sh");
  expect(
    fake.calls.some(({ argv }) => argv.at(-1) === `:(literal)${name}`),
  ).toBe(true);
});

test("a preview whose bundle names another commit than the one previewed is refused", async () => {
  const fake = updateWorld({
    ...pullState(),
    localShareRef: OLD,
    bundleHead: "c".repeat(40),
  });
  const preview = await previewPull(repository(), target, ports(fake.process));
  expect(preview.status).toBe("refused");
  expect(preview.reason).toContain(
    "changed while World read it from the container",
  );
});

test("a share ref moved here while the bundle copies out is refused at the final write, and keeps the value it was moved to", async () => {
  const state = { ...pullState(), localShareRef: OLD };
  const between = "c".repeat(40);
  const fake = updateWorld(state, (argv) => {
    // Past every check before the write: the person (or a tool) moves the
    // share ref to an intermediate commit while the bundle streams out.
    if (insideCommand(argv)[0] === "cat") state.localShareRef = between;
    return undefined;
  });
  const result = await applyPull(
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
      "share/demo/main changed on this computer while World pulled; preview again.",
  });
  expect(state.localShareRef).toBe(between);
  const swap = localGit(fake.calls).find((line) => line.includes("update-ref"));
  expect(swap).toEndWith(`update-ref -m World pull ${SHARE_REF} ${NEW} ${OLD}`);
});

/** A real repository copied into a real-git share, with its tip. */
async function copiedShare() {
  const share = await realShare(root, target.engine);
  await ok(share.top, "init", "--quiet", "--initial-branch=main");
  await commit(share.top, "app.txt", "one\n", "first");
  const tip = await commit(share.top, "app.txt", "two\n", "second");
  const [copied] = await copyIn(
    [{ kind: "repository", path: share.top, branch: "main" }],
    target,
    share.ports(),
  );
  expect(copied).toMatchObject({ status: "copied" });
  const pull = () =>
    ({
      kind: "repository",
      folder: "checkout-api",
      branch: "main",
      path: share.top,
    }) as const;
  return { ...share, tip, pull };
}

/** Every ref here and whether `commit` reached this repository's objects. */
async function localState(top: string, commit: string) {
  return {
    refs: await ok(top, "for-each-ref"),
    has: (await git(top, "cat-file", "-e", `${commit}^{commit}`)).code === 0,
  };
}

test("a first pull whose history merged in another starting point is refused before any ref or object changes here", async () => {
  const share = await copiedShare();
  await ok(share.box, "checkout", "--quiet", "--orphan", "elsewhere");
  await ok(share.box, "rm", "-rf", "--quiet", ".");
  const stray = await commit(share.box, "stray.txt", "x\n", "unrelated");
  await ok(share.box, "checkout", "--quiet", "main");
  await ok(
    share.box,
    "merge",
    "--quiet",
    "--allow-unrelated-histories",
    "-m",
    "merge unrelated",
    "elsewhere",
  );
  const merged = await ok(share.box, "rev-parse", "main");
  const before = await localState(share.top, stray);
  const preview = await previewPull(share.pull(), target, share.ports());
  expect(preview).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("more than one starting commit"),
  });
  const applied = await applyPull(
    {
      kind: "repository",
      item: share.pull(),
      expected: { old_commit: null, new_commit: merged },
    },
    target,
    share.ports(),
  );
  expect(applied.status).toBe("refused");
  expect(await localState(share.top, stray)).toEqual(before);
  expect(before.has).toBe(false);
});

test("a later pull that merged in another starting point is refused from the quarantined objects", async () => {
  const share = await copiedShare();
  const first = await commit(share.box, "box.txt", "1\n", "box one");
  expect(
    await applyPull(
      {
        kind: "repository",
        item: share.pull(),
        expected: { old_commit: null, new_commit: first },
      },
      target,
      share.ports(),
    ),
  ).toMatchObject({ status: "done" });
  await ok(share.box, "checkout", "--quiet", "--orphan", "elsewhere");
  await ok(share.box, "rm", "-rf", "--quiet", ".");
  const stray = await commit(share.box, "stray.txt", "x\n", "unrelated");
  await ok(share.box, "checkout", "--quiet", "main");
  await ok(
    share.box,
    "merge",
    "--quiet",
    "--allow-unrelated-histories",
    "-m",
    "merge unrelated",
    "elsewhere",
  );
  const merged = await ok(share.box, "rev-parse", "main");
  const before = await localState(share.top, stray);
  const preview = await previewPull(share.pull(), target, share.ports());
  expect(preview).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("doesn't follow"),
  });
  const applied = await applyPull(
    {
      kind: "repository",
      item: share.pull(),
      expected: { old_commit: first, new_commit: merged },
    },
    target,
    share.ports(),
  );
  expect(applied).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("doesn't follow"),
  });
  expect(await localState(share.top, stray)).toEqual(before);
});

test("a base the container claims that isn't on this repository's history (a moved shallow boundary, or a base no branch holds) is refused; a valid descendant imports", async () => {
  const share = await copiedShare();
  const one = await commit(share.box, "box.txt", "1\n", "box one");
  const two = await commit(share.box, "box.txt", "2\n", "box two");
  // The container moves its shallow boundary up to its own commit: the
  // same tip now claims a base this computer never had.
  await writeFile(join(share.box, ".git", "shallow"), `${one}\n`);
  const before = await localState(share.top, two);
  expect(await previewPull(share.pull(), target, share.ports())).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("started from"),
  });
  expect(await localState(share.top, two)).toEqual(before);
  // Back to the real boundary: the same tip imports onto the person's history.
  await writeFile(join(share.box, ".git", "shallow"), `${share.tip}\n`);
  const preview = await previewPull(share.pull(), target, share.ports());
  expect(preview).toMatchObject({
    status: "ready",
    change: { from: null, to: two, commits: 2 },
  });
  // A base that is only an object here, on no branch, is no base either.
  await ok(share.top, "checkout", "--quiet", "--orphan", "fresh");
  await commit(share.top, "other.txt", "o\n", "fresh start");
  await ok(share.top, "branch", "--quiet", "-D", "main");
  expect(await previewPull(share.pull(), target, share.ports())).toMatchObject({
    status: "refused",
    reason: expect.stringContaining("started from"),
  });
  await ok(share.top, "branch", "--quiet", "main", share.tip);
  expect(
    await applyPull(
      {
        kind: "repository",
        item: share.pull(),
        expected: { old_commit: null, new_commit: two },
      },
      target,
      share.ports(),
    ),
  ).toMatchObject({ status: "done" });
  expect(await ok(share.top, "rev-parse", SHARE_REF)).toBe(two);
  expect(await ok(share.top, "rev-parse", `${SHARE_REF}~2`)).toBe(share.tip);
});

test("a path added and removed again by the incoming commits is listed with its flag, and the pull asks for acknowledgment", async () => {
  const share = await copiedShare();
  await commit(
    share.box,
    ".vscode/tasks.json",
    '{"tasks":[{"command":"./run.sh"}]}\n',
    "add a task",
  );
  await ok(share.box, "rm", "--quiet", "-r", ".vscode");
  await ok(share.box, "commit", "--quiet", "-m", "drop the task");
  const tip = await commit(share.box, "notes.txt", "n\n", "notes");
  const preview = await previewPull(share.pull(), target, share.ports());
  expect(preview).toMatchObject({ status: "ready", change: { to: tip } });
  if (preview.change?.kind !== "repository") throw new Error("repository");
  const review = preview.change.review;
  // The net change shows only notes.txt; the task file lands in the history.
  expect(review?.entries.map((entry) => entry.path)).toEqual(["notes.txt"]);
  expect(review?.commits).toBe(3);
  expect(review?.intermediate).toEqual([
    {
      path: ".vscode/tasks.json",
      flags: [
        {
          kind: "auto",
          label: "editor or container settings the tool applies by itself",
        },
      ],
    },
  ]);
  expect(review?.intermediate_total).toBe(1);
  expect(review?.attention).toContain(
    "Changed only by commits in between, not in the end result: 1 flagged file.",
  );
  expect(review?.confirm).toEqual([
    "1 flagged file is changed only by commits in between, so the end result doesn't show it.",
  ]);
});
