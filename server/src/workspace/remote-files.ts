import { posix } from "node:path";
import { hostFacts } from "../host-access/facts";
import { readHostFile } from "./host-file-read";
import { parseOd } from "../host-access/stat";
import { fileDownloadRange, type FileDownloadOptions } from "./file-download";
import { sshCommandArgv, sshReadCommandArgv } from "../terminal/ssh-command";
import {
  DELETE_TIMEOUT_MS,
  DOWNLOAD_TIMEOUT_MS,
  LIST_LIMIT,
  LIST_TIMEOUT_MS,
  UPLOAD_TIMEOUT_MS,
} from "./file-constants";
import { entrySort, relativeExplorerPath } from "./file-paths";
import type {
  FileDeleteResult,
  FileDownloadResult,
  FileExplorerEntry,
  FileListResult,
  FilePreviewResult,
  FileUploadResult,
  RunProcessWithCodeTimeout,
  RunProcessWithInputTimeout,
} from "./file-types";
import { decodePreviewBuffer, previewLimitForPath } from "./preview";
import { randomBytes } from "node:crypto";
import {
  commandHostShell,
  unixReach,
  type HostShell,
} from "../host-access/host";
import { kindOfMode, statArgv } from "../host-access/stat";

/** @internal */
export function parseRemoteFileList(
  stdout: string,
  relativePath: string,
): FileListResult {
  let root = "";
  const entries: FileExplorerEntry[] = [];
  let truncated = false;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line) continue;
    const [kind, ...rest] = line.split("\t");
    if (kind === "ROOT") {
      root = Buffer.from(rest[0] ?? "", "base64").toString("utf8");
      continue;
    }
    if (kind === "TRUNCATED") {
      truncated = true;
      continue;
    }
    if (kind !== "ENTRY") continue;
    const [type, rawSize, rawMtime, rawName] = rest;
    const name = Buffer.from(rawName ?? "", "base64").toString("utf8");
    if (!name) continue;
    entries.push({
      name,
      path: relativeExplorerPath(relativePath, name),
      type: type === "directory" || type === "symlink" ? type : "file",
      size: Number(rawSize) || 0,
      mtime_ms: (Number(rawMtime) || 0) * 1000,
      hidden: name.startsWith("."),
    });
  }
  entries.sort(entrySort);
  return { root, path: relativePath, entries, truncated };
}

/** @internal */
export function parseRemoteFileResolutions(stdout: string) {
  const paths: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const [kind, rawPath] = line.split("\t");
    if (kind !== "FILE" || !rawPath) continue;
    const path = Buffer.from(rawPath, "base64").toString("utf8");
    if (path) paths.push(path);
  }
  return paths;
}

export async function listRemoteFiles(args: {
  host: string;
  rootPath: string;
  relativePath: string;
  showHidden: boolean;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  shQuote: (value: string) => string;
  shell?: HostShell;
}): Promise<FileListResult> {
  const shell =
    args.shell ?? remoteFileShell(args.host, args.runProcessWithCodeTimeout);
  const facts = hostFacts(shell, LIST_TIMEOUT_MS);
  const root = await requireReal(facts, args.rootPath);
  const target = await requireReal(facts, posix.join(root, args.relativePath));
  inside(root, target);
  const found = await facts.list(
    target,
    ["-mindepth", "1", "-maxdepth", "1"],
    100_000,
  );
  const entries = [...found]
    .flatMap(([file, info]): FileExplorerEntry[] => {
      const name = posix.basename(file);
      if (!args.showHidden && name.startsWith(".")) return [];
      return [
        {
          name,
          path: relativeExplorerPath(args.relativePath, name),
          type:
            info.kind === "directory"
              ? "directory"
              : info.kind === "link"
                ? "symlink"
                : "file",
          size: info.size,
          mtime_ms: info.modifiedMs,
          hidden: name.startsWith("."),
        },
      ];
    })
    .sort(entrySort);
  return {
    root,
    path: args.relativePath,
    entries: entries.slice(0, LIST_LIMIT),
    truncated: entries.length > LIST_LIMIT,
  };
}

