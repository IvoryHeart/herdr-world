/**
 * The file viewer: a window beside the agent that shows files on their own,
 * separate from Chat, so Chat and Terminal stay visible while reading.
 *
 * The navigator and viewer belong to the pane (#1988). Each pane, keyed by
 * its connection and pane id, keeps its own viewer state: open tabs, the
 * selected file, each file's scroll position, the Files tree's expanded
 * folders and the chosen worktree. A pane is never keyed by an agent's
 * current folder, so a moving working folder never resets it; an agent that
 * finishes or is binned leaves its pane's state with the pane, and a pane
 * that closes takes its state with it (`pruneFileViewer`). Each tab is held
 * by its own absolute path on its connection, read through the room the pane
 * is in.
 *
 * It is remembered per browser (like open windows, this is presentation, not
 * a World fact): following the owner across devices would be new stored data.
 *
 * Everything here but the store instance and its hook is pure.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
import { worldLocalStorage } from "../../browserStorage";
import type { FileExplorerFolders } from "../../components/FileExplorerDialog";
import { absolutePath } from "../../components/fileExplorerResources";
import { inspectorFileEntry } from "../../components/inspectorCheckout";

/** @internal */
export const FILE_VIEWER_STORAGE_KEY = "fileViewer.v1";
/**
 * Panes whose viewer state is remembered, most recently used first.
 * @internal
 */
export const FILE_VIEWER_PANE_LIMIT = 24;
/**
 * Open files (tabs) per pane; the oldest inactive one closes first.
 * @internal
 */
export const FILE_VIEWER_FILE_LIMIT = 12;
/** Expanded Files tree folders remembered per pane. @internal */
export const FILE_VIEWER_EXPANDED_LIMIT = 64;
const PATH_LIMIT = 4096;
const ID_LIMIT = 256;
/** A pane id standing for a room that has no pane to own its viewer. */
const ROOM_PANE_PREFIX = "room:";

type FileViewerFile = {
  /** Absolute path on the pane's host. */
  path: string;
  line?: number;
  fragment?: string;
  /** Why the file could not be opened (not remembered across reloads). */
  error?: string;
  /** How far the file was scrolled, in pixels. */
  scroll?: number;
};

export type FileViewerPane = {
  key: string;
  connectionId: string;
  /** The pane's id, or `room:<room id>` when no pane owns the open. */
  paneId: string;
  /** The room the pane is in; its files are read through it. */
  workspaceId: string;
  files: readonly FileViewerFile[];
  activePath: string | null;
  /** The pane's Files tree folders that are open. */
  expanded?: readonly string[];
  /** The worktree chosen in the pane's Files and Changes. */
  worktree?: string;
};

type FileViewerState = {
  /** Every remembered pane, most recently used first. */
  panes: readonly FileViewerPane[];
  /** Panes whose viewer window is open, oldest first. */
  open: readonly string[];
  /** Per open pane: the window it opened beside, and a raise counter. */
  windows: Readonly<Record<string, { besideId?: string; focus: number }>>;
};

/** Which pane a request is for: its connection, pane and room. */
export type FileViewerPaneRef = {
  connectionId: string;
  /** The pane's id; without one the room's own viewer is used. */
  paneId?: string;
  workspaceId: string;
};

type FileViewerOpen = FileViewerPaneRef & {
  path: string;
  line?: number;
  fragment?: string;
  error?: string;
  /** The window the viewer opens beside (the agent's), when it opens. */
  besideId?: string;
};

function paneIdFor(ref: FileViewerPaneRef): string {
  return ref.paneId || `${ROOM_PANE_PREFIX}${ref.workspaceId}`;
}

/** @internal */
export function fileViewerPaneKey(ref: FileViewerPaneRef) {
  return JSON.stringify([ref.connectionId, paneIdFor(ref)]);
}

/**
 * The pane whose viewer Spaces shows and opens files in: the room's active
 * pane, or none (the room's own viewer) when the active pane is elsewhere.
 */
