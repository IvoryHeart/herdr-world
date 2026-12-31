import { afterEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { closeFd, openStoredCopy, readFd } from "./opened";
import { SHARE_TEXT_PREVIEW_MAX_BYTES } from "../../../../shared/worldShares";
import {
  copySharedFile,
  removeCopies,
  shareType,
  ShareRefusal,
  writeAll,
  type ShareStore,
} from "./store";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});
function scratch(maxBytes = 1024) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "share-store-")));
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
/** The served copy's bytes, read from the handle World opened, or null. */
async function bodyOf(stored: string, identity: string, root: string) {
  const opened = await openStoredCopy(stored, identity, root);
  if (!opened) return null;
  try {
    const buffer = new Uint8Array(opened.size);
    const read = await readFd(opened.fd, buffer);
    return new TextDecoder().decode(buffer.subarray(0, read));
  } finally {
    await closeFd(opened.fd);
  }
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
  expect(await bodyOf(copy.stored, copy.stored_id, store.root)).toBe("picture");
  // The source is never changed.
  expect(readFileSync(source, "utf8")).toBe("picture");
  await removeCopies([copy]);
  expect(await bodyOf(copy.stored, copy.stored_id, store.root)).toBeNull();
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

test("a symbolic link in any folder of the path is refused, and a plain path is required", async () => {
  const { work, store } = scratch();
  const real = join(work, "real");
  mkdirSync(join(real, "deep"), { recursive: true });
  writeFileSync(join(real, "deep", "shot.png"), "picture");
  symlinkSync(real, join(work, "linked"));
  symlinkSync(join(real, "deep"), join(real, "deep-link"));
  // A link at the first, or a later, folder of the path.
  expect(
    await refusal(copySharedFile(join(work, "linked/deep/shot.png"), store)),
  ).toContain("a folder in this path is a symbolic link");
  expect(
    await refusal(copySharedFile(join(real, "deep-link/shot.png"), store)),
  ).toContain("a folder in this path is a symbolic link");
  expect(
    await refusal(copySharedFile(`${real}/deep/../deep/shot.png`, store)),
  ).toContain("not an absolute file path");
  expect(await refusal(copySharedFile(`${real}/deep/`, store))).toContain(
    "not an absolute file path",
  );
  expect(existsSync(store.root)).toBe(false);
});

test("a folder swapped for a link while the open is paused cannot redirect the copy", async () => {
  const { work, store } = scratch();
  const named = join(work, "named");
  const other = join(work, "other");
  mkdirSync(named);
  mkdirSync(other);
  writeFileSync(join(named, "shot.png"), "named picture");
  writeFileSync(join(other, "shot.png"), "other picture");
  const copy = await copySharedFile(join(named, "shot.png"), {
    ...store,
    paused: async (opened) => {
      if (opened !== named) return;
      // The folder World just opened moves away and a link takes its name.
      renameSync(named, join(work, "moved"));
      symlinkSync(other, named);
    },
  });
  expect(readFileSync(copy.stored, "utf8")).toBe("named picture");
});

test("a file replaced after World opened it leaves the copy bound to the opened file", async () => {
  const { work, store } = scratch();
  const source = join(work, "shot.png");
  writeFileSync(source, "first picture");
  const copy = await copySharedFile(source, {
    ...store,
    paused: async (opened) => {
      if (opened !== source) return;
      renameSync(source, join(work, "old.png"));
      writeFileSync(source, "second picture");
    },
  });
  expect(readFileSync(copy.stored, "utf8")).toBe("first picture");
});

test("only the very copy World made, inside the store and reached without a link, is served", async () => {
  const { work, store } = scratch();
  const source = join(work, "report.pdf");
  writeFileSync(source, "%PDF");
  const copy = await copySharedFile(source, store);
  const { stored, stored_id: id } = copy;
  expect(await bodyOf(stored, id, store.root)).toBe("%PDF");
  // Outside the store, or through `..`.
  expect(await bodyOf(source, id, store.root)).toBeNull();
  expect(
    await bodyOf(
      `${store.root}/upload-x/../../work/report.pdf`,
      id,
      store.root,
    ),
  ).toBeNull();
  // Its folder swapped for a link to a folder holding a file of that name.
  const folder = dirname(stored);
  renameSync(folder, `${folder}-moved`);
  symlinkSync(`${folder}-moved`, folder);
  expect(await bodyOf(stored, id, store.root)).toBeNull();
  rmSync(folder);
  renameSync(`${folder}-moved`, folder);
  expect(await bodyOf(stored, id, store.root)).toBe("%PDF");
  // Another regular file put in its place is not the copy.
  writeFileSync(`${stored}.new`, "other bytes");
  renameSync(`${stored}.new`, stored);
  expect(await bodyOf(stored, id, store.root)).toBeNull();
  // Nor is a link to the source.
  rmSync(stored);
  symlinkSync(source, stored);
  expect(await bodyOf(stored, id, store.root)).toBeNull();
  expect(readdirSync(store.root)).toHaveLength(1);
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
  // An extension that names an object's own property is just unknown.
  for (const name of ["notes.constructor", "x.__proto__", "y.toString"])
    expect(shareType(name)).toEqual({
      type: "application/octet-stream",
      kind: "file",
    });
  // A file World read as UTF-8 text shows as text; Markdown by its name
  // (#1983). Pages, pictures and PDFs keep their own kind.
  expect(shareType("data.csv", true)).toEqual({
    type: "text/plain; charset=utf-8",
    kind: "text",
  });
  expect(shareType("README.markdown", true)).toEqual({
    type: "text/markdown; charset=utf-8",
    kind: "markdown",
  });
  expect(shareType("page.html", true).kind).toBe("html");
  expect(shareType("a.svg", true).kind).toBe("image");
});

test("a file named like an object property is copied by its content: text as text, anything else a download", async () => {
  const { work, store } = scratch();
  const notes = join(work, "notes.constructor");
  writeFileSync(notes, "notes");
  expect(await copySharedFile(notes, store)).toMatchObject({
    name: "notes.constructor",
    size: 5,
    type: "text/plain; charset=utf-8",
    kind: "text",
  });
  const tool = join(work, "x.__proto__");
  writeFileSync(tool, Buffer.from([0x61, 0, 0x62]));
  expect(await copySharedFile(tool, store)).toMatchObject({
    type: "application/octet-stream",
    kind: "file",
  });
});

test("only valid UTF-8 within the preview limit is copied as text (#1983)", async () => {
  const { work, store } = scratch(2 * SHARE_TEXT_PREVIEW_MAX_BYTES);
  const latin = join(work, "latin.txt");
  writeFileSync(latin, Buffer.from([0x63, 0x61, 0x66, 0xe9]));
  expect((await copySharedFile(latin, store)).kind).toBe("file");
  const cut = join(work, "cut.md");
  // A multi-byte character cut short at the end is not text.
  writeFileSync(cut, Buffer.from([0x23, 0x20, 0xe2, 0x82]));
  expect((await copySharedFile(cut, store)).kind).toBe("file");
  const big = join(work, "big.md");
  writeFileSync(big, "a".repeat(SHARE_TEXT_PREVIEW_MAX_BYTES + 1));
  expect((await copySharedFile(big, store)).kind).toBe("file");
  const fits = join(work, "fits.md");
  writeFileSync(fits, `# Café\n${"a".repeat(1000)}`);
  expect((await copySharedFile(fits, store)).kind).toBe("markdown");
});

test("a short write is finished before the next read, and a stalled one refuses", async () => {
  const written: number[] = [];
  const short = {
    async write(buffer: Uint8Array, offset: number, length: number) {
      // A destination that takes at most three bytes at a time.
      const taken = Math.min(3, length);
      written.push(...buffer.subarray(offset, offset + taken));
      return { bytesWritten: taken };
    },
  };
  const bytes = new TextEncoder().encode("eight by");
  await writeAll(short, bytes, bytes.length);
  expect(new TextDecoder().decode(new Uint8Array(written))).toBe("eight by");
  const stalled = {
    write: async () => ({ bytesWritten: 0 }),
  };
  expect(await refusal(writeAll(stalled, bytes, bytes.length))).toContain(
    "could not write",
  );
});

test("a refusal is one line whatever the file's name holds", async () => {
  const { work, store } = scratch();
  const message = await refusal(
    copySharedFile(join(work, "two\nlines.png"), store),
  );
  expect(message).not.toContain("\n");
  expect(message).toContain("two\\nlines.png: no such file");
});