export async function resolveRemoteFilePaths(args: {
  host: string;
  rootPath: string;
  requestedPaths: string[];
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  shQuote: (value: string) => string;
  shell?: HostShell;
}) {
  const facts = hostFacts(
    args.shell ?? remoteFileShell(args.host, args.runProcessWithCodeTimeout),
  );
  const root = await requireReal(facts, args.rootPath);
  const matches: string[] = [];
  for (const asked of args.requestedPaths) {
    const target = await facts.real(
      posix.isAbsolute(asked) ? asked : posix.join(root, asked),
    );
    if (!target || (!posix.isAbsolute(asked) && !isInside(root, target)))
      continue;
    const info = (await facts.stat([target])).get(target);
    if (info?.kind === "file" || info?.kind === "directory")
      matches.push(asked);
  }
  return matches;
}

/** @internal */
export function parseRemoteFilePreview(
  stdout: string,
  requestedPath: string,
): FilePreviewResult {
  const lines = stdout.split(/\r?\n/);
  const meta = lines.shift() ?? "";
  const [kind, rawRoot, rawSize, rawMtime, rawRelative, rawType] =
    meta.split("\t");
  if (kind !== "META") {
    throw new Error(
      (stdout || "invalid file preview response").trim().slice(0, 1000),
    );
  }
  const root = Buffer.from(rawRoot ?? "", "base64").toString("utf8");
  const relativePath = rawRelative
    ? Buffer.from(rawRelative, "base64").toString("utf8")
    : requestedPath.replace(/^\/+/, "");
  if (rawType === "directory") {
    return {
      root,
      path: relativePath,
      type: "directory",
      size: 0,
      mtime_ms: (Number(rawMtime) || 0) * 1000,
      truncated: false,
      text: null,
      binary: false,
    };
  }
  const base64 = lines.join("");
  const raw = Buffer.from(base64, "base64");
  const size = Number(rawSize) || raw.length;
  const previewLimit = previewLimitForPath(relativePath, size);
  const truncated =
    size > previewLimit || raw.length > previewLimit || raw.length < size;
  const bytes = truncated ? raw.subarray(0, previewLimit) : raw;
  const decoded = decodePreviewBuffer(bytes, truncated, relativePath);
  return {
    root,
    path: relativePath,
    size,
    mtime_ms: (Number(rawMtime) || 0) * 1000,
    truncated,
    ...decoded,
  };
}

export async function readRemoteFile(args: {
  host: string;
  rootPath: string;
  requestedPath: string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  shQuote: (value: string) => string;
  shell?: HostShell;
}) {
  return readHostFile({
    shell:
      args.shell ?? remoteFileShell(args.host, args.runProcessWithCodeTimeout),
    rootPath: args.rootPath,
    requestedPath: args.requestedPath,
  });
}

/** @internal */
export function parseRemoteFileDownload(stdout: string, requestedPath: string) {
  const lines = stdout.split(/\r?\n/);
  const meta = lines.shift() ?? "";
  const [kind, rawSize, rawRelative, rawName, rawContentType] =
    meta.split("\t");
  if (kind !== "META") {
    throw new Error(
      (stdout || "invalid file download response").trim().slice(0, 1000),
    );
  }
  const path = rawRelative
    ? Buffer.from(rawRelative, "base64").toString("utf8")
    : requestedPath.replace(/^\/+/, "");
  const filename = rawName
    ? Buffer.from(rawName, "base64").toString("utf8")
    : path.split("/").filter(Boolean).pop() || "download";
  const contentType = rawContentType
    ? Buffer.from(rawContentType, "base64").toString("utf8")
    : "application/octet-stream";
  const body = Buffer.from(lines.join(""), "base64");
  return {
    filename,
    path,
    size: Number(rawSize) || body.length,
    body,
    contentType,
  };
}

