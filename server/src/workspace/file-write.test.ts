import { afterEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { textFingerprint } from "../../../shared/textFingerprint";
import { coreHostShell } from "../host-access/host";
import { coreTestFiles } from "../host-access/testing/hosts";
import { PREVIEW_MAX_BYTES } from "./file-constants";
import {
  FileChangedError,
  writeHostText,
  writeLocalText,
  type FileWriteRequest,
} from "./file-write";

const cleanup: string[] = [];
afterEach(() => {
  for (const root of cleanup.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function folder() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-file-write-")));
  cleanup.push(root);
  const checkout = join(root, "checkout");
  mkdirSync(join(checkout, "docs"), { recursive: true });
  return { root, checkout };
}

type Writer = (request: FileWriteRequest) => Promise<unknown>;

function coreWriter(root: string, methods?: string[]) {
  const core = coreTestFiles({ HOME: root });
  const called: string[] = [];
  const shell = coreHostShell({
    hostFiles: (method, params) => {
      called.push(method);
      return core.hostFiles(method, params);
    },
    ...(methods ? { hostMethods: () => methods } : {}),
  });
  return {
    write: ((request) => writeHostText(shell, request)) as Writer,
    called,
  };
}

const writers: [string, (root: string) => Writer][] = [
  ["this computer", () => writeLocalText],
  ["a herdr-core host", (root) => coreWriter(root).write],
];

for (const [where, writer] of writers) {
  test(`${where}: a save replaces the text it was edited from`, async () => {
    const { root, checkout } = folder();
    const file = join(checkout, "docs/notes.md");
    writeFileSync(file, "# Notes\n");
    const result = await writer(root)({
      rootPath: checkout,
      path: "docs/notes.md",
      text: "# Notes\n\nMore.\n",
      base: textFingerprint("# Notes\n"),
    });
    expect(readFileSync(file, "utf8")).toBe("# Notes\n\nMore.\n");
    expect(result).toMatchObject({
      path: "docs/notes.md",
      fingerprint: textFingerprint("# Notes\n\nMore.\n"),
    });
  });

  test(`${where}: a file changed since it was opened is never overwritten`, async () => {
    const { root, checkout } = folder();
    const file = join(checkout, "a.txt");
    writeFileSync(file, "agent wrote this\n");
    await expect(
      writer(root)({
        rootPath: checkout,
        path: "a.txt",
        text: "mine\n",
        base: textFingerprint("what I opened\n"),
      }),
    ).rejects.toBeInstanceOf(FileChangedError);
    expect(readFileSync(file, "utf8")).toBe("agent wrote this\n");
  });

  test(`${where}: binary, big and missing files and folders are refused`, async () => {
    const { root, checkout } = folder();
    const save = (path: string, base = textFingerprint("")) =>
      writer(root)({ rootPath: checkout, path, text: "x", base });
    writeFileSync(join(checkout, "blob.bin"), Buffer.from([0, 1, 2]));
    await expect(save("blob.bin")).rejects.toThrow(/Binary/);
    const long = "x".repeat(PREVIEW_MAX_BYTES + 1);
    writeFileSync(join(checkout, "long.txt"), long);
    await expect(save("long.txt", textFingerprint(long))).rejects.toThrow(
      /Big/,
    );
    await expect(save("docs")).rejects.toThrow(/folder/);
    await expect(save("gone.txt")).rejects.toThrow();
    expect(readFileSync(join(checkout, "blob.bin"))).toEqual(
      Buffer.from([0, 1, 2]),
    );
  });

  test(`${where}: a byte order mark the file had is kept`, async () => {
    const { root, checkout } = folder();
    const file = join(checkout, "bom.txt");
    writeFileSync(file, Buffer.from("\ufeffold\r\n", "utf8"));
    await writer(root)({
      rootPath: checkout,
      path: "bom.txt",
      text: "new\r\n",
      base: textFingerprint("old\r\n"),
    });
    expect(readFileSync(file)).toEqual(Buffer.from("\ufeffnew\r\n", "utf8"));
  });

  test(`${where}: a relative path leading out of the room is refused`, async () => {
    const { root, checkout } = folder();
    writeFileSync(join(root, "private.md"), "Private\n");
    symlinkSync(join(root, "private.md"), join(checkout, "out.md"));
    await expect(
      writer(root)({
        rootPath: checkout,
        path: "out.md",
        text: "x",
        base: textFingerprint("Private\n"),
      }),
    ).rejects.toThrow(/escaped/);
    expect(readFileSync(join(root, "private.md"), "utf8")).toBe("Private\n");
  });
}

test("a save needs its text and the base it was edited from", async () => {
  const { checkout } = folder();
  writeFileSync(join(checkout, "a.txt"), "a");
  await expect(
    writeLocalText({ rootPath: checkout, path: "a.txt", text: 1, base: "x" }),
  ).rejects.toThrow(/text/);
  await expect(
    writeLocalText({ rootPath: checkout, path: "a.txt", text: "b", base: "" }),
  ).rejects.toThrow(/base/);
});

test("a herdr-core host whose hc cannot write files refuses before reading", async () => {
  const { root, checkout } = folder();
  writeFileSync(join(checkout, "a.txt"), "a");
  const core = coreWriter(root, ["file.read", "machine.exec"]);
  await expect(
    core.write({
      rootPath: checkout,
      path: "a.txt",
      text: "b",
      base: textFingerprint("a"),
    }),
  ).rejects.toThrow(/update hc/);
  expect(core.called).toEqual([]);
  expect(readFileSync(join(checkout, "a.txt"), "utf8")).toBe("a");
});

test("fingerprints differ for different text and match for the same", () => {
  expect(textFingerprint("a\r\n")).not.toBe(textFingerprint("a\n"));
  expect(textFingerprint("same")).toBe(textFingerprint("same"));
});
