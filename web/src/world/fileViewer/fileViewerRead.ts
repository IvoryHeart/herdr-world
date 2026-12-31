import type { FilePreview } from "../../types";
import type { FileViewerPane } from "./fileViewerState";

/** How often the shown file is read again while the page is visible. */
export const FILE_VIEWER_REFRESH_MS = 4000;

/** The published room fields the viewer shows and reads through. */
export type FileViewerSpace = {
  connectionId: string;
  nativeId: string;
  /** The runtime generation the room was published under. */
  generation: number;
  /** The room's published name. */
  label: string;
  stale?: boolean;
};

/**
 * The room a file is read through. A file is held by its absolute path, so
 * when its room has closed any other room on the same connection can read it;
 * another connection never can.
 */
export function fileViewerReadSpace(
  room: Pick<FileViewerPane, "connectionId" | "workspaceId">,
  spaces: readonly FileViewerSpace[],
): FileViewerSpace | null {
  const own = spaces.filter(
    (space) => space.connectionId === room.connectionId && !space.stale,
  );
  return (
    own.find((space) => space.nativeId === room.workspaceId) ?? own[0] ?? null
  );
}

/** Why nothing can be read for the room now, or null when it can. */
export function fileViewerUnavailable(
  room: Pick<FileViewerPane, "connectionId" | "workspaceId">,
  spaces: readonly FileViewerSpace[],
): string | null {
  if (fileViewerReadSpace(room, spaces)) return null;
  return spaces.some((space) => space.connectionId === room.connectionId)
    ? "Host offline or stale"
    : "No open room on this host";
}

export function fileViewerTitle(
  room: Pick<FileViewerPane, "connectionId" | "workspaceId">,
  spaces: readonly FileViewerSpace[],
): string {
  const space = spaces.find(
    (candidate) =>
      candidate.connectionId === room.connectionId &&
      candidate.nativeId === room.workspaceId,
  );
  return space?.label ? `Files · ${space.label}` : "Files";
}

export function isMissingFileError(message: string): boolean {
  return /File not found|ENOENT|No such file/i.test(message);
}

/** Keep the shown preview when a re-read found the same file unchanged. */
export function keepUnchangedPreview(
  previous: FilePreview | null | undefined,
  next: FilePreview,
): FilePreview {
  return previous &&
    previous.path === next.path &&
    previous.mtime_ms === next.mtime_ms &&
    previous.size === next.size &&
    previous.text === next.text &&
    previous.image_data_url === next.image_data_url
    ? previous
    : next;
}