export async function downloadRemoteFile(args: {
  host: string;
  rootPath: string;
  requestedPath: string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  shQuote: (value: string) => string;
  shell?: HostShell;
  options?: FileDownloadOptions;
}): Promise<FileDownloadResult> {
  const shell =
    args.shell ?? remoteFileShell(args.host, args.runProcessWithCodeTimeout);
  const facts = hostFacts(shell, DOWNLOAD_TIMEOUT_MS);
  const root = await requireReal(facts, args.rootPath);
  const target = await requireReal(
    facts,
    posix.isAbsolute(args.requestedPath)
      ? args.requestedPath
      : posix.join(root, args.requestedPath),
  );
  if (!posix.isAbsolute(args.requestedPath)) inside(root, target);
  const info = (await facts.stat([target])).get(target);
  if (!info || (info.kind !== "file" && info.kind !== "directory"))
    throw new Error("only regular files and directories can be downloaded");
  const path = posix.isAbsolute(args.requestedPath)
    ? target
    : posix.relative(root, target);
  const filename = posix.basename(target);
  if (info.kind === "directory") {
    // tar writes a transient private copy; its bytes are transferred with one
    // standard command and it is removed even when the transfer fails.
    const temp = await must(shell, ["mktemp"], DOWNLOAD_TIMEOUT_MS);
    const archive = temp.toString("utf8").trim();
    try {
      await must(
        shell,
        [
          "env",
          "COPYFILE_DISABLE=1",
          "tar",
          "-czf",
          archive,
          "-C",
          posix.dirname(target),
          "--",
          filename,
        ],
        DOWNLOAD_TIMEOUT_MS,
      );
      const body = await readBytes(
        shell,
        archive,
        undefined,
        DOWNLOAD_TIMEOUT_MS,
      );
      return {
        filename: `${filename}.tar.gz`,
        path,
        size: body.length,
        body: Uint8Array.from(body),
        contentType: "application/gzip",
      };
    } finally {
      await shell.exec(["rm", "-f", "--", archive], DOWNLOAD_TIMEOUT_MS);
    }
  }
  const range = fileDownloadRange(path, info.size, args.options ?? {});
  const start = range?.start ?? 0;
  const end = range ? range.end + 1 : info.size;
  const body = await readBytes(
    shell,
    target,
    end - start,
    DOWNLOAD_TIMEOUT_MS,
    start,
  );
  const after = (await facts.stat([target])).get(target);
  if (after?.signature !== info.signature || body.length !== end - start)
    throw new Error("File changed during download");
  return {
    filename,
    path,
    size: body.length,
    body: Uint8Array.from(body),
    contentType: "application/octet-stream",
    ...(args.options?.range || args.options?.inline
      ? { acceptRanges: true }
      : {}),
    ...(range
      ? { contentRange: `bytes ${start}-${end - 1}/${info.size}` }
      : {}),
  };
}

/** @internal */
export function parseRemoteFileUpload(stdout: string): FileUploadResult {
  const [kind, rawPath, rawSize, rawOverwritten] = stdout.trim().split("\t");
  if (kind !== "META") {
    throw new Error(
      (stdout || "invalid file upload response").trim().slice(0, 1000),
    );
  }
  return {
    path: rawPath ? Buffer.from(rawPath, "base64").toString("utf8") : "",
    size: Number(rawSize) || 0,
    overwritten: rawOverwritten === "1",
  };
}

/** An SSH host's shell that can send a file's bytes on standard input. */
export function sshWriteShell(
  host: string,
  run: RunProcessWithInputTimeout,
  purpose = "files.upload",
) {
  return commandHostShell({
    windows: false,
    run: (line, timeoutMs, input, readOnly) =>
      run(
        (readOnly ? sshReadCommandArgv : sshCommandArgv)(
          host,
          line,
          [],
          purpose,
        ),
        input ?? "",
        timeoutMs,
      ),
  });
}

export async function uploadRemoteFile(args: {
  runProcessWithInputTimeout: RunProcessWithInputTimeout;
  host: string;
  rootPath: string;
  directory: string;
  filename: string;
  body: Buffer;
  shQuote: (value: string) => string;
  shell?: HostShell;
}) {
  const shell =
    args.shell ?? sshWriteShell(args.host, args.runProcessWithInputTimeout);
  const facts = hostFacts(shell, UPLOAD_TIMEOUT_MS);
  const root = await requireReal(facts, args.rootPath);
  const dir = await requireReal(facts, posix.join(root, args.directory));
  inside(root, dir);
  const target = posix.join(dir, args.filename);
  const before = (await facts.stat([target])).get(target);
  if (before && before.kind !== "file")
    throw new Error("cannot overwrite a directory or symlink");
  if (shell.writeBytes)
    await shell.writeBytes(target, args.body, UPLOAD_TIMEOUT_MS);
  else await must(shell, ["dd", `of=${target}`], UPLOAD_TIMEOUT_MS, args.body);
  return {
    path: relativeExplorerPath(args.directory, args.filename),
    size: args.body.length,
    overwritten: Boolean(before),
  };
}

