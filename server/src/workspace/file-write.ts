/**
 * Saves a text file the viewer's editor changed (`file.write`), on the host
 * the file lives on: this computer, an SSH host or a herdr-core host. The
 * service reads the file again first, through the same read the viewer
 * used, and refuses the save when the file is no longer the text the editor
 * started from, or is not a whole text file it could have edited (a folder,
 * binary, too big to preview). It only replaces an existing file, keeps a
 * UTF-8 byte order mark the file had, and never creates one.
 */
import { writeFile } from "node:fs/promises";
import { posix } from "node:path";
import { textFingerprint } from "../../../shared/textFingerprint";
import type { HostShell } from "../host-access/host";
import { PREVIEW_MAX_BYTES, PREVIEW_TIMEOUT_MS } from "./file-constants";
import type { FilePreviewResult } from "./file-types";
import { readHostFile } from "./host-file-read";
import { readLocalFile } from "./local-files";
import { readBytes } from "./remote-files";

const WRITE_TIMEOUT_MS = 30_000;
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** @internal */
export class FileChangedError extends Error {
  constructor() {
    super("The file changed on disk since it was opened");
  }
}

export type FileWriteRequest = {
  rootPath: string | null;
  path: string;
  text: unknown;
  base: unknown;
};

export type FileWriteResult = {
  root: string;
  path: string;
  size: number;
  /** The saved text's fingerprint: the next save's base. */
  fingerprint: string;
};

/** Why a read file cannot be saved from the editor, or null. */
function notEditable(preview: FilePreviewResult): string | null {
  if (preview.type === "directory") return "A folder cannot be saved as text";
  if (preview.binary || preview.text === null)
    return "Binary files are read-only here";
  if (preview.truncated) return "Big files are read-only here";
  return null;
}

function checked(request: FileWriteRequest) {
  if (typeof request.text !== "string")
    throw new Error("file.write requires text");
  if (typeof request.base !== "string" || !request.base)
    throw new Error("file.write requires the base it was edited from");
  if (Buffer.byteLength(request.text, "utf8") > PREVIEW_MAX_BYTES)
    throw new Error("Big files are read-only here");
  return { text: request.text, base: request.base };
}

function guard(preview: FilePreviewResult, base: string) {
  const reason = notEditable(preview);
  if (reason) throw new Error(reason);
  if (textFingerprint(preview.text!) !== base) throw new FileChangedError();
  return preview.path.startsWith("/")
    ? preview.path
    : posix.join(preview.root, preview.path);
}

const startsWithBom = (head: Buffer) =>
  head.length >= 3 && head.subarray(0, 3).equals(BOM);

function body(text: string, bom: boolean) {
  const bytes = Buffer.from(text, "utf8");
  return bom ? Buffer.concat([BOM, bytes]) : bytes;
}

/** Saves a file on this computer. */
export async function writeLocalText(
  request: FileWriteRequest,
): Promise<FileWriteResult> {
  const { text, base } = checked(request);
  const preview = await readLocalFile(request.rootPath ?? "", request.path);
  const target = guard(preview, base);
  const head = Buffer.from(await Bun.file(target).slice(0, 3).arrayBuffer());
  const bytes = body(text, startsWithBom(head));
  await writeFile(target, bytes);
  return {
    root: preview.root,
    path: preview.path,
    size: bytes.length,
    fingerprint: textFingerprint(text),
  };
}

/** Saves a file on an SSH or herdr-core host, through its host shell. */
export async function writeHostText(
  shell: HostShell,
  request: FileWriteRequest,
): Promise<FileWriteResult> {
  const { text, base } = checked(request);
  shell.checkWrite?.("write");
  const preview = await readHostFile({
    shell,
    rootPath: request.rootPath ?? "",
    requestedPath: request.path,
  });
  const target = guard(preview, base);
  const head =
    shell.route === "command"
      ? await readBytes(shell, target, 3, PREVIEW_TIMEOUT_MS)
      : await shell
          .exec(["head", "-c", "3", "--", target], PREVIEW_TIMEOUT_MS)
          .then((result) => {
            if (result.code !== 0)
              throw new Error(
                (result.stderr || "head failed").trim().slice(0, 1000),
              );
            return result.stdout;
          });
  const bytes = body(text, startsWithBom(head));
  if (shell.writeBytes) await shell.writeBytes(target, bytes, WRITE_TIMEOUT_MS);
  else {
    const result = await shell.exec(
      ["dd", `of=${target}`],
      WRITE_TIMEOUT_MS,
      bytes,
    );
    if (result.code !== 0)
      throw new Error(
        (result.stderr || `dd exited ${result.code}`).trim().slice(0, 1000),
      );
  }
  return {
    root: preview.root,
    path: preview.path,
    size: bytes.length,
    fingerprint: textFingerprint(text),
  };
}
