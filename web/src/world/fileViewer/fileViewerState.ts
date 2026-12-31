/**
 * The file viewer: a window beside the agent that shows files on their own,
 * separate from Chat, so Chat and Terminal stay visible while reading.
 *
 * There is one viewer per room. Its tabs are the room's open files, each held
 * by its own absolute path on its own connection and room, never by an
 * agent's current folder, so a moved working folder never closes or blanks
 * it. Which files a room had open is remembered per browser (like open
 * windows, this is presentation, not a World fact) and comes back the next
 * time a file of that room is opened.
 *
 * Everything here but the store instance and its hook is pure.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
import { worldLocalStorage } from "../../browserStorage";
import { absolutePath } from "../../components/fileExplorerResources";
import { inspectorFileEntry } from "../../components/inspectorCheckout";

/** @internal */
export const FILE_VIEWER_STORAGE_KEY = "fileViewer.v1";
/**
 * Rooms whose open files are remembered, most recently used first.
 * @internal
 */
export const FILE_VIEWER_ROOM_LIMIT = 24;
/**
 * Open files (tabs) per room; the oldest inactive one closes first.
 * @internal
 */
export const FILE_VIEWER_FILE_LIMIT = 12;
const PATH_LIMIT = 4096;

type FileViewerFile = {
  /** Absolute path on the room's host. */
  path: string;
  line?: number;
  fragment?: string;
  /** Why the file could not be opened (not remembered across reloads). */
  error?: string;
};

export type FileViewerRoom = {
  key: string;
  connectionId: string;
  workspaceId: string;
  files: readonly FileViewerFile[];
  activePath: string | null;
};

type FileViewerState = {
  /** Every remembered room, most recently used first. */
  rooms: readonly FileViewerRoom[];
  /** Rooms whose viewer window is open, oldest first. */
  open: readonly string[];
  /** Per open room: the window it opened beside, and a raise counter. */
  windows: Readonly<Record<string, { besideId?: string; focus: number }>>;
};

type FileViewerOpen = {
  connectionId: string;
  workspaceId: string;
  path: string;
  line?: number;
  fragment?: string;
  error?: string;
  /** The window the viewer opens beside (the agent's), when it opens. */
  besideId?: string;
};

/** @internal */
export function fileViewerRoomKey(connectionId: string, workspaceId: string) {
  return JSON.stringify([connectionId, workspaceId]);
}

/**
 * The absolute path a file is held by: an absolute path as it is, a relative
 * one from the room's folder it was opened in.
 */
export function fileViewerPath(path: string, root?: string | null): string {
  return root ? absolutePath(root, inspectorFileEntry(path)) : path;
}

/** @internal */
export const EMPTY_FILE_VIEWER: FileViewerState = {
  rooms: [],
  open: [],
  windows: {},
};

function validPath(path: unknown): path is string {
  return (
    typeof path === "string" && path.length > 0 && path.length <= PATH_LIMIT
  );
}

function boundFiles(
  files: readonly FileViewerFile[],
  activePath: string | null,
): FileViewerFile[] {
  const kept = [...files];
  while (kept.length > FILE_VIEWER_FILE_LIMIT) {
    const index = kept.findIndex((file) => file.path !== activePath);
    kept.splice(index < 0 ? 0 : index, 1);
  }
  return kept;
}

function withRoom(
  state: FileViewerState,
  room: FileViewerRoom,
): FileViewerState["rooms"] {
  return [room, ...state.rooms.filter((entry) => entry.key !== room.key)].slice(
    0,
    FILE_VIEWER_ROOM_LIMIT,
  );
}

/**
 * Open a file in its room's viewer, opening or raising the window.
 * @internal
 */
export function openFileInViewer(
  state: FileViewerState,
  request: FileViewerOpen,
): FileViewerState {
  if (!validPath(request.path) || !request.connectionId || !request.workspaceId)
    return state;
  const key = fileViewerRoomKey(request.connectionId, request.workspaceId);
  const previous = state.rooms.find((room) => room.key === key);
  const file: FileViewerFile = {
    path: request.path,
    ...(request.line !== undefined ? { line: request.line } : {}),
    ...(request.fragment ? { fragment: request.fragment } : {}),
    ...(request.error ? { error: request.error } : {}),
  };
  const files = previous?.files ?? [];
  const existing = files.findIndex((entry) => entry.path === file.path);
  const nextFiles =
    existing < 0
      ? [...files, file]
      : files.map((entry, index) => (index === existing ? file : entry));
  const room: FileViewerRoom = {
    key,
    connectionId: request.connectionId,
    workspaceId: request.workspaceId,
    files: boundFiles(nextFiles, file.path),
    activePath: file.path,
  };
  const isOpen = state.open.includes(key);
  const window = state.windows[key];
  return {
    rooms: withRoom(state, room),
    open: isOpen ? state.open : [...state.open, key],
    windows: {
      ...state.windows,
      [key]: {
        besideId: window?.besideId ?? request.besideId,
        focus: (window?.focus ?? 0) + 1,
      },
    },
  };
}

/** @internal */
export function selectViewerFile(
  state: FileViewerState,
  key: string,
  path: string,
): FileViewerState {
  const room = state.rooms.find((entry) => entry.key === key);
  if (!room || room.activePath === path) return state;
  if (!room.files.some((file) => file.path === path)) return state;
  return {
    ...state,
    rooms: state.rooms.map((entry) =>
      entry.key === key ? { ...entry, activePath: path } : entry,
    ),
  };
}