/** @internal */
export function parseRemoteFileDelete(stdout: string): FileDeleteResult {
  const [kind, rawPath, type] = stdout.trim().split("\t");
  if (kind !== "META") {
    throw new Error(
      (stdout || "invalid file delete response").trim().slice(0, 1000),
    );
  }
  return {
    path: rawPath ? Buffer.from(rawPath, "base64").toString("utf8") : "",
    type: type === "directory" || type === "symlink" ? type : "file",
  };
}

export async function deleteRemoteFile(args: {
  host: string;
  rootPath: string;
  requestedPath: string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  shQuote: (value: string) => string;
  shell?: HostShell;
}): Promise<FileDeleteResult> {
  const shell =
    args.shell ?? remoteFileShell(args.host, args.runProcessWithCodeTimeout);
  const facts = hostFacts(shell, DELETE_TIMEOUT_MS);
  const root = await requireReal(facts, args.rootPath);
  const parent = await requireReal(
    facts,
    posix.dirname(posix.join(root, args.requestedPath)),
  );
  inside(root, parent);
  const target = posix.join(parent, posix.basename(args.requestedPath));
  const info = (await facts.stat([target])).get(target);
  if (!info) throw new Error("file does not exist");
  await must(shell, ["rm", "-rf", "--", target], DELETE_TIMEOUT_MS);
  return {
    path: args.requestedPath,
    type:
      info.kind === "directory"
        ? "directory"
        : info.kind === "link"
          ? "symlink"
          : "file",
  };
}

const moveShells = new WeakMap<
  RunProcessWithCodeTimeout,
  Map<string, HostShell>
>();

/** One plain command per fact on a Herdr-TUI-only host, over its SSH. */
export function remoteFileShell(host: string, run: RunProcessWithCodeTimeout) {
  let shells = moveShells.get(run);
  if (!shells) moveShells.set(run, (shells = new Map()));
  let shell = shells.get(host);
  if (!shell) {
    shell = commandHostShell({
      windows: false,
      run: (line, timeoutMs, _input, readOnly) =>
        run(
          readOnly
            ? sshReadCommandArgv(host, line, [], "files.move")
            : sshCommandArgv(host, line, [], "files.move"),
          timeoutMs,
        ),
    });
    shells.set(host, shell);
  }
  return shell;
}

const failure = (result: { code: number; stdout: Buffer; stderr: string }) =>
  new Error(
    (result.stderr || `file operation exited ${result.code}`)
      .trim()
      .slice(0, 1000),
  );

/**
 * Creates a folder in, or moves a file or link within, a checkout on an SSH
 * host without Python or a script there: World resolves each folder with
 * `realpath` and refuses one that leads out of the checkout. A move renames
 * the source to a private name beside it (taking whatever is there at that
 * instant, as a save can replace it), links that to the destination (which
 * fails, changing nothing, when the name is taken) and removes the private
 * name; on failure the source is put back.
 */
