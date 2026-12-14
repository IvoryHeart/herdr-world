import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdtemp, open, rm } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { imageMimeForPath, isHtmlPath } from "../../../../shared/filePreview";
import type { WorldShareKind } from "../../../../shared/worldShares";
import {
  openPrivateUploadRoot,
  sanitizeTerminalUploadName,
} from "../../http/terminal-upload";

/**
 * Shared files go into World's upload store, the private folder answer
 * attachments use (http/terminal-upload.ts): each copy in its own
 * `upload-*` folder, so the store's retention sweep removes it with the
 * rest. Only the file the agent named is read, opened without following a
 * link, and only a regular file within the size limit is copied.
 */

/** Why a file cannot be shared, in words for the agent. */
export class ShareRefusal extends Error {}

export type ShareStore = {
  root: string;
  maxBytes: number;
  retentionMs: number;
  now(): number;
};

export type StoredCopy = {
  id: string;
  name: string;
  size: number;
  type: string;
  kind: WorldShareKind;
  stored: string;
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
 * resolves it in the agent's own folder). The last part must not be a
 * symbolic link: its target was not named, so it is never followed.
 */
export async function copySharedFile(
  path: string,
  store: ShareStore,
): Promise<StoredCopy> {
  if (!isAbsolute(path) || path.includes("\0") || path.length > 4096)
    throw new ShareRefusal(`${path}: not an absolute file path`);
  let source;
  try {
    source = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new ShareRefusal(
      code === "ENOENT" || code === "ENOTDIR"
        ? `${path}: no such file`
        : code === "ELOOP" || code === "EMLINK"
          ? `${path}: is a symbolic link; share the file it points to by its own path`
          : code === "EACCES" || code === "EPERM"
            ? `${path}: World cannot read it`
            : code === "EISDIR"
              ? `${path}: is a folder; share the files in it one by one`
              : `${path}: cannot be opened (${code ?? "error"})`,
    );
  }
  let directory: string | undefined;
  try {
    const info = await source.stat();
    if (info.isDirectory())
      throw new ShareRefusal(
        `${path}: is a folder; share the files in it one by one`,
      );
    if (!info.isFile())
      throw new ShareRefusal(`${path}: is not a regular file`);
    if (info.size > store.maxBytes)
      throw new ShareRefusal(
        `${path}: too large (${sizeWords(info.size)}; the limit is ${sizeWords(store.maxBytes)})`,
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
    try {
      const buffer = Buffer.allocUnsafe(1024 * 1024);
      for (;;) {
        const { bytesRead } = await source.read(buffer, 0, buffer.length, null);
        if (!bytesRead) break;
        size += bytesRead;
        // The file may grow while it is copied.
        if (size > store.maxBytes)
          throw new ShareRefusal(
            `${path}: too large (more than ${sizeWords(store.maxBytes)})`,
          );
        await copy.write(buffer, 0, bytesRead);
      }
    } finally {
      await copy.close();
    }
    const result = {
      id: newShareId(),
      name,
      size,
      ...shareType(name),
      stored,
      source: path,
    };
    directory = undefined;
    return result;
  } finally {
    await source.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

/**
 * The copy, if it is still World's own file in the store: a path the
 * record names inside the store, not a link, a regular file.
 */
export async function storedCopy(stored: string, root: string) {
  if (!stored.startsWith(`${root}/upload-`) || stored.includes("/../"))
    return null;
  try {
    const info = await lstat(stored);
    return info.isFile() && !info.isSymbolicLink() ? info : null;
  } catch {
    return null;
  }
}

/** Removes copies whose records failed to save. */
export async function removeCopies(copies: readonly StoredCopy[]) {
  await Promise.all(
    copies.map((copy) =>
      rm(join(copy.stored, ".."), { recursive: true, force: true }),
    ),
  );
}
