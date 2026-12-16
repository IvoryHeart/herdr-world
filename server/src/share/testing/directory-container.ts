/**
 * A share container made of a local folder, for tests that run real git on
 * both sides of a copy-in, push and pull (openspec share-world, tasks 2.4 and
 * 2.4a). Every `<engine> exec ... <command>` the share code builds runs
 * as the same command on this computer with `/workspace` pointing into the
 * folder; `dd`, `stat`, `ln -T`, `mv -T` and the shared-file read and
 * replace scripts (GNU options and `flock`, which this platform may lack)
 * are done here the way the scripts do them, everything else (the other
 * scripts included) is the real program. Anything that is not an engine
 * call runs unchanged.
 */
import { createHash } from "node:crypto";
import {
  link,
  lstat,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { type CopyProcess, spawnCopyProcess } from "../copy-process";
import { READ_SCRIPT, REPLACE_SCRIPT } from "../pair-box-update";

/** The locks the replace script takes, by lock file, as `flock` would. */
const locks = new Map<string, Promise<unknown>>();

async function underLock<T>(file: string, work: () => Promise<T>): Promise<T> {
  const before = locks.get(file) ?? Promise.resolve();
  const turn = before.then(work, work);
  locks.set(
    file,
    turn.catch(() => {}),
  );
  return turn;
}

const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

/** What is at `path` without following a link, or null. */
const lstatOrNull = (path: string) => lstat(path).catch(() => null);

/** `READ_SCRIPT` with its arguments `dir name max`. */
async function readScript([dir = "", name = "", max = "0"]: string[]) {
  if ((await realpath(dir).catch(() => null)) !== dir) return { code: 3 };
  const info = await lstatOrNull(join(dir, name));
  if (!info) return { code: 4 };
  if (!info.isFile()) return { code: 5 };
  if (info.size > Number(max)) return { code: 6 };
  return { code: 0, bytes: await readFile(join(dir, name)) };
}

/** `REPLACE_SCRIPT` with its arguments `dir name staged expected keep lock`. */
async function replaceScript([
  dir = "",
  name = "",
  staged = "",
  expected = "",
  keep = "",
  lockFile = "",
]: string[]) {
  if ((await realpath(dir).catch(() => null)) !== dir) return { code: 3 };
  return underLock(lockFile, async () => {
    const path = join(dir, name);
    const info = await lstatOrNull(path);
    if (!info?.isFile()) return { code: 7 };
    if (sha256(await readFile(path)) !== expected) return { code: 7 };
    const kept = join(dir, keep);
    await link(path, kept);
    try {
      await rename(staged, path);
    } catch {
      await rm(kept, { force: true });
      return { code: 8 };
    }
    if (sha256(await readFile(kept)) === expected) {
      await rm(kept, { force: true });
      return { code: 0 };
    }
    return { code: 10 };
  });
}

const WORKSPACE = "/workspace";

/** The folder `/workspace` is in a directory container rooted at `root`. */
export const workspaceIn = (root: string) => join(root, "workspace");

export function directoryContainer(root: string, engine: string): CopyProcess {
  const inside = (text: string) =>
    text.replaceAll(WORKSPACE, workspaceIn(root));
  const done = (code: number, text = "") => ({
    code,
    stdout: new TextEncoder().encode(text),
    stderr: "",
  });
  return async (argv, options) => {
    if (argv[0] !== engine) return spawnCopyProcess(argv, options);
    const at = argv.indexOf("box");
    // After the container, the image's privilege check, then the command.
    const command = argv.slice(at + 3).map(inside);
    if (command[0] === "sh" && command[2] === READ_SCRIPT) {
      const read = await readScript(command.slice(4));
      return {
        code: read.code,
        stdout: read.bytes ?? new Uint8Array(),
        stderr: "",
      };
    }
    if (command[0] === "sh" && command[2] === REPLACE_SCRIPT)
      return done((await replaceScript(command.slice(4))).code);
    if (command[0] === "stat") {
      const info = await stat(command.at(-1) ?? "").catch(() => null);
      if (!info) return done(1);
      return done(
        0,
        `${info.isDirectory() ? "directory" : "regular file"}:${info.size}\n`,
      );
    }
    if (command[0] === "dd" && command[1]?.startsWith("of=")) {
      const bytes = !options.stdin
        ? new Uint8Array()
        : "text" in options.stdin
          ? new TextEncoder().encode(options.stdin.text)
          : await Bun.file(options.stdin.file).bytes();
      await writeFile(command[1].slice(3), bytes, { flag: "wx" });
      return done(0);
    }
    if (command[0] === "dd" && command[1]?.startsWith("if="))
      return done(0, await Bun.file(command[1].slice(3)).text());
    // GNU's `-T` (never into a folder of that name) as this platform does it.
    if (command[0] === "ln" && command.includes("-T")) {
      const [from = "", to = ""] = command.slice(-2);
      return link(from, to).then(
        () => done(0),
        () => done(1),
      );
    }
    if (command[0] === "mv" && command.includes("-T")) {
      const [from = "", to = ""] = command.slice(-2);
      const taken = await lstat(to).catch(() => null);
      // GNU's `-n` leaves both where they are and, before 9.2, still exits 0.
      if (command.includes("-n") && taken) return done(0);
      return rename(from, to).then(
        () => done(0),
        () => done(1),
      );
    }
    const result = await spawnCopyProcess(command, options);
    // Git names worktrees by where they really are; the container says /workspace.
    return command.includes("worktree") && command.includes("list")
      ? done(
          result.code,
          new TextDecoder()
            .decode(result.stdout)
            .replaceAll(workspaceIn(root), WORKSPACE),
        )
      : result;
  };
}
