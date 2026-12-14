import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
} from "node:fs";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pinFolder } from "./pinned-folder";

let root = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "pinned-folder-test-")));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const identity = (path: string) => {
  const info = statSync(path, { bigint: true });
  return { dev: info.dev, ino: info.ino };
};

test("a new file is created in the pinned folder with a plain create's mode, and never replaces one", () => {
  const folder = join(root, "a");
  mkdirSync(folder);
  const pinned = pinFolder(folder, identity(folder));
  expect(pinned?.createNew("n.txt", new TextEncoder().encode("hi"))).toBe(
    "same",
  );
  expect(readFileSync(join(folder, "n.txt"), "utf8")).toBe("hi");
  expect(statSync(join(folder, "n.txt")).mode & 0o777).toBe(
    0o666 & ~process.umask(),
  );
  expect(() => pinned?.createNew("n.txt", new Uint8Array())).toThrow(/EEXIST/);
  expect(readFileSync(join(folder, "n.txt"), "utf8")).toBe("hi");
  pinned?.close();
});

test("a folder that is not the one the check saw is not pinned, and one replaced after pinning is not written", () => {
  const folder = join(root, "a");
  mkdirSync(folder);
  const other = join(root, "b");
  mkdirSync(other);
  expect(pinFolder(folder, identity(other))).toBeNull();
  const pinned = pinFolder(folder, identity(folder));
  renameSync(folder, join(root, "a-moved"));
  mkdirSync(folder);
  expect(pinned?.createNew("n.txt", new Uint8Array([1]))).toBe("changed");
  expect(readdirSync(folder)).toEqual([]);
  expect(readdirSync(join(root, "a-moved"))).toEqual([]);
  pinned?.close();
});
