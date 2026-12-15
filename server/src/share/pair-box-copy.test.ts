import { expect, test } from "bun:test";
import { CopyInError } from "./copy-step";
import { QUIET_WRITE } from "./git-history";
import { pairBoxCopy } from "./pair-box-copy";
import { fakeCopyProcess } from "./testing/copy-process";

const target = { engine: "docker", shareId: "demo" } as const;
/** Where a repository is made before it gets its name. */
const MADE = "/workspace/.herdr-copy-in/id1.repo";
const exec = [
  "docker",
  "exec",
  "-u",
  "box",
  "herdr-world-share-demo",
  "/usr/local/bin/pair-box-exec",
];
const execIn = [
  "docker",
  "exec",
  "-i",
  "-u",
  "box",
  "herdr-world-share-demo",
  "/usr/local/bin/pair-box-exec",
];

test("every container step is a fixed argv as box, bytes arriving on dd's stdin", async () => {
  const fake = fakeCopyProcess();
  const copy = pairBoxCopy(fake.process, target, () => "id1");
  await copy.requireFree("/workspace/checkout-api", "A folder");
  const remote = await copy.send("/tmp/world/checkout-api.bundle");
  const tip = "a".repeat(40);
  await copy.cloneTip(
    remote,
    { branch: "main", commit: tip },
    "/workspace/checkout-api",
    "A folder",
  );
  await copy.place(remote, "/workspace/shared/plan.md");
  await copy.remove(remote);
  expect(remote).toBe("/workspace/.herdr-copy-in/id1.part");
  expect(fake.calls.map((call) => call.argv)).toEqual([
    [
      ...exec,
      "test",
      "!",
      "-e",
      "/workspace/checkout-api",
      "-a",
      "!",
      "-L",
      "/workspace/checkout-api",
    ],
    [...exec, "mkdir", "-p", "--", "/workspace/.herdr-copy-in"],
    [
      ...execIn,
      "dd",
      "of=/workspace/.herdr-copy-in/id1.part",
      "bs=1M",
      "conv=excl",
      "status=none",
    ],
    [
      ...exec,
      "git",
      "--no-replace-objects",
      "init",
      "--quiet",
      "--template=",
      "--",
      MADE,
    ],
    [
      ...exec,
      "git",
      "--no-replace-objects",
      "-C",
      MADE,
      "symbolic-ref",
      "HEAD",
      "refs/heads/main",
    ],
    [
      ...execIn,
      "dd",
      "of=/workspace/.herdr-copy-in/id1.repo/.git/shallow",
      "conv=excl",
      "status=none",
    ],
    [
      ...exec,
      "git",
      "--no-replace-objects",
      "-C",
      MADE,
      ...QUIET_WRITE,
      "fetch",
      "--quiet",
      "--update-head-ok",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--",
      remote,
      "refs/heads/main:refs/heads/main",
    ],
    [
      ...exec,
      "git",
      "--no-replace-objects",
      "-C",
      MADE,
      ...QUIET_WRITE,
      "reset",
      "--hard",
      "--quiet",
    ],
    [...exec, "mv", "-T", "-n", "--", MADE, "/workspace/checkout-api"],
    [...exec, "test", "!", "-e", MADE],
    [...exec, "mkdir", "-p", "--", "/workspace/shared"],
    [...exec, "ln", "-T", "--", remote, "/workspace/shared/plan.md"],
    [...exec, "rm", "-f", "--", remote],
  ]);
  expect(fake.calls[2]?.options.stdin).toEqual({
    file: "/tmp/world/checkout-api.bundle",
  });
  // The commit is listed as a shallow boundary, so its absent parents are expected.
  expect(fake.calls[5]?.options.stdin).toEqual({ text: `${tip}\n` });
});

test("an existing destination is refused; an engine failure fails with the engine's name only", async () => {
  const exists = fakeCopyProcess(() => ({ code: 1 }));
  const copy = pairBoxCopy(exists.process, target, () => "id1");
  const refused = await copy
    .requireFree("/workspace/shared/plan.md", "A file named plan.md")
    .catch((error: unknown) => error);
  expect(refused).toBeInstanceOf(CopyInError);
  expect(refused).toMatchObject({ status: "refused" });
  const broken = fakeCopyProcess(() => ({
    code: 125,
    stderr: "Error response from daemon: raw detail",
  }));
  const failed = await pairBoxCopy(broken.process, target, () => "id1")
    .send("/tmp/x")
    .catch((error: unknown) => error);
  expect(failed).toMatchObject({
    status: "failed",
    message: "Docker couldn't make a folder.",
  });
});

test("a failed take-in removes the half-made repository and reports the engine's name only", async () => {
  const fake = fakeCopyProcess((argv) =>
    argv.includes("fetch") ? { code: 128, stderr: "fatal: raw detail" } : {},
  );
  const failed = await pairBoxCopy(fake.process, target, () => "id1")
    .cloneTip(
      "/workspace/.herdr-copy-in/id1.part",
      { branch: "main", commit: "a".repeat(40) },
      "/workspace/checkout-api",
      "A folder",
    )
    .catch((error: unknown) => error);
  expect(failed).toMatchObject({
    status: "failed",
    message: "Docker couldn't clone the repository in the container.",
  });
  expect(fake.calls.at(-1)?.argv).toEqual([...exec, "rm", "-rf", "--", MADE]);
});
