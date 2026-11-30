import { createHash } from "node:crypto";
import type { CoreAppLayout, CoreAppSpace } from "./app-layout";
import type { CoreTopologyDocument, CoreTopologyRoom } from "./layout";
import type { CoreMirrorTerminal } from "./mirror";
import { isAbsoluteCoreFolder } from "./run-params";

/** The core's room for terminals that have no working folder. */
export const CORE_UNPLACED_WORKSPACE = "hc:unplaced";
const SPACE_PREFIX = "hc:space:";
const FOLDER_PREFIX = "hc:folder:";

/**
 * An absolute folder on the core's host, which need not share World's OS.
 * Preserve its native spelling; remove trailing separators except at a root.
 */
export function coreFolderPath(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !isAbsoluteCoreFolder(value)
  )
    return null;
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    const path = value.replace(/[\\/]+$/, "");
    return path.length === 2 ? value.slice(0, 3) : path;
  }
  if (value.startsWith("\\\\")) return value.replace(/[\\/]+$/, "");
  return value.replace(/\/+$/, "") || "/";
}

/** A space ID the app chose that every World consumer accepts as is. */
const PLAIN_SPACE_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** A short stable digest: room IDs stay bounded and native-ID safe. */
function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

/**
 * The workspace ID of a space of Herdr's shared layout. An ID outside the
 * native-ID characters or bounds is digested (`h:` can't be a plain ID).
 */
export function coreSpaceWorkspaceId(id: string): string {
  return SPACE_PREFIX + (PLAIN_SPACE_ID.test(id) ? id : `h:${digest(id)}`);
}

/**
 * The workspace ID of the room grouping one working folder's terminals: a
 * digest of the folder, since a path holds characters and lengths that
 * World's native-ID checks refuse. The folder itself is the row's `cwd`.
 */
export function coreFolderWorkspaceId(path: string): string {
  return FOLDER_PREFIX + digest(coreFolderPath(path) ?? path);
}

/** What a read-model workspace ID names on a core. */
export type CoreRoomKind =
  /** The core's room for terminals with no folder (and its empty start room). */
  | { kind: "main" }
  /** A space of Herdr's shared app layout (as last read). */
  | { kind: "app"; space: CoreAppSpace }
  /**
   * One working folder's room; `rooms` are World's legacy rooms (M1) for
   * that folder, which carry a worktree's checkout.
   */
  | { kind: "folder"; path: string; rooms: CoreTopologyRoom[] };

/**
 * The room a read-model workspace ID names, if it is one of this core's:
 * a space of the layout last read, else a folder World opened a room for or
 * a local terminal works in.
 */
export function coreRoomOfWorkspace(
  world: CoreTopologyDocument | null,
  app: CoreAppLayout | null,
  workspaceId: string,
  terminals: readonly CoreMirrorTerminal[],
): CoreRoomKind | null {
  if (workspaceId === CORE_UNPLACED_WORKSPACE) return { kind: "main" };
  if (workspaceId.startsWith(SPACE_PREFIX)) {
    const space = app?.spaces.find(
      (each) => coreSpaceWorkspaceId(each.id) === workspaceId,
    );
    return space ? { kind: "app", space } : null;
  }
  if (!workspaceId.startsWith(FOLDER_PREFIX)) return null;
  // Imported names/membership have no authority after acknowledgement.
  // Checkout metadata is attached to its committed app ID by the projection.
  const rooms = world?.app_migration ? [] : (world?.rooms ?? []);
  const folders = [
    ...rooms.map(legacyFolder),
    ...terminals.map((record) =>
      record.remote ? null : coreFolderPath(record.cwd),
    ),
  ];
  const path = folders.find(
    (each) => each !== null && coreFolderWorkspaceId(each) === workspaceId,
  );
  if (!path) return null;
  return {
    kind: "folder",
    path,
    rooms: rooms.filter((room) => legacyFolder(room) === path),
  };
}

/** The folder a legacy room (M1) stands for: its checkout, else its folder. */
export function legacyFolder(room: CoreTopologyRoom): string | null {
  return coreFolderPath(room.checkout?.path ?? room.folder);
}
