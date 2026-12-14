import { afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  copySharedFile,
  removeCopies,
  shareType,
  ShareRefusal,
  storedCopy,
  type ShareStore,
} from "./store";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function scratch(maxBytes = 1024) {
  const root = mkdtempSync(join(tmpdir(), "share-store-"));
  roots.push(root);
  const work = join(root, "work");
  mkdirSync(work);
  const store: ShareStore = {
    root: join(root, "uploads"),
    maxBytes,
    retentionMs: 60_000,
    now: () => 1_000_000,
  };
  return { work, store };
}
const refusal = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ShareRefusal);
    return (error as Error).message;
  }
  throw new Error("expected a refusal");
};

test("a named regular file is copied into its own private upload folder", async () => {
  const { work, store } = scratch();
  const source = join(work, "Before vs after.png");
  writeFileSync(source, "picture");
  const copy = await copySharedFile(source, store);
  expect(copy).toMatchObject({
    name: "Before_vs_after.png",
    size: 7,
    type: "image/png",
    kind: "image",
    source,
  });
  expect(copy.id).toMatch(/^share-[0-9a-f]{20}$/);
  expect(dirname(copy.stored)).toStartWith(`${store.root}/upload-`);
  expect(readFileSync(copy.stored, "utf8")).toBe("picture");
  expect(statSync(copy.stored).mode & 0o777).toBe(0o600);
  expect(statSync(store.root).mode & 0o777).toBe(0o700);
  expect(await storedCopy(copy.stored, store.root)).not.toBeNull();
  // The source is never changed.
  expect(readFileSync(source, "utf8")).toBe("picture");
  await removeCopies([copy]);
  expect(await storedCopy(copy.stored, store.root)).toBeNull();
});

test("a missing file, a folder, a symbolic link, a relative path, a pipe and a too-large file are refused plainly", async () => {
  const { work, store } = scratch(8);
  expect(
    await refusal(copySharedFile(join(work, "gone.png"), store)),
  ).toEndWith("no such file");
  expect(await refusal(copySharedFile(work, store))).toContain("is a folder");
  const secret = join(work, "secret.txt");
  writeFileSync(secret, "x");
  const link = join(work, "link.png");
  symlinkSync(secret, link);
  expect(await refusal(copySharedFile(link, store))).toContain("symbolic link");
  expect(await refusal(copySharedFile("shot.png", store))).toContain(
    "not an absolute file path",
  );
  const pipe = join(work, "pipe");
  execFileSync("mkfifo", [pipe]);
  expect(await refusal(copySharedFile(pipe, store))).toContain(
    "not a regular file",
  );
  const big = join(work, "big.bin");
  writeFileSync(big, "123456789");
  expect(await refusal(copySharedFile(big, store))).toContain("too large");
  // Each was refused before anything was copied.
  expect(existsSync(store.root)).toBe(false);
});

test("a stored copy outside the store, or one swapped for a link, is not served", async () => {
  const { work, store } = scratch();
  const source = join(work, "report.pdf");
  writeFileSync(source, "%PDF");
  const copy = await copySharedFile(source, store);
  expect(await storedCopy(source, store.root)).toBeNull();
  expect(
    await storedCopy(
      `${store.root}/upload-x/../../work/report.pdf`,
      store.root,
    ),
  ).toBeNull();
  rmSync(copy.stored);
  symlinkSync(source, copy.stored);
  expect(await storedCopy(copy.stored, store.root)).toBeNull();
});

test("World serves a share by its kind", () => {
  expect(shareType("a.PNG")).toEqual({ type: "image/png", kind: "image" });
  expect(shareType("a.svg")).toEqual({ type: "image/svg+xml", kind: "image" });
  expect(shareType("page.html")).toEqual({
    type: "text/html; charset=utf-8",
    kind: "html",
  });
  expect(shareType("r.pdf")).toEqual({ type: "application/pdf", kind: "pdf" });
  expect(shareType("data.csv")).toEqual({
    type: "text/csv; charset=utf-8",
    kind: "file",
  });
  expect(shareType("tool")).toEqual({
    type: "application/octet-stream",
    kind: "file",
  });
});