export function spacesViewerPaneId(
  panes: readonly { pane_id: string; workspace_id: string }[],
  activePaneId: string | undefined,
  workspaceId: string,
): string | undefined {
  return panes.find(
    (pane) =>
      pane.pane_id === activePaneId && pane.workspace_id === workspaceId,
  )?.pane_id;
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
  panes: [],
  open: [],
  windows: {},
};

function validPath(path: unknown): path is string {
  return (
    typeof path === "string" && path.length > 0 && path.length <= PATH_LIMIT
  );
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= ID_LIMIT;
}

function validRef(ref: FileViewerPaneRef) {
  return (
    validId(ref.connectionId) &&
    validId(ref.workspaceId) &&
    (ref.paneId === undefined || ref.paneId === "" || validId(ref.paneId))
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

function boundExpanded(paths: readonly unknown[]): string[] {
  const kept: string[] = [];
  for (const path of paths) {
    if (typeof path !== "string" || path.length > PATH_LIMIT) continue;
    if (kept.includes(path)) continue;
    kept.push(path);
    if (kept.length >= FILE_VIEWER_EXPANDED_LIMIT) break;
  }
  return kept;
}

function paneFor(
  state: FileViewerState,
  ref: FileViewerPaneRef,
): FileViewerPane {
  const key = fileViewerPaneKey(ref);
  const previous = state.panes.find((pane) => pane.key === key);
  return {
    files: [],
    activePath: null,
    ...previous,
    key,
    connectionId: ref.connectionId,
    paneId: paneIdFor(ref),
    // The pane's latest room: a pane moved to another room reads there.
    workspaceId: ref.workspaceId,
  };
}

function withPane(
  state: FileViewerState,
  pane: FileViewerPane,
): FileViewerState["panes"] {
  return [pane, ...state.panes.filter((entry) => entry.key !== pane.key)].slice(
    0,
    FILE_VIEWER_PANE_LIMIT,
  );
}

function updatePane(
  state: FileViewerState,
  key: string,
  change: (pane: FileViewerPane) => FileViewerPane,
): FileViewerState {
  const pane = state.panes.find((entry) => entry.key === key);
  if (!pane) return state;
  const next = change(pane);
  return next === pane
    ? state
    : {
        ...state,
        panes: state.panes.map((entry) => (entry.key === key ? next : entry)),
      };
}

/**
 * Open a file in its pane's viewer, opening or raising the window.
 * @internal
 */
export function openFileInViewer(
  state: FileViewerState,
  request: FileViewerOpen,
): FileViewerState {
  if (!validPath(request.path) || !validRef(request)) return state;
  const pane = paneFor(state, request);
  const previous = pane.files.find((entry) => entry.path === request.path);
  const file: FileViewerFile = {
    path: request.path,
    ...(request.line !== undefined ? { line: request.line } : {}),
    ...(request.fragment ? { fragment: request.fragment } : {}),
    ...(request.error ? { error: request.error } : {}),
    // Reopening a file without a place to jump to keeps where it was read.
    ...(previous?.scroll && request.line === undefined && !request.fragment
      ? { scroll: previous.scroll }
      : {}),
  };
  const nextFiles = previous
    ? pane.files.map((entry) => (entry === previous ? file : entry))
    : [...pane.files, file];
  const key = pane.key;
  const isOpen = state.open.includes(key);
  const window = state.windows[key];
  return {
    panes: withPane(state, {
      ...pane,
      files: boundFiles(nextFiles, file.path),
      activePath: file.path,
    }),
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
  return updatePane(state, key, (pane) =>
    pane.activePath === path || !pane.files.some((file) => file.path === path)
      ? pane
      : { ...pane, activePath: path },
  );
}

/** Close one tab; closing the last one closes the window. @internal */
export function closeViewerFile(
  state: FileViewerState,
  key: string,
  path: string,
): FileViewerState {
  const pane = state.panes.find((entry) => entry.key === key);
  if (!pane) return state;
  const index = pane.files.findIndex((file) => file.path === path);
  if (index < 0) return state;
  const files = pane.files.filter((file) => file.path !== path);
  const activePath = !files.length
    ? null
    : pane.activePath === path
      ? (files[Math.min(index, files.length - 1)]?.path ?? null)
      : pane.activePath;
  const next = updatePane(state, key, () => ({ ...pane, files, activePath }));
  return files.length ? next : closeViewerWindow(next, key);
}

/**
 * Close a pane's window; its tabs stay remembered for the next open.
 * @internal
 */
export function closeViewerWindow(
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

/** Remember how far a pane's file is scrolled. @internal */
export function scrollViewerFile(
  state: FileViewerState,
  key: string,
  path: string,
  scroll: number,
): FileViewerState {
  const top = Math.max(0, Math.round(scroll));
  return updatePane(state, key, (pane) => {
    const file = pane.files.find((entry) => entry.path === path);
    if (!file || (file.scroll ?? 0) === top) return pane;
    const next: FileViewerFile = { ...file, scroll: top };
    // Once read on, the file no longer jumps back to the line it opened at.
    delete next.line;
    delete next.fragment;
    if (!top) delete next.scroll;
    return {
      ...pane,
      files: pane.files.map((entry) => (entry === file ? next : entry)),
    };
  });
}

/** Remember the pane's Files tree folders that are open. @internal */
export function expandViewerFolders(
  state: FileViewerState,
  ref: FileViewerPaneRef,
  expanded: readonly string[],
): FileViewerState {
  if (!validRef(ref)) return state;
  const paths = boundExpanded(expanded);
  const pane = paneFor(state, ref);
  const known = pane.expanded ?? [];
  // A tree refresh reports the same folders again: keep the pane where it is.
  if (known.length === paths.length && paths.every((p) => known.includes(p)))
    return state;
  return { ...state, panes: withPane(state, { ...pane, expanded: paths }) };
}

/** Remember the worktree chosen in the pane. @internal */
export function chooseViewerWorktree(
  state: FileViewerState,
  ref: FileViewerPaneRef,
  worktree: string,
): FileViewerState {
  if (!validRef(ref) || !validId(worktree)) return state;
  const pane = paneFor(state, ref);
  if (pane.worktree === worktree && state.panes[0]?.key === pane.key)
    return state;
  return { ...state, panes: withPane(state, { ...pane, worktree }) };
}

/**
 * Forget the panes that have closed: those absent from a connection whose
 * every pane is observed now (`livePanes` answers null for a connection that
 * is not, such as one offline or stale, whose panes stay remembered).
 * @internal
 */
export function pruneFileViewer(
  state: FileViewerState,
  livePanes: (connectionId: string) => ReadonlySet<string> | null,
): FileViewerState {
  const gone = new Set<string>();
  for (const pane of state.panes) {
    const live = livePanes(pane.connectionId);
    if (!live) continue;
    const id = pane.paneId.startsWith(ROOM_PANE_PREFIX)
      ? pane.paneId
      : `pane:${pane.paneId}`;
    if (!live.has(id)) gone.add(pane.key);
  }
  if (!gone.size) return state;
  const windows = { ...state.windows };
  for (const key of gone) delete windows[key];
  return {
    panes: state.panes.filter((pane) => !gone.has(pane.key)),
    open: state.open.filter((key) => !gone.has(key)),
    windows,
  };
}

/**
 * The ids `pruneFileViewer` matches: `pane:<id>` for each live pane and
 * `room:<id>` for each live room.
 */
export function livePaneIds(
  panes: readonly string[],
  rooms: readonly string[],
): Set<string> {
  return new Set([
    ...panes.map((id) => `pane:${id}`),
    ...rooms.map((id) => `${ROOM_PANE_PREFIX}${id}`),
  ]);
}

type StoredPane = {
  c: string;
  p?: string;
  w: string;
  f: { p: string; l?: number; s?: number }[];
  a?: string;
  e?: string[];
  t?: string;
};

/**
 * What is kept across reloads: each pane's tabs, scroll, tree and worktree,
 * never error notices.
 * @internal
 */
export function serializeFileViewer(state: FileViewerState): string {
  const panes: StoredPane[] = state.panes.map((pane) => {
    const files = pane.files.filter((file) => !file.error);
    return {
      c: pane.connectionId,
      p: pane.paneId,
      w: pane.workspaceId,
      f: files.map((file) => ({
        p: file.path,
        ...(file.line !== undefined ? { l: file.line } : {}),
        ...(file.scroll ? { s: file.scroll } : {}),
      })),
      ...(pane.activePath && files.some((file) => file.path === pane.activePath)
        ? { a: pane.activePath }
        : {}),
      ...(pane.expanded?.length ? { e: [...pane.expanded] } : {}),
      ...(pane.worktree ? { t: pane.worktree } : {}),
    };
  });
  return JSON.stringify(
    panes.filter((pane) => pane.f.length || pane.e || pane.t),
  );
}

function positive(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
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
  const panes: FileViewerPane[] = [];
  for (const entry of value.slice(0, FILE_VIEWER_PANE_LIMIT)) {
    if (!entry || typeof entry !== "object") continue;
    const { c, p, w, f, a, e, t } = entry as Partial<StoredPane>;
    // An entry from before panes owned the viewer is its room's viewer.
    const ref = { connectionId: c ?? "", workspaceId: w ?? "", paneId: p };
    if (!validRef(ref) || !Array.isArray(f)) continue;
    const key = fileViewerPaneKey(ref);
    if (panes.some((pane) => pane.key === key)) continue;
    const files: FileViewerFile[] = [];
    for (const file of f) {
      if (!file || !validPath(file.p)) continue;
      if (files.some((existing) => existing.path === file.p)) continue;
      files.push({
        path: file.p,
        ...(positive(file.l) ? { line: file.l } : {}),
        ...(positive(file.s) ? { scroll: file.s } : {}),
      });
    }
    const expanded = Array.isArray(e) ? boundExpanded(e) : [];
    const worktree = validId(t) ? t : undefined;
    if (!files.length && !expanded.length && !worktree) continue;
    const bounded = boundFiles(files, typeof a === "string" ? a : null);
    panes.push({
      key,
      connectionId: ref.connectionId,
      paneId: paneIdFor(ref),
      workspaceId: ref.workspaceId,
      files: bounded,
      activePath:
        typeof a === "string" && bounded.some((file) => file.path === a)
          ? a
          : (bounded[bounded.length - 1]?.path ?? null),
      ...(expanded.length ? { expanded } : {}),
      ...(worktree ? { worktree } : {}),
    });
  }
  return { panes, open: [], windows: {} };
}

/**
 * The browser's viewer state: remembered panes plus the open windows.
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
    pane: (ref: FileViewerPaneRef) => {
      const key = fileViewerPaneKey(ref);
      return state.panes.find((pane) => pane.key === key) ?? null;
    },
    open: (request: FileViewerOpen) => update(openFileInViewer(state, request)),
    select: (key: string, path: string) =>
      update(selectViewerFile(state, key, path)),
    closeFile: (key: string, path: string) =>
      update(closeViewerFile(state, key, path)),
    closeWindow: (key: string) => update(closeViewerWindow(state, key)),
    scroll: (key: string, path: string, top: number) =>
      update(scrollViewerFile(state, key, path, top)),
    expand: (ref: FileViewerPaneRef, expanded: readonly string[]) =>
      update(expandViewerFolders(state, ref, expanded)),
    chooseWorktree: (ref: FileViewerPaneRef, worktree: string) =>
      update(chooseViewerWorktree(state, ref, worktree)),
    prune: (livePanes: (connectionId: string) => ReadonlySet<string> | null) =>
      update(pruneFileViewer(state, livePanes)),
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
    // A full or blocked storage only forgets the panes' state on reload.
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

/** The Files tree's open folders, remembered for the pane (#1988). */
export function useViewerTreeFolders(
  pane: FileViewerPaneRef | null,
): FileExplorerFolders | undefined {
  const store = useFileViewerStore();
  if (!pane) return undefined;
  return {
    key: fileViewerPaneKey(pane),
    expanded: store.pane(pane)?.expanded ?? [],
    onChange: (paths) => store.expand(pane, paths),
  };
}

export function useFileViewerState(store: FileViewerStore = fileViewerStore) {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
