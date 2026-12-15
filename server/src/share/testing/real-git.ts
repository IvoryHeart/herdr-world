/**
 * Real git on both sides of a share, for push and pull tests that need
 * actual objects (openspec share-world, tasks 2.4 and 2.4a): a repository on
 * this computer (`src/checkout-api` in the test home folder), a share container made
 * of a local folder (`directory-container.ts`), and the ports a copy-in,
 * push or pull takes. Every call is a real git in temporary folders.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CopyInPorts } from "../copy-in";
import { type CopyProcess, spawnCopyProcess } from "../copy-process";
import { directoryContainer, workspaceIn } from "./directory-container";

/** Run real git in `cwd` as a synthetic person; returns trimmed output and the exit code. */
export async function git(cwd: string, ...args: string[]) {
  const result = await spawnCopyProcess(
    [
      "git",
      "-C",
      cwd,
      "-c",
      "user.name=Dev",
      "-c",
      "user.email=dev@example.test",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { timeoutMs: 30_000 },
  );
  return {
    code: result.code,
    text: new TextDecoder().decode(result.stdout).trim(),
    stderr: result.stderr,
  };
}

/** Run real git and return its output; throws when it fails. */
export async function ok(cwd: string, ...args: string[]) {
  const result = await git(cwd, ...args);
  if (result.code !== 0)
    throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.text;
}

/** Write `file`, commit everything with `message`, and return the new commit. */
export async function commit(
  cwd: string,
  file: string,
  text: string,
  message: string,
) {
  await mkdir(join(cwd, file, ".."), { recursive: true });
  await writeFile(join(cwd, file), text);
  await ok(cwd, "add", "-A");
  await ok(cwd, "commit", "--quiet", "-m", message);
  return ok(cwd, "rev-parse", "HEAD");
}

/** The places of one real-git share under `root` (a real path), its container run by `engine`. */
export async function realShare(root: string, engine = "podman") {
  const top = join(root, "home", "src", "checkout-api");
  const temp = join(root, "temp");
  const box = join(workspaceIn(join(root, "container")), "checkout-api");
  await mkdir(top, { recursive: true });
  await mkdir(temp, { recursive: true });
  await mkdir(workspaceIn(join(root, "container")), { recursive: true });
  let counter = 0;
  const ports = (
    wrap: (inner: CopyProcess) => CopyProcess = (inner) => inner,
  ): CopyInPorts => ({
    process: wrap(directoryContainer(join(root, "container"), engine)),
    homeDir: join(root, "home"),
    tempRoot: temp,
    newId: () => `n${++counter}`,
  });
  return { top, temp, box, ports };
}
