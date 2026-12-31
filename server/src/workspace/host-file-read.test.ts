import { afterEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coreTestFiles } from "../host-access/testing/hosts";
import { coreHostShell } from "../host-access/host";
import { PREVIEW_MAX_BYTES } from "./file-constants";
import { readHostFile } from "./host-file-read";

const cleanup: string[] = [];
afterEach(() => {
  for (const root of cleanup.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function host() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-host-read-")));
  cleanup.push(root);
  const checkout = join(root, "checkout");
  mkdirSync(join(checkout, "docs"), { recursive: true });
  const core = coreTestFiles({ HOME: root });
  const methods: string[] = [];
  const shell = coreHostShell({
    hostFiles: (method, params) => {
      methods.push(method);
      return core.hostFiles(method, params);
    },
  });
  const read = (requestedPath: string) =>
    readHostFile({ shell, rootPath: checkout, requestedPath });
  return { root, checkout, shell, read, methods, argvs: core.argvs };
}

test("a text file's content comes from hc's file.read, its facts from argv stat", async () => {
  const h = host();
  writeFileSync(join(h.checkout, "docs/readme.md"), "# Synthetic\n");
  expect(await h.read("docs/readme.md")).toMatchObject({
    root: h.checkout,
    path: "docs/readme.md",
    size: 12,
    truncated: false,
    text: "# Synthetic\n",
  });
  expect(h.methods).toContain("file.read");
  expect(h.argvs.some((argv) => argv[0] === "head")).toBe(false);
  for (const argv of h.argvs) expect(["sh", "bash"]).not.toContain(argv[0]);
});

test("binary and long files read only their first bytes; folders read as folders", async () => {
  const h = host();
  writeFileSync(join(h.checkout, "blob.bin"), Buffer.from([0, 159, 146, 150]));
  expect(await h.read("blob.bin")).toMatchObject({ binary: true, size: 4 });
  writeFileSync(
    join(h.checkout, "long.txt"),
    "x".repeat(PREVIEW_MAX_BYTES + 10),
  );
  expect(await h.read("long.txt")).toMatchObject({
    truncated: true,
    size: PREVIEW_MAX_BYTES + 10,
  });
  expect(h.argvs.filter((argv) => argv[0] === "head")).toHaveLength(2);
  expect(await h.read("docs")).toMatchObject({
    type: "directory",
    path: "docs",
  });
});

test("a link inside the checkout is followed; one leading out, or a missing file, is refused", async () => {
  const h = host();
  writeFileSync(join(h.checkout, "AGENTS.md"), "Shared\n");
  symlinkSync("AGENTS.md", join(h.checkout, "CLAUDE.md"));
  writeFileSync(join(h.root, "private.md"), "Private\n");
  symlinkSync(join(h.root, "private.md"), join(h.checkout, "out.md"));
  expect(await h.read("CLAUDE.md")).toMatchObject({
    path: "AGENTS.md",
    text: "Shared\n",
  });
  await expect(h.read("out.md")).rejects.toThrow("escaped");
  await expect(h.read("missing.md")).rejects.toThrow();
});

test("an absolute path reads without the room folder; a relative one needs it", async () => {
  const h = host();
  mkdirSync(join(h.root, "kept"));
  writeFileSync(join(h.root, "kept/notes.md"), "Still here\n");
  // Gone two levels deep, so neither realpath nor readlink -f resolves it.
  const gone = join(h.root, "moved/away");
  const read = (requestedPath: string) =>
    readHostFile({ shell: h.shell, rootPath: gone, requestedPath });
  expect(await read(join(h.root, "kept/notes.md"))).toMatchObject({
    root: join(h.root, "kept"),
    path: join(h.root, "kept/notes.md"),
    text: "Still here\n",
  });
  await expect(read("docs/readme.md")).rejects.toThrow();
  await expect(read(join(h.root, "kept/missing.md"))).rejects.toThrow();
});
