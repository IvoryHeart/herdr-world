import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  truncate,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CopyInError } from "./copy-step";
import { MAX_COPY_FILE_BYTES, scanFile, stageFile } from "./file-source";

let root = "";
let home = "";
let stage = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "copy-in-file-test-")));
  home = join(root, "home");
  stage = join(root, "stage");
  await mkdir(join(home, ".ssh"), { recursive: true });
  await mkdir(join(home, "notes"));
  await mkdir(stage);
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function refusal(path: string): Promise<string> {
  const error = await stageFile({ path, homeDir: home }, stage).then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!(error instanceof CopyInError) || error.status !== "refused")
    throw new Error(`expected a refusal for ${path}`);
  return error.message;
}

test("a regular file is read once into World's folder, private, by its own name", async () => {
  const path = join(home, "notes", "plan.md");
  await writeFile(path, "# Plan\n");
  const file = await stageFile({ path, homeDir: home }, stage);
  expect(file.name).toBe("plan.md");
  expect(file.staged).toBe(join(stage, "plan.md"));
  expect(await readFile(file.staged, "utf8")).toBe("# Plan\n");
  expect(scanFile(path, file)).toEqual([]);
});

test("links, folders, hidden home folders, oversized files and odd names are refused", async () => {
  const real = join(home, "notes", "real.txt");
  await writeFile(real, "x");
  await symlink(real, join(home, "notes", "link.txt"));
  expect(await refusal(join(home, "notes", "link.txt"))).toContain("is a link");
  expect(await refusal(join(home, "notes"))).toContain("isn't a regular file");
  await writeFile(join(home, ".ssh", "config"), "Host example");
  expect(await refusal(join(home, ".ssh", "config"))).toContain(
    "hidden folders",
  );
  // A folder link on the way into a hidden folder is caught by the real path.
  await symlink(join(home, ".ssh"), join(home, "keys"));
  expect(await refusal(join(home, "keys", "config"))).toContain(
    "hidden folders",
  );
  const big = join(home, "notes", "big.bin");
  await writeFile(big, "");
  await truncate(big, MAX_COPY_FILE_BYTES + 1);
  expect(await refusal(big)).toContain("larger than 16 MB");
  await writeFile(join(home, "notes", "my notes.txt"), "x");
  expect(await refusal(join(home, "notes", "my notes.txt"))).toContain(
    "must be plain",
  );
  expect(await refusal("notes/real.txt")).toContain("full path");
  expect(await refusal(join(home, "notes", "gone.txt"))).toContain(
    "doesn't exist",
  );
});

test("the scan reads text and binary content and names path and kind", async () => {
  const path = join(home, "notes", "dump.bin");
  const key = ["-----BEGIN ", "RSA PRIVATE", " KEY-----"].join("");
  await writeFile(
    path,
    Buffer.concat([Buffer.from([0, 0, 1]), Buffer.from(key)]),
  );
  const file = await stageFile({ path, homeDir: home }, stage);
  expect(scanFile(path, file)).toEqual([`${path}: private key`]);
});

test("a compressed archive is a finding of its own kind; a PNG-like binary passes", async () => {
  const zip = join(home, "notes", "backup.zip");
  await writeFile(
    zip,
    Buffer.concat([Buffer.from("PK\u0003\u0004"), Buffer.alloc(30)]),
  );
  const png = join(home, "notes", "logo.png");
  await writeFile(png, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 4]));
  expect(
    scanFile(zip, await stageFile({ path: zip, homeDir: home }, stage)),
  ).toEqual([`${zip}: compressed archive World can't look inside`]);
  expect(
    scanFile(png, await stageFile({ path: png, homeDir: home }, stage)),
  ).toEqual([]);
});

test("a named pipe with no writer is refused at once, without waiting for one, and a normal file still stages", async () => {
  const pipe = join(home, "notes", "feed");
  const made = Bun.spawnSync(["mkfifo", pipe]);
  expect(made.exitCode).toBe(0);
  // Opening a pipe for reading would wait for a writer; nothing ever
  // writes here, so this finishes only because the open doesn't wait.
  expect(await refusal(pipe)).toBe(`${pipe} isn't a regular file.`);
  expect(await readdir(stage)).toEqual([]);
  const plan = join(home, "notes", "plan.md");
  await writeFile(plan, "# Plan\n");
  const file = await stageFile({ path: plan, homeDir: home }, stage);
  expect(await readFile(file.staged, "utf8")).toBe("# Plan\n");
}, 5000);

test("the file checked by its real path must be the one that is open: a folder swapped in between is refused and nothing is staged", async () => {
  const notes = join(home, "notes");
  await writeFile(join(notes, "plan.md"), "mine\n");
  const other = join(home, "other");
  await mkdir(other);
  await writeFile(join(other, "plan.md"), "another\n");
  const path = join(notes, "plan.md");
  const error = await stageFile(
    {
      path,
      homeDir: home,
      afterOpen: async () => {
        await rename(notes, join(home, "away"));
        await rename(other, notes);
      },
    },
    stage,
  ).then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(CopyInError);
  expect((error as CopyInError).message).toBe(
    `${path} changed while World read it; try again.`,
  );
  expect(await readdir(stage)).toEqual([]);
});

test("a RAR archive is refused like the other archives", async () => {
  const rar = join(home, "notes", "config.rar");
  await writeFile(
    rar,
    Buffer.concat([
      Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00]),
      Buffer.alloc(30, 4),
    ]),
  );
  expect(
    scanFile(rar, await stageFile({ path: rar, homeDir: home }, stage)),
  ).toEqual([`${rar}: compressed archive World can't look inside`]);
});
