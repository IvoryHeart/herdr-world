/**
 * The tasks file's real write script, run by `sh` against a temporary folder
 * standing in for `/workspace/state/share` (openspec share-world, D2): a
 * stream cut short or a reply that names another file never replaces the
 * file, the lock is released and a complete retry is written.
 */
import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  chmod,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ShareFileError } from "../../../../shared/shareFields";
import {
  emptyShareTasksFile,
  type ShareTasksFile,
  serializeShareTasksFile,
} from "../../../../shared/shareTasks";
import type { ShareHost } from "../state-file";
import { shareTasksFile } from "./file";

let root = "";
let dir = "";
let path = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "share-writer-"));
  dir = join(root, "state");
  const bin = join(root, "bin");
  await Bun.$`mkdir -p ${bin}`.quiet();
  // Where the platform has no flock (macOS), a stand-in that takes no lock.
  if (!Bun.which("flock")) {
    await writeFile(join(bin, "flock"), "#!/bin/sh\nexit 0\n");
    await chmod(join(bin, "flock"), 0o755);
  }
  path = `${bin}:${process.env.PATH ?? ""}`;
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** Runs a script as the container would, in the temporary folder. */
async function sh(script: string, input?: string | Uint8Array<ArrayBuffer>) {
  const child = Bun.spawn(
    ["sh", "-c", script.replaceAll("/workspace/state/share", dir)],
    {
      stdin: input === undefined ? "ignore" : new Blob([input]),
      stdout: "pipe",
      stderr: "ignore",
      env: { PATH: path },
    },
  );
  const stdout = await new Response(child.stdout).text();
  return { code: await child.exited, stdout };
}

/** A real writer; `cut` shortens what reaches its standard input. */
function writer(
  cut: (input: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (input) =>
    input,
): ShareHost {
  return {
    run: (script) => sh(script),
    runInput: (script, input) =>
      sh(script, cut(new TextEncoder().encode(input))),
  };
}

const withTitle = (title: string): ShareTasksFile => ({
  ...emptyShareTasksFile(),
  revision: 1,
  tasks: [
    {
      id: "t-abcd1234",
      title,
      body: "",
      owner: { world: "a1b2c3d4e5f60718", name: "Dev A" },
      helpers: [],
      branch: "share/t-abcd1234",
      worktree: "/workspace/tasks/t-abcd1234",
      revision: 0,
    },
  ],
});

const temporaries = async () =>
  (await readdir(dir)).filter((name) => name.startsWith(".tasks.json."));

async function prior() {
  const box = writer();
  const first = await shareTasksFile.read(box);
  await shareTasksFile.write(box, first.digest, withTitle("Prior"));
  const read = await shareTasksFile.read(box);
  return { read, text: await readFile(join(dir, "tasks.json"), "utf8") };
}

test("EOF right after the header leaves the file, the lock and no temporary", async () => {
  const { read, text } = await prior();
  const next = withTitle("Next");
  const headerOnly = writer((input) => {
    const second = input.indexOf(10, input.indexOf(10) + 1);
    return input.subarray(0, second + 1);
  });
  await expect(
    shareTasksFile.write(headerOnly, read.digest, next),
  ).rejects.toThrow("did not arrive whole");
  expect(await readFile(join(dir, "tasks.json"), "utf8")).toBe(text);
  expect(await temporaries()).toEqual([]);
  // The lock was released: a complete retry is written.
  const retry = await shareTasksFile.write(writer(), read.digest, next);
  expect(retry.status).toBe("written");
  expect((await shareTasksFile.read(writer())).file).toEqual(next);
});

test("EOF inside a multibyte body leaves the file whole", async () => {
  const { read, text } = await prior();
  const next = withTitle("Größe 日本語 タスク");
  const cutInCharacter = writer((input) => {
    // The last byte of the first three-byte character goes missing.
    const at = input.lastIndexOf(0xe6) + 2;
    return input.subarray(0, at);
  });
  await expect(
    shareTasksFile.write(cutInCharacter, read.digest, next),
  ).rejects.toThrow(ShareFileError);
  expect(await readFile(join(dir, "tasks.json"), "utf8")).toBe(text);
  expect(await temporaries()).toEqual([]);
  const retry = await shareTasksFile.write(writer(), read.digest, next);
  expect(retry.status).toBe("written");
  expect((await shareTasksFile.read(writer())).file).toEqual(next);
});

test("a reply naming another digest is not taken as the write", async () => {
  const { read, text } = await prior();
  const lying: ShareHost = {
    run: (script) => sh(script),
    runInput: async () => ({
      code: 0,
      stdout: `written\n${"0".repeat(64)}\n`,
    }),
  };
  await expect(
    shareTasksFile.write(lying, read.digest, withTitle("Next")),
  ).rejects.toThrow("did not confirm");
  expect(await readFile(join(dir, "tasks.json"), "utf8")).toBe(text);
  const retry = await shareTasksFile.write(
    writer(),
    read.digest,
    withTitle("Next"),
  );
  expect(retry).toEqual({
    status: "written",
    digest: (await shareTasksFile.read(writer())).digest!,
  });
  expect(serializeShareTasksFile(withTitle("Next"))).toBe(
    await readFile(join(dir, "tasks.json"), "utf8"),
  );
});