/** Close one tab; closing the last one closes the window. @internal */
export function closeViewerFile(
  state: FileViewerState,
  key: string,
  path: string,
): FileViewerState {
  const room = state.rooms.find((entry) => entry.key === key);
  if (!room) return state;
  const index = room.files.findIndex((file) => file.path === path);
  if (index < 0) return state;
  const files = room.files.filter((file) => file.path !== path);
  if (!files.length)
    return closeViewerRoom(
      { ...state, rooms: state.rooms.filter((entry) => entry.key !== key) },
      key,
    );
  const activePath =
    room.activePath === path
      ? (files[Math.min(index, files.length - 1)]?.path ?? null)
      : room.activePath;
  return {
    ...state,
    rooms: state.rooms.map((entry) =>
      entry.key === key ? { ...entry, files, activePath } : entry,
    ),
  };
}

/**
 * Close a room's window; its tabs stay remembered for the next open.
 * @internal
 */
export function closeViewerRoom(
  state: FileViewerState,
  key: string,
): FileViewerState {
  if (!state.open.includes(key)) return state;
  const windows = { ...state.windows };
  delete windows[key];
  return {
    ...state,
    open: state.open.filter((entry) => entry !== key),
    windows,
  };
}

type StoredRoom = {
  c: string;
  w: string;
  f: { p: string; l?: number }[];
  a?: string;
};

/**
 * What is kept across reloads: each room's tabs, never error notices.
 * @internal
 */
export function serializeFileViewer(state: FileViewerState): string {
  const rooms: StoredRoom[] = state.rooms.map((room) => {
    const files = room.files.filter((file) => !file.error);
    return {
      c: room.connectionId,
      w: room.workspaceId,
      f: files.map((file) => ({
        p: file.path,
        ...(file.line !== undefined ? { l: file.line } : {}),
      })),
      ...(room.activePath && files.some((file) => file.path === room.activePath)
        ? { a: room.activePath }
        : {}),
    };
  });
  return JSON.stringify(rooms.filter((room) => room.f.length));
}

/** @internal */
export function parseFileViewer(raw: string | null): FileViewerState {
  if (!raw) return EMPTY_FILE_VIEWER;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY_FILE_VIEWER;
  }
  if (!Array.isArray(value)) return EMPTY_FILE_VIEWER;
  const rooms: FileViewerRoom[] = [];
  const seen = new Set<string>();
  for (const entry of value.slice(0, FILE_VIEWER_ROOM_LIMIT)) {
    if (!entry || typeof entry !== "object") continue;
    const { c, w, f, a } = entry as Partial<StoredRoom>;
    if (typeof c !== "string" || !c || typeof w !== "string" || !w) continue;
    if (!Array.isArray(f)) continue;
    const key = fileViewerRoomKey(c, w);
    if (seen.has(key)) continue;
    const files: FileViewerFile[] = [];
    for (const file of f) {
      if (!file || !validPath(file.p)) continue;
      if (files.some((existing) => existing.path === file.p)) continue;
      files.push({
        path: file.p,
        ...(Number.isInteger(file.l) && (file.l as number) > 0
          ? { line: file.l }
          : {}),
      });
    }
    if (!files.length) continue;
    const bounded = boundFiles(files, typeof a === "string" ? a : null);
    seen.add(key);
    rooms.push({
      key,
      connectionId: c,
      workspaceId: w,
      files: bounded,
      activePath:
        typeof a === "string" && bounded.some((file) => file.path === a)
          ? a
          : (bounded[bounded.length - 1]?.path ?? null),
    });
  }
  return { rooms, open: [], windows: {} };
}

/**
 * The browser's viewer state: remembered tabs plus the open windows.
 * @internal
 */
export function createFileViewerStore(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
) {
  let state = parseFileViewer(readStorage(storage));
  const listeners = new Set<() => void>();
  const update = (next: FileViewerState) => {
    if (next === state) return;
    const before = serializeFileViewer(state);
    state = next;
    const after = serializeFileViewer(state);
    if (after !== before) writeStorage(storage, after);
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open: (request: FileViewerOpen) => update(openFileInViewer(state, request)),
    select: (key: string, path: string) =>
      update(selectViewerFile(state, key, path)),
    closeFile: (key: string, path: string) =>
      update(closeViewerFile(state, key, path)),
    closeRoom: (key: string) => update(closeViewerRoom(state, key)),
  };
}

export type FileViewerStore = ReturnType<typeof createFileViewerStore>;

function readStorage(storage: Pick<Storage, "getItem"> | null) {
  try {
    return storage?.getItem(FILE_VIEWER_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(storage: Pick<Storage, "setItem"> | null, raw: string) {
  try {
    storage?.setItem(FILE_VIEWER_STORAGE_KEY, raw);
  } catch {
    // A full or blocked storage only forgets the tabs on reload.
  }
}

/**
 * The page's viewer store.
 * @internal
 */
export const fileViewerStore = createFileViewerStore(
  typeof window === "undefined" ? null : worldLocalStorage,
);

/**
 * The page's viewer store; a test or fixture may give its own.
 * @internal
 */
export const FileViewerStoreContext =
  createContext<FileViewerStore>(fileViewerStore);

export function useFileViewerStore(): FileViewerStore {
  return useContext(FileViewerStoreContext);
}

export function useFileViewerState(store: FileViewerStore = fileViewerStore) {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
