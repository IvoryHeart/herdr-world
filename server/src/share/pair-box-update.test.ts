import { expect, test } from "bun:test";
import { pairBoxUpdate } from "./pair-box-update";
import { fakeCopyProcess, insideCommand } from "./testing/copy-process";

const target = { engine: "docker", shareId: "demo" } as const;

test("a shared file past the size limit is refused before it is read", async () => {
  const fake = fakeCopyProcess(() => ({
    stdout: `regular file:${64 * 1024 * 1024}\n`,
  }));
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  await expect(
    update.readFile("/workspace/shared/big.bin"),
  ).rejects.toMatchObject({
    status: "refused",
  });
  expect(fake.calls.map((call) => insideCommand(call.argv)[0])).toEqual([
    "stat",
  ]);
});

test("the shared file is read without following a link, with its output bounded", async () => {
  const fake = fakeCopyProcess((argv) =>
    insideCommand(argv)[0] === "stat"
      ? { stdout: "regular empty file:0\n" }
      : {},
  );
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  expect(await update.readFile("/workspace/shared/empty.txt")).toEqual({
    bytes: new Uint8Array(),
  });
  const read = fake.calls[1];
  expect(insideCommand(read?.argv ?? [])).toEqual([
    "dd",
    "if=/workspace/shared/empty.txt",
    "iflag=nofollow",
    "bs=1M",
    "status=none",
  ]);
  expect(read?.options.maxOutputBytes).toBe(16 * 1024 * 1024);
});

test("a bundle too large to stream out is refused and still removed from the container", async () => {
  const fake = fakeCopyProcess((argv) =>
    insideCommand(argv)[0] === "stat"
      ? { stdout: `regular file:${600 * 1024 * 1024}\n` }
      : {},
  );
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  const run = await update.repository("/workspace/api", "api");
  await expect(
    update.bundleOut(run, {
      branch: "main",
      since: null,
      localFile: "/tmp/never",
    }),
  ).rejects.toMatchObject({ status: "refused" });
  const inside = fake.calls.map((call) => insideCommand(call.argv)[0]);
  expect(inside).not.toContain("cat");
  expect(insideCommand(fake.calls.at(-1)?.argv ?? [])).toEqual([
    "rm",
    "-f",
    "--",
    "/workspace/.herdr-copy-in/n1.bundle",
  ]);
});

test("an engine failure while reading names only the engine", async () => {
  const fake = fakeCopyProcess(() => ({
    code: 125,
    stderr: "daemon raw detail",
  }));
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  await expect(
    update.readFile("/workspace/shared/a.txt"),
  ).rejects.toMatchObject({
    status: "failed",
    message: "Docker couldn't look in the container.",
  });
});
