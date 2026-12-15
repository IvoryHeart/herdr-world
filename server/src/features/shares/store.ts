import { randomBytes } from "node:crypto";
import { lstat, mkdtemp, open, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { imageMimeForPath, isHtmlPath } from "../../../../shared/filePreview";
import type { WorldShareKind } from "../../../../shared/worldShares";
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

const OTHER_TYPES: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json",
  zip: "application/zip",
};

/** @internal What World serves a shared file as, from its name. */
export function shareType(name: string): {
  type: string;
  kind: WorldShareKind;
} {
  const image = imageMimeForPath(name);
  if (image) return { type: image, kind: "image" };
  if (isHtmlPath(name))
    return { type: "text/html; charset=utf-8", kind: "html" };
  const extension = name.toLowerCase().split(".").pop() ?? "";
  if (extension === "pdf") return { type: "application/pdf", kind: "pdf" };
  return {
    type: OTHER_TYPES[extension] ?? "application/octet-stream",
    kind: "file",
  };
}

const sizeWords = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${Math.round(bytes / (1024 * 1024))} MB`
    : `${bytes} bytes`;

/**
 * Copies one named file into the store. `path` must be absolute (the CLI
 * resolves it in the agent's own folder). No part of it may be a symbolic
 * link: a link's target was not named, so it is never followed.
 */
export async function copySharedFile(
  path: string,
  store: ShareStore,
): Promise<StoredCopy> {
  if (!plainPath(path))
    throw new ShareRefusal(`${path}: not an absolute file path`);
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
        ? `${path}: a folder in this path is a symbolic link or not a folder; name the file by its real path`
        : code === "ENOENT" || code === "ENOTDIR"
          ? `${path}: no such file`
          : code === "ELOOP" || code === "EMLINK"
            ? `${path}: is a symbolic link or inside one; share the file by its real path`
            : code === "EACCES" || code === "EPERM"
              ? `${path}: World cannot read it`
              : code === "EISDIR"
                ? `${path}: is a folder; share the files in it one by one`
                : code === "ENOSYS"
                  ? `${path}: World cannot open files safely on this system`
                  : `${path}: cannot be opened (${code})`,
    );
  }
  let directory: string | undefined;
  try {
    await store.paused?.(path);
    const info = await statFd(source);
    if (info.isDirectory())
      throw new ShareRefusal(
        `${path}: is a folder; share the files in it one by one`,
      );
    if (!info.isFile())
      throw new ShareRefusal(`${path}: is not a regular file`);
    if (info.size > BigInt(store.maxBytes))
      throw new ShareRefusal(
        `${path}: too large (${sizeWords(Number(info.size))}; the limit is ${sizeWords(store.maxBytes)})`,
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
    try {
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      for (;;) {
        const bytesRead = await readFd(source, buffer);
        if (!bytesRead) break;
        size += bytesRead;
        // The file may grow while it is copied.
        if (size > store.maxBytes)
          throw new ShareRefusal(
            `${path}: too large (more than ${sizeWords(store.maxBytes)})`,
          );
        await copy.write(buffer, 0, bytesRead);
      }
      identity = fileIdentity(await copy.stat({ bigint: true }));
    } finally {
      await copy.close();
    }
    const result = {
      id: newShareId(),
      name,
      size,
      ...shareType(name),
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
