import { randomBytes } from "node:crypto";
import { lstat, mkdtemp, open, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { imageMimeForPath, isHtmlPath } from "../../../../shared/filePreview";
import {
  SHARE_TEXT_PREVIEW_MAX_BYTES,
  type WorldShareKind,
} from "../../../../shared/worldShares";
import {
  closeFd,
  fileIdentity,
  LinkFreeOpenError,
  openWithoutLinks,
  plainPath,
  readFd,
  statFd,
} from "./opened";
import {
  openPrivateUploadRoot,
  sanitizeTerminalUploadName,
} from "../../http/terminal-upload";

/**
 * Shared files go into World's upload store, the private folder answer
 * attachments use (http/terminal-upload.ts): each copy in its own
 * `upload-*` folder, so the store's retention sweep removes it with the
 * rest. Only the file the agent named is read, opened without following a
 * link in any part of its path, and only a regular file within the size
 * limit is copied. Serving reopens the copy the same way and checks it is
 * the very file copied.
 */

/** Why a file cannot be shared, in words for the agent. */
export class ShareRefusal extends Error {}

export type ShareStore = {
  root: string;
  maxBytes: number;
  retentionMs: number;
  now(): number;
  /** @internal Test seam: awaited after each folder, and the file, opens. */
  paused?(opened: string): Promise<void>;
};

export type StoredCopy = {
  id: string;
  name: string;
  size: number;
  type: string;
  kind: WorldShareKind;
  stored: string;
  /** The copy's device and inode: only this file is ever served. */
  stored_id: string;
  source: string;
};

/** A new share ID: unguessable, and the copy's address. */
const newShareId = () => `share-${randomBytes(10).toString("hex")}`;

/** A Map, so a name like `notes.constructor` is just an unknown type. */
const OTHER_TYPES: ReadonlyMap<string, string> = new Map([
  ["pdf", "application/pdf"],
  ["txt", "text/plain; charset=utf-8"],
  ["md", "text/markdown; charset=utf-8"],
  ["csv", "text/csv; charset=utf-8"],
  ["json", "application/json"],
  ["zip", "application/zip"],
]);

const MARKDOWN = /\.(?:md|markdown|mdown|mkdn)$/i;

/**
 * @internal What World serves a shared file as: a picture, page or PDF by
 * its name; a `readable` file (UTF-8 text within the preview limit, as the
 * copy found it) as Markdown or text that Chat previews (#1983); anything
 * else as a download.
 */
export function shareType(
  name: string,
  readable = false,
): {
  type: string;
  kind: WorldShareKind;
} {
  const image = imageMimeForPath(name);
  if (image) return { type: image, kind: "image" };
  if (isHtmlPath(name))
    return { type: "text/html; charset=utf-8", kind: "html" };
  const extension = name.toLowerCase().split(".").pop() ?? "";
  if (extension === "pdf") return { type: "application/pdf", kind: "pdf" };
  if (readable && MARKDOWN.test(name))
    return { type: "text/markdown; charset=utf-8", kind: "markdown" };
  if (readable) return { type: "text/plain; charset=utf-8", kind: "text" };
  return {
    type: OTHER_TYPES.get(extension) ?? "application/octet-stream",
    kind: "file",
  };
}

const sizeWords = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${Math.round(bytes / (1024 * 1024))} MB`
    : `${bytes} bytes`;

/** A name as one printable line: control characters are escaped. */
const printable = (text: string) =>
  text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu, (one) =>
    one === "\n"
      ? "\\n"
      : one === "\t"
        ? "\\t"
        : `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** What `writeAll` writes to: a file handle's `write`, or a test's. */
type Writable = {
  write(
    buffer: Uint8Array,
    offset: number,
    length: number,
  ): Promise<{ bytesWritten: number }>;
};

/**
 * @internal Writes the first `length` bytes of `buffer` in full: a write may
 * take fewer bytes than asked, and the rest is written before the next read.
 */
export async function writeAll(
  to: Writable,
  buffer: Uint8Array,
  length: number,
) {
  for (let offset = 0; offset < length; ) {
    const { bytesWritten } = await to.write(buffer, offset, length - offset);
    if (bytesWritten <= 0)
      throw new ShareRefusal("World could not write its copy of the file");
    offset += bytesWritten;
  }
}

/**
 * Copies one named file into the store. `path` must be absolute (the CLI
 * resolves it in the agent's own folder). No part of it may be a symbolic
 * link: a link's target was not named, so it is never followed.
 */
export async function copySharedFile(
  path: string,
  store: ShareStore,
): Promise<StoredCopy> {
  // A refusal is one line, whatever the name holds.
  const shown = printable(path);
  if (!plainPath(path))
    throw new ShareRefusal(`${shown}: not an absolute file path`);
  let source;
  try {
    source = await openWithoutLinks(path, store.paused);
  } catch (error) {
    const { code, part } =
      error instanceof LinkFreeOpenError
        ? error
        : { code: "error", part: "file" };
    throw new ShareRefusal(
      part === "folder" && (code === "ENOTDIR" || code === "ELOOP")
        ? `${shown}: a folder in this path is a symbolic link or not a folder; name the file by its real path`
        : code === "ENOENT" || code === "ENOTDIR"
          ? `${shown}: no such file`
          : code === "ELOOP" || code === "EMLINK"
            ? `${shown}: is a symbolic link or inside one; share the file by its real path`
            : code === "EACCES" || code === "EPERM"
              ? `${shown}: World cannot read it`
              : code === "EISDIR"
                ? `${shown}: is a folder; share the files in it one by one`
                : code === "ENOSYS"
                  ? `${shown}: World cannot open files safely on this system`
                  : `${shown}: cannot be opened (${code})`,
    );
  }
  let directory: string | undefined;
  try {
    await store.paused?.(path);
    const info = await statFd(source);
    if (info.isDirectory())
      throw new ShareRefusal(
        `${shown}: is a folder; share the files in it one by one`,
      );
    if (!info.isFile())
      throw new ShareRefusal(`${shown}: is not a regular file`);
    if (info.size > BigInt(store.maxBytes))
      throw new ShareRefusal(
        `${shown}: too large (${sizeWords(Number(info.size))}; the limit is ${sizeWords(store.maxBytes)})`,
      );
    const root = await openPrivateUploadRoot(
      store.root,
      store.retentionMs,
      store.now(),
    );
    directory = await mkdtemp(join(root, "upload-"));
    const name = sanitizeTerminalUploadName(basename(path), "linux");
    const stored = join(directory, name);
    const copy = await open(stored, "wx", 0o600);
    let size = 0;
    let identity;
    // Whether the bytes read as text Chat can preview: UTF-8 without NUL,
    // within the Files preview's limit.
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let readable = true;
    try {
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      for (;;) {
        const bytesRead = await readFd(source, buffer);
        if (!bytesRead) break;
        size += bytesRead;
        if (readable && size > SHARE_TEXT_PREVIEW_MAX_BYTES) readable = false;
        if (readable)
          try {
            const chunk = buffer.subarray(0, bytesRead);
            if (chunk.includes(0)) readable = false;
            else decoder.decode(chunk, { stream: true });
          } catch {
            readable = false;
          }
        // The file may grow while it is copied.
        if (size > store.maxBytes)
          throw new ShareRefusal(
            `${shown}: too large (more than ${sizeWords(store.maxBytes)})`,
          );
        await writeAll(copy, buffer, bytesRead);
      }
      if (readable)
        try {
          decoder.decode();
        } catch {
          readable = false;
        }
      identity = fileIdentity(await copy.stat({ bigint: true }));
    } finally {
      await copy.close();
    }
    const result = {
      id: newShareId(),
      name,
      size,
      ...shareType(name, readable),
      stored,
      stored_id: identity,
      source: path,
    };
    directory = undefined;
    return result;
  } finally {
    await closeFd(source);
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

/**
 * The store's own retention sweep (openPrivateUploadRoot) on World's
 * schedule, whether or not any runtime uploads: an expired share's copy
 * leaves even when nothing else is uploaded. A store not made yet stays so.
 */
export async function sweepUploads(store: ShareStore) {
  try {
    await lstat(store.root);
  } catch {
    return;
  }
  await openPrivateUploadRoot(store.root, store.retentionMs, store.now());
}

/** Removes copies whose records failed to save. */
export async function removeCopies(copies: readonly StoredCopy[]) {
  await Promise.all(
    copies.map((copy) =>
      rm(join(copy.stored, ".."), { recursive: true, force: true }),
    ),
  );
}