export async function mutateRemoteFile({
  host,
  rootPath,
  directory,
  name,
  path,
  runProcessWithCodeTimeout,
  shell: supplied,
}: {
  shell?: HostShell;
  host: string;
  rootPath: string;
  directory: string;
  name: string;
  path?: string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
}) {
  const shell = supplied ?? remoteFileShell(host, runProcessWithCodeTimeout);
  const exec = (argv: string[]) => shell.exec(argv, DELETE_TIMEOUT_MS);
  const reach = await unixReach(shell);
  const real = async (folder: string) => {
    const result = await exec([...reach.realpath, "--", folder]);
    if (result.code !== 0) throw failure(result);
    // The path, then exactly one line break (a name may end in one).
    return result.stdout.toString("utf8").replace(/\n$/, "");
  };
  const root = await real(rootPath);
  const within = async (relative: string) => {
    const folder = await real(relative ? `${root}/${relative}` : root);
    if (folder !== root && !folder.startsWith(`${root === "/" ? "" : root}/`))
      throw new Error("path escaped the workspace checkout");
    return folder;
  };
  const at = (folder: string, entry: string) =>
    `${folder === "/" ? "" : folder}/${entry}`;
  const target = await within(directory);
  const destination = at(target, name);
  if (path === undefined) {
    const made = await exec(["mkdir", "--", destination]);
    if (made.code !== 0) throw failure(made);
    return { path: relativeExplorerPath(directory, name) };
  }
  const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const from = await within(parent);
  const source = at(from, name);
  if (source === destination)
    throw new Error("Source and destination are identical");
  // One path's `stat`: its mode is the first field whatever the name holds.
  const kind = async (file: string) => {
    const result = await exec(statArgv(reach.stat, [file]));
    if (result.code !== 0) return null;
    return kindOfMode(
      Number.parseInt(result.stdout.toString("utf8").split(" ")[0]!, 16),
    );
  };
  const before = await kind(source);
  if (before !== "file" && before !== "link")
    throw new Error(before ? "Only files can be moved" : "file does not exist");
  const taken = () => new Error(`${name} already exists in the destination`);
  if (before === "link") {
    // A link is made again beside the destination; nothing saves into one.
    const pointsTo = await exec(["readlink", "--", source]);
    if (pointsTo.code !== 0) throw failure(pointsTo);
    const linkTarget = pointsTo.stdout.toString("utf8").replace(/\n$/, "");
    // `ln -s` onto a folder would make the link inside it.
    if ((await kind(destination)) !== null) throw taken();
    const made = await exec(["ln", "-s", "--", linkTarget, destination]);
    if (made.code !== 0) throw failure(made);
    const removed = await exec(["rm", "--", source]);
    if (removed.code !== 0) throw failure(removed);
    return { path: relativeExplorerPath(directory, name) };
  }
  // A file is held under its own name in a private folder beside it, so
  // `ln held folder` makes exactly `folder/<name>`, and fails if it exists.
  const box = at(from, `.world-move-${randomBytes(8).toString("hex")}`);
  const held = at(box, name);
  const boxed = await exec(["mkdir", "-m", "700", "--", box]);
  if (boxed.code !== 0) throw failure(boxed);
  const hold = await exec(["mv", "--", source, held]);
  if (hold.code !== 0) {
    await exec(["rmdir", "--", box]);
    throw failure(hold);
  }
  const settle = async () => {
    await exec(["rm", "--", held]);
    await exec(["rmdir", "--", box]);
  };
  const putBack = async (cause: Error): Promise<never> => {
    if ((await exec(["ln", "--", held, from])).code === 0) await settle();
    else
      throw new Error(
        `${cause.message}; the file is kept in ${relativeExplorerPath(parent, box.slice(box.lastIndexOf("/") + 1))}`,
      );
    throw cause;
  };
  if ((await kind(held)) !== "file")
    return putBack(new Error("Only files can be moved"));
  const linked = await exec(["ln", "--", held, target]);
  if (linked.code !== 0)
    return putBack(
      /\b(?:file|already) exists\b/i.test(linked.stderr)
        ? taken()
        : failure(linked),
    );
  await settle();
  return { path: relativeExplorerPath(directory, name) };
}

const isInside = (root: string, path: string) =>
  path === root || path.startsWith(`${root === "/" ? "" : root}/`);
const inside = (root: string, path: string) => {
  if (!isInside(root, path))
    throw new Error("path escaped the workspace checkout");
};
async function requireReal(facts: ReturnType<typeof hostFacts>, path: string) {
  const real = await facts.real(path);
  if (!real) throw new Error(`No such file: ${path}`);
  return real;
}
async function must(
  shell: HostShell,
  argv: string[],
  timeoutMs: number,
  input?: Buffer,
) {
  const result = await shell.exec(argv, timeoutMs, input);
  if (result.code !== 0) throw failure(result);
  return result.stdout;
}
/** Bytes through one standard command, encoded where SSH's text runner needs it. */
export async function readBytes(
  shell: HostShell,
  path: string,
  limit: number | undefined,
  timeoutMs: number,
  offset = 0,
): Promise<Buffer> {
  const size =
    limit ?? (await hostFacts(shell, timeoutMs).stat([path])).get(path)?.size;
  if (size === undefined) throw new Error("File no longer exists");
  const chunks: Buffer[] = [];
  for (let at = 0; at < size; at += 256 * 1024) {
    const count = Math.min(256 * 1024, size - at);
    const out = await must(
      shell,
      [
        "od",
        "-A",
        "n",
        "-t",
        "x1",
        "-v",
        "-j",
        String(offset + at),
        "-N",
        String(count),
        "--",
        path,
      ],
      timeoutMs,
    );
    const bytes = parseOd(out.toString("utf8"));
    if (!bytes) throw new Error("The host's file bytes are unreadable");
    chunks.push(bytes);
    if (bytes.length < count) break;
  }
  return Buffer.concat(chunks);
}
