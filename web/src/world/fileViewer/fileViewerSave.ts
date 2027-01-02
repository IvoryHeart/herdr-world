/**
 * Saving an edited file (#2035). A file in Files is saved through World
 * (`world.act` → `file.write`) on its own connection and generation, to its
 * own host; a Library item through the host's Library with the revision it
 * was read at. Both refuse a file that changed since it was opened.
 */
import { memoryEntryEditable } from "../../../../shared/memory";
import type { MemoryTarget } from "../../../../shared/memory";
import { textFingerprint } from "../../../../shared/textFingerprint";
import { worldAct } from "../../../../shared/worldActions";
import type { ConnectionClient } from "../../api";
import { invalidateFilePreviewCache } from "../../components/fileExplorerResources";
import type { FilePreview } from "../../types";
import {
  memoryClient,
  memoryErrorCode,
  memoryErrorText,
} from "../memory/memoryClient";
import type { FileViewerLibraryItem } from "./fileViewerState";

/** Why a file shows read-only, or null when it can be edited here. */
export function fileViewerReadOnly(preview: FilePreview | null): string | null {
  if (!preview) return "Not read yet";
  if (preview.type === "directory") return "A folder";
  if (
    preview.binary ||
    typeof preview.text !== "string" ||
    preview.image_data_url
  )
    return "Binary files are read-only here";
  if (preview.truncated) return "Big files are read-only here";
  return null;
}

/** Why a Library item shows read-only, or null when it can be edited. */
export function libraryReadOnly(
  item: FileViewerLibraryItem,
  hostReason: string | undefined,
): string | null {
  if (hostReason) return hostReason;
  return memoryEntryEditable(item.path)
    ? null
    : "Only Markdown notes are edited here";
}

export type FileViewerSaveFailure = {
  /** The file changed since it was opened; the draft stays. */
  changed: boolean;
  message: string;
};

function failure(error: unknown): FileViewerSaveFailure {
  const message = error instanceof Error ? error.message : String(error);
  return {
    changed: /changed on disk/i.test(message),
    message,
  };
}

/**
 * Save `text` over the file at `path`, read through room `workspaceId`, when
 * it still holds the text named by `base`. Resolves with the new base.
 */
export async function saveViewerFile(
  client: ConnectionClient,
  workspaceId: string,
  path: string,
  text: string,
  base: string,
): Promise<{ base: string } | FileViewerSaveFailure> {
  try {
    const reply = (await client.call(
      "world.act",
      worldAct("file.write", { workspace_id: workspaceId, path, text, base }),
    )) as { fingerprint?: unknown } | null;
    invalidateFilePreviewCache(client, workspaceId, path);
    return {
      base:
        typeof reply?.fingerprint === "string"
          ? reply.fingerprint
          : textFingerprint(text),
    };
  } catch (error) {
    return failure(error);
  }
}

/** Read a Library item as the viewer shows files. */
export async function readLibraryItem(
  target: MemoryTarget,
  item: FileViewerLibraryItem,
): Promise<{ preview: FilePreview; revision: string }> {
  try {
    const read = await memoryClient().read(target, item.sourceId, item.path);
    return {
      revision: read.revision,
      preview: {
        workspace_id: "",
        checkout_path: "",
        root: "",
        path: item.path,
        size: read.size,
        mtime_ms: read.modified_at,
        text: read.content,
        binary: false,
        truncated: false,
      },
    };
  } catch (error) {
    throw new Error(memoryErrorText(error), { cause: error });
  }
}

/** Save a Library item over the revision it was read at. */
export async function saveLibraryItem(
  target: MemoryTarget,
  item: FileViewerLibraryItem,
  text: string,
  revision: string,
): Promise<{ base: string } | FileViewerSaveFailure> {
  try {
    const saved = await memoryClient().update(
      target,
      item.sourceId,
      item.path,
      revision,
      text,
    );
    if (saved.revision) return { base: saved.revision };
    // The host did not say its new revision: read it, so the next save
    // names the text the host holds now.
    return { base: (await readLibraryItem(target, item)).revision };
  } catch (error) {
    const code = memoryErrorCode(error);
    return {
      changed: code === "conflict",
      message:
        code === "uncertain"
          ? "World can't tell whether that went through. Reload to check the file before saving again."
          : memoryErrorText(error),
    };
  }
}
