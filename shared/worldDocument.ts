/**
 * `herdr-world open doc <path>` (#1975): which documents World may show the
 * owner on a host. A document is shown only from a folder World already
 * shows there: a room's folder (the project folder it opens) or an agent's
 * working folder, as World publishes them in its snapshot. A disk's root and
 * a home folder are never such a folder, so a shell sitting in one opens
 * nothing. The path's words (".." resolved) are checked on the service when
 * `open` resolves it and again in the browser when a link opens it; the
 * host read then checks the folder again and refuses a real path (symlinks
 * followed) outside it, so neither a hand-made link nor a symlink reaches
 * anything else. World only reads the file.
 *
 * A document the owner has open keeps reading by its own path whatever the
 * agent's working folder does next: the host read remembers each folder it
 * has admitted (a document's folder, an agent worktree Files read) for the
 * service's lifetime, a bounded few per host, and keeps admitting it.
 */

/** A room as the check reads it: its runtime ID and folder. */
export type DocumentRoom = { workspace_id?: unknown; cwd?: unknown };
/** An agent or terminal as the check reads it: its room and folders. */
export type DocumentAgent = {
  workspace_id?: unknown;
  cwd?: unknown;
  foreground_cwd?: unknown;
};

/** The longest path a document target carries. */
export const DOCUMENT_PATH_LIMIT = 4096;

const text = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * An absolute path with "." and ".." resolved and one separator, plus the
 * key it compares by (a Windows path compares without case); null for a
 * relative or malformed path.
 */
export function documentPath(path: string) {
  if (!path || path.length > DOCUMENT_PATH_LIMIT || path.includes("\0"))
    return null;
  const drive = /^([a-z]):[\\/]/i.exec(path);
  if (!drive && !path.startsWith("/")) return null;
  const words = (drive ? path.slice(3) : path.slice(1)).split(
    drive ? /[\\/]/ : "/",
  );
  const kept: string[] = [];
  for (const word of words) {
    if (!word || word === ".") continue;
    if (word === "..") kept.pop();
    else kept.push(word);
  }
  const root = drive ? `${drive[1]!.toUpperCase()}:/` : "/";
  const normal = root + kept.join("/");
  return {
    path: normal,
    key: drive ? normal.toLowerCase() : normal,
    depth: kept.length,
  };
}

/** A home folder: one name under "home" or "Users" (any drive on Windows), or "root". */
function homeLike(words: string[], windows: boolean) {
  const [first = "", second] = words;
  if (windows) return words.length === 2 && first.toLowerCase() === "users";
  if (words.length === 1) return first === "root";
  return (
    words.length === 2 && (first === "home" || first === "Users") && !!second
  );
}

/** A folder documents may come from; null for a root or home folder. */
function folder(path: unknown) {
  const normal = documentPath(text(path));
  if (!normal || normal.depth === 0) return null;
  const windows = /^[A-Z]:\//.test(normal.path);
  const words = normal.path.slice(windows ? 3 : 1).split("/");
  return homeLike(words, windows) ? null : normal;
}

const inside = (path: { key: string }, parent: { key: string }) =>
  path.key.startsWith(`${parent.key}/`);

/** Each folder documents may come from on a host, with the room it belongs to. */
function documentFolders(
  rooms: readonly DocumentRoom[],
  agents: readonly DocumentAgent[],
) {
  return [
    ...rooms.map((room) => ({
      workspace: text(room.workspace_id),
      folders: [folder(room.cwd)],
      room: true,
    })),
    ...agents.map((agent) => ({
      workspace: text(agent.workspace_id),
      folders: [folder(agent.cwd), folder(agent.foreground_cwd)],
      room: false,
    })),
  ].flatMap(({ workspace, folders, room }) =>
    workspace
      ? folders.flatMap((one) =>
          one ? [{ workspace, folder: one, room }] : [],
        )
      : [],
  );
}

/**
 * The room a document on this host is read through, and the folder that
 * allows it; null when the path is in none of the host's rooms' folders or
 * its agents' working folders. The caller's own room is chosen first, then
 * a room whose folder holds the document (so its links and pictures resolve
 * from there), then the room of an agent whose working folder holds it.
 * The page then reads the document relative to that folder, and the host
 * read refuses it unless its real path, symlinks followed, is still inside
 * the folder (documentFolderAllowed and `document_folder` on `file.*`).
 */
export function documentPlace(
  path: string,
  rooms: readonly DocumentRoom[],
  agents: readonly DocumentAgent[],
  prefer?: string,
): { path: string; workspace_id: string; folder: string } | null {
  const target = documentPath(path);
  if (!target) return null;
  const candidates = documentFolders(rooms, agents).filter((one) =>
    inside(target, one.folder),
  );
  const order = (one: { workspace: string; room: boolean }) =>
    (one.workspace === prefer ? 0 : 2) + (one.room ? 0 : 1);
  const best = candidates.sort((a, b) => order(a) - order(b))[0];
  return best
    ? {
        path: target.path,
        workspace_id: best.workspace,
        folder: best.folder.path,
      }
    : null;
}

/**
 * Whether a host read may use this folder as a document's root: it is the
 * room's own folder or one of its agents' working folders, as the host
 * reports them now (never a disk root or home folder).
 */
export function documentFolderAllowed(
  candidate: string,
  workspaceId: string,
  rooms: readonly DocumentRoom[],
  agents: readonly DocumentAgent[],
) {
  const wanted = documentPath(candidate);
  return (
    !!wanted &&
    documentFolders(rooms, agents).some(
      (one) => one.workspace === workspaceId && one.folder.key === wanted.key,
    )
  );
}

/**
 * The key a host read remembers a folder by once World has shown documents
 * from it; null for a disk root, a home folder or a malformed path.
 */
export function documentFolderKey(path: string) {
  return folder(path)?.key ?? null;
}

/**
 * A document's path relative to the folder that allows it, as the page
 * sends it to the host read; null when it is not inside that folder.
 */
export function documentRelativePath(path: string, parent: string) {
  const target = documentPath(path);
  const root = documentPath(parent);
  if (!target || !root || !inside(target, root)) return null;
  return target.path.slice(root.path.length).replace(/^\/+/, "");
}

/** The refusal when a path is in no folder World shows. */
export const DOCUMENT_REFUSED =
  "World shows only documents inside a room's folder or an agent's working folder (never a whole disk or home folder)";
