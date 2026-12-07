import { expect, test } from "bun:test";
import { CopyInError } from "./copy-step";
import { pairBoxCopy } from "./pair-box-copy";
import { fakeCopyProcess } from "./testing/copy-process";

const target = { engine: "docker", shareId: "demo" } as const;
const exec = ["docker", "exec", "-u", "box", "herdr-world-share-demo"];
const execIn = ["docker", "exec", "-i", "-u", "box", "herdr-world-share-demo"];

test("every container step is a fixed argv as box, bytes arriving on dd's stdin", async () => {
  const fake = fakeCopyProcess();
  const copy = pairBoxCopy(fake.process, target, () => "id1");
  await copy.requireFree("/workspace/checkout-api", "A folder");
  const remote = await copy.send("/tmp/world/checkout-api.bundle");
  await copy.clone(remote, "main", "/workspace/checkout-api");
  await copy.place(remote, "/workspace/shared/plan.md");
  await copy.remove(remote);
  expect(remote).toBe("/workspace/.herdr-copy-in/id1.part");
  expect(fake.calls.map((call) => call.argv)).toEqual([
    [...exec, "test", "!", "-e", "/workspace/checkout-api"],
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
      "clone",
      "--quiet",
      "--branch",
      "main",
      "--single-branch",
      "--",
      remote,
      "/workspace/checkout-api",
    ],
    [
      ...exec,
      "git",
      "-C",
      "/workspace/checkout-api",
      "remote",
      "remove",
      "origin",
    ],
    [...exec, "mkdir", "-p", "--", "/workspace/shared"],
    [...exec, "ln", "-T", "--", remote, "/workspace/shared/plan.md"],
    [...exec, "rm", "-f", "--", remote],
  ]);
  expect(fake.calls[2]?.options.stdin).toEqual({
    file: "/tmp/world/checkout-api.bundle",
  });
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
