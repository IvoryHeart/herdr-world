/**
 * Files' preview of one file or folder on a herdr-core host, through hc
 * (towns-per-host task 1.4): `realpath` and `stat` by argv `machine.exec`,
 * a text file's content by `file.read`, and only a binary or long file's
 * first bytes by `head -c`. Never SSH, never a shell line.
 */
import { posix } from "node:path";
import { unixReach, NOT_TEXT, type HostShell } from "../host-access/host";
import { kindOfMode, statArgv } from "../host-access/stat";
import { PREVIEW_TIMEOUT_MS } from "./file-constants";
import { decodePreviewBuffer, previewLimitForPath } from "./preview";
import type { FilePreviewResult } from "./file-types";
import { readBytes } from "./remote-files";

/** One path's `stat` fields; its name, last, may hold anything. */
function statOne(stdout: Buffer) {
  const [mode, , size, modified] = stdout.toString("utf8").split(" ");
  return {
    kind: kindOfMode(Number.parseInt(mode ?? "", 16)),
    size: Number(size) || 0,
    mtime_ms: (Number(modified) || 0) * 1000,
  };
}

const failure = (result: { code: number; stderr: string }, what: string) =>
  new Error(
    (result.stderr || `${what} exited ${result.code}`).trim().slice(0, 1000),
  );

export async function readHostFile({
  shell,
  rootPath,
  requestedPath,
}: {
  shell: HostShell;
  rootPath: string;
  requestedPath: string;
}): Promise<FilePreviewResult> {
  const reach = await unixReach(shell);
  const exec = (argv: string[]) => shell.exec(argv, PREVIEW_TIMEOUT_MS);
  const real = async (path: string) => {
    const result = await exec([...reach.realpath, "--", path]);
    if (result.code !== 0) throw failure(result, "realpath");
    return result.stdout.toString("utf8").replace(/\n$/, "");
  };
  const absolute = requestedPath.startsWith("/");
  // An absolute path is read on its own: the room's folder may have moved or
  // gone without touching the file (#1988).
  const roomRoot = await real(rootPath).catch((error: unknown) => {
    if (absolute) return null;
    throw error;
  });
  const target = await real(
    absolute ? requestedPath : posix.join(roomRoot!, requestedPath),
  );
  const root = roomRoot ?? posix.dirname(target);
  if (!absolute && target !== root && !target.startsWith(`${root}/`))
    throw new Error("path escaped the workspace checkout");
  const path = absolute ? target : target.slice(root.length + 1);
  const stat = await exec(statArgv(reach.stat, [target]));
  if (stat.code !== 0) throw failure(stat, "stat");
  const info = statOne(stat.stdout);
  if (info.kind === "directory")
    return {
      root,
      path,
      type: "directory",
      size: 0,
      mtime_ms: info.mtime_ms,
      truncated: false,
      text: null,
      binary: false,
    };
  if (info.kind !== "file")
    throw new Error("only regular files can be previewed");
  const limit = previewLimitForPath(path, info.size);
  let bytes: Buffer | null = null;
  if (info.size <= limit && shell.readText) {
    const text = await shell.readText(target, PREVIEW_TIMEOUT_MS);
    if (text === null) throw new Error(`No such file: ${target}`);
    // A text that is not the whole file (hc dropped a byte order mark, or
    // the file changed since stat) is read again as bytes below.
    if (text !== NOT_TEXT) {
      const read = Buffer.from(text, "utf8");
      if (read.length === info.size) bytes = read;
    }
  }
  if (!bytes) {
    if (shell.route === "command")
      bytes = await readBytes(shell, target, limit + 1, PREVIEW_TIMEOUT_MS);
    else {
      const head = await exec(["head", "-c", String(limit + 1), "--", target]);
      if (head.code !== 0) throw failure(head, "head");
      bytes = head.stdout;
    }
  }
  const truncated =
    info.size > limit || bytes.length > limit || bytes.length < info.size;
  return {
    root,
    path,
    size: info.size,
    mtime_ms: info.mtime_ms,
    truncated,
    ...decodePreviewBuffer(
      truncated ? bytes.subarray(0, limit) : bytes,
      truncated,
      path,
    ),
  };
}
