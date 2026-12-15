import { expect, test } from "bun:test";
import {
  pairBoxUpdate,
  READ_SCRIPT,
  REPLACE_SCRIPT,
  SHARED_FILES_LOCK,
} from "./pair-box-update";
import { fakeCopyProcess, insideCommand } from "./testing/copy-process";

const target = { engine: "docker", shareId: "demo" } as const;

test("a shared file past the size limit is refused, in one step that reads nothing", async () => {
  const fake = fakeCopyProcess(() => ({ code: 6 }));
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  await expect(
    update.readFile("/workspace/shared", "big.bin"),
  ).rejects.toMatchObject({
    status: "refused",
    message:
      "/workspace/shared/big.bin is larger than 16 MB; World moves files up to that size.",
  });
  expect(fake.calls).toHaveLength(1);
});

test("the shared file is read inside the pinned folder by its name, never through a link, with its output bounded", async () => {
  const fake = fakeCopyProcess(() => ({}));
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  expect(await update.readFile("/workspace/shared", "empty.txt")).toEqual({
    bytes: new Uint8Array(),
  });
  const [read] = fake.calls;
  expect(insideCommand(read?.argv ?? [])).toEqual([
    "sh",
    "-c",
    READ_SCRIPT,
    "sh",
    "/workspace/shared",
    "empty.txt",
    `${16 * 1024 * 1024}`,
  ]);
  expect(read?.options.maxOutputBytes).toBe(16 * 1024 * 1024);
  expect(READ_SCRIPT).toContain('cd -P -- "$1"');
  expect(READ_SCRIPT).toContain('[ "$(pwd -P)" = "$1" ]');
  expect(READ_SCRIPT).toContain("iflag=nofollow,nonblock");
});

test.each([
  [3, "isn't a plain folder"],
  [5, "isn't a regular file in the container"],
] as const)(
  "a read that ends %i (a swapped folder, or a link or special file) is refused and reads nothing",
  async (code, words) => {
    const fake = fakeCopyProcess(() => ({ code, stdout: "never shown" }));
    const update = pairBoxUpdate(fake.process, target, () => "n1");
    const read = update.readFile("/workspace/shared", "a.txt");
    await expect(read).rejects.toMatchObject({ status: "refused" });
    await expect(read).rejects.toThrow(words);
  },
);

test("nothing named so in the shared folder reads as absent", async () => {
  const fake = fakeCopyProcess(() => ({ code: 4 }));
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  expect(await update.readFile("/workspace/shared", "a.txt")).toBeNull();
});

test("a replace compares and renames in one step under World's lock, and says which way it went", async () => {
  const answers = [0, 7, 10, 3];
  const fake = fakeCopyProcess(() => ({ code: answers.shift() ?? 0 }));
  const update = pairBoxUpdate(fake.process, target, () => "n1");
  const input = {
    staged: "/workspace/.herdr-copy-in/n1.part",
    dir: "/workspace/shared",
    name: "plan.md",
    expected: "a".repeat(64),
    keep: "plan.md.replaced-n2",
  };
  expect(await update.replaceFile(input)).toBe("replaced");
  expect(insideCommand(fake.calls[0]?.argv ?? [])).toEqual([
    "sh",
    "-c",
    REPLACE_SCRIPT,
    "sh",
    "/workspace/shared",
    "plan.md",
    "/workspace/.herdr-copy-in/n1.part",
    "a".repeat(64),
    "plan.md.replaced-n2",
    SHARED_FILES_LOCK,
  ]);
  expect(await update.replaceFile(input)).toBe("conflict");
  expect(await update.replaceFile(input)).toBe("kept");
  await expect(update.replaceFile(input)).rejects.toMatchObject({
    status: "refused",
  });
  expect(REPLACE_SCRIPT).toContain("flock -w 30 9");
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
    update.readFile("/workspace/shared", "a.txt"),
  ).rejects.toMatchObject({
    status: "failed",
    message: "Docker couldn't read the shared file.",
  });
});
