/**
 * The file viewer: a window beside the agent that shows files on their own,
 * separate from Chat, so Chat and Terminal stay visible while reading.
 *
 * The navigator and viewer belong to the pane (#1988). Each pane, keyed by
 * its connection and pane id, keeps its own viewer state: open tabs, the
 * selected file, each file's scroll position, the Files tree's expanded
 * folders and the checkout picked in its Files and Changes. A pane is never
 * keyed by an agent's current folder, so a moving working folder never resets it; an agent that
 * finishes or is binned leaves its pane's state with the pane, and a pane
 * that closes takes its state with it (`pruneFileViewer`). Each tab is held
 * by its own absolute path on its connection, read through the room the pane
 * is in.
 *
 * It lives only in the open page's memory (#1988: nothing stored for now), so
 * a reload or another device starts fresh. That includes an edit not saved
 * yet (#2035): its draft stays with its tab until saved or discarded. Each pane shows its own working
 * folder by default; a checkout picked instead lasts until reload.
 *
 * Everything here but the store instance and its hook is pure.
 */
import { createContext, useContext, useSyncExternalStore } from "react";
import type { FileExplorerFolders } from "../../components/FileExplorerDialog";
import { absolutePath } from "../../components/fileExplorerResources";
import { inspectorFileEntry } from "../../components/inspectorCheckout";

/**
 * Panes whose viewer state is kept in page memory, most recently used first.
 * @internal
 */
export const FILE_VIEWER_PANE_LIMIT = 24;
/**
 * Open files (tabs) per pane; the oldest inactive saved one closes first.
 * A tab with unsaved changes never closes by itself: at most this many
 * files have unsaved changes at once (`fileViewerDraftsFull`), so a pane
 * holds at most this many edited tabs and the shown one.
 * @internal
 */
export const FILE_VIEWER_FILE_LIMIT = 12;
/** Expanded Files tree folders kept per pane. @internal */
export const FILE_VIEWER_EXPANDED_LIMIT = 64;
const PATH_LIMIT = 4096;
const ID_LIMIT = 256;
/** A pane id standing for a room that has no pane to own its viewer. */
const ROOM_PANE_PREFIX = "room:";

export type FileViewerFile = {
  /** Absolute path on the pane's host. */
  path: string;
  line?: number;
  fragment?: string;
  /** Why the file could not be opened. */
  error?: string;
  /** How far the file was scrolled, in pixels. */
  scroll?: number;
  /**
   * A Library item: read and saved through the host's Library, not Files.
   * Its tab is still held by the entry's absolute path, so the same file
   * opened from Files is this tab; the way it is read stays the one it
   * first opened with, so its draft and base never change hands.
   */
  library?: FileViewerLibraryItem;
  /** Not a file: the Library's rules page for the pane's project. */
  rules?: true;
  /** The text being edited, until saved or discarded (page memory only). */
  draft?: FileViewerDraft;
};

/** A Library entry: its source and path on the pane's host. */
export type FileViewerLibraryItem = { sourceId: string; path: string };

/**
 * An edit in progress. `base` names the text it started from (the file's
 * fingerprint, or a Library item's revision), so a save is refused when the
 * file changed since; `original` is that text, so unsaved changes show.
 */
type FileViewerDraft = {
  text: string;
  original: string;
  base: string;
  /** The editor shows; false shows the rendered file with the draft text. */
  editing: boolean;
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
  /** The checkout picked in the pane's Files and Changes, until reload. */
  worktree?: string;
  /** The navigator's side: Files (absent) or the host's Library. */
  side?: "files" | "library";
  /**
   * The Files side's top folder: a room (project) on the pane's host by its
   * id. Absent shows the pane's own room.
   */
  root?: string;
  /**
   * The Library side's project, by the Library's project id, or
   * `FILE_VIEWER_ALL_PROJECTS`. Absent shows the pane's agent's project.
   */
  libraryProject?: string;
  /**
   * The navigator was shown or hidden by hand; absent, it shows when the
   * viewer is wide enough and hides on a narrow one (a phone's sheet).
   */
  navigator?: boolean;
};

/** The Library side's choice standing for every project. */
export const FILE_VIEWER_ALL_PROJECTS = "all";
/** The tab holding the Library's rules page; never a file's path. */
export const FILE_VIEWER_RULES_TAB = "library:rules";

type FileViewerState = {
  /** Every pane with viewer state, most recently used first. */
  panes: readonly FileViewerPane[];
  /** Panes whose viewer window is open, oldest first. */
  open: readonly string[];
  /**
   * Per open pane: the window it opened beside, a raise counter, and when a
   * file last opened in it (higher is later, among the open windows).
   */
  windows: Readonly<
    Record<string, { besideId?: string; focus: number; opened: number }>
  >;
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
  library?: FileViewerLibraryItem;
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
 * The viewer Spaces docks (#1988): of the `places` with an open viewer (the
 * room the open Inspector shows and the focused room's active pane), the one
 * a file last opened in. An Inspector Files tree open shows beside it even when
 * it shows another room than the focused one, and a later terminal, Chat or
 * Inspector open in the focused room shows that room's file again.
 */
export function spacesFileViewerPane(
  state: FileViewerState,
  places: readonly (FileViewerPaneRef | null | undefined)[],
): FileViewerPane | undefined {
  let latest: string | undefined;
  for (const place of places) {
    if (!place) continue;
    const key = fileViewerPaneKey(place);
    const window = state.windows[key];
    if (!state.open.includes(key) || !window) continue;
    if (!latest || window.opened > (state.windows[latest]?.opened ?? 0))
      latest = key;
  }
  return latest ? state.panes.find((pane) => pane.key === latest) : undefined;
}

/**
 * The absolute path a file is held by: an absolute path as it is, a relative
 * one from the room's folder it was opened in.
 */
export function fileViewerPath(path: string, root?: string | null): string {
  return root ? absolutePath(root, inspectorFileEntry(path)) : path;
}

/** Whether the file has changes not saved yet. */
export function fileViewerDirty(file: Pick<FileViewerFile, "draft">): boolean {
  return Boolean(file.draft && file.draft.text !== file.draft.original);
}

/**
 * Whether `path` must wait to be edited: as many other files as the pane
 * keeps already have unsaved changes. Only unsaved changes hold a place, so
 * saving, discarding or closing one frees it; a file with unsaved changes
 * of its own always stays editable.
 */
export function fileViewerDraftsFull(
  pane: Pick<FileViewerPane, "files">,
  path: string,
): boolean {
  let others = 0;
  for (const file of pane.files) {
    if (!fileViewerDirty(file)) continue;
    if (file.path === path) return false;
    others += 1;
  }
  return others >= FILE_VIEWER_FILE_LIMIT;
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
    // Unsaved changes are never dropped: only a saved file closes, and the
    // edited ones are bounded by `fileViewerDraftsFull`.
    const clean = kept.findIndex(
      (file) => file.path !== activePath && !fileViewerDirty(file),
    );
    if (clean < 0) break;
    kept.splice(clean, 1);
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
  const kept = [pane, ...state.panes.filter((entry) => entry.key !== pane.key)];
  // The least recently used pane goes first, but never one with unsaved
  // changes: those leave only when their pane closes (`pruneFileViewer`).
  for (let index = kept.length - 1; kept.length > FILE_VIEWER_PANE_LIMIT; ) {
    if (index <= 0) break;
    if (!kept[index]!.files.some(fileViewerDirty)) kept.splice(index, 1);
    index -= 1;
  }
  return kept;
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
  if (request.path === FILE_VIEWER_RULES_TAB) return state;
  const pane = paneFor(state, request);
  const previous = pane.files.find((entry) => entry.path === request.path);
  // One file, one tab: an open tab keeps the way it is read, whichever
  // entry point opens the same absolute path again.
  const library = previous
    ? previous.library
    : request.library &&
        validId(request.library.sourceId) &&
        validPath(request.library.path)
      ? { sourceId: request.library.sourceId, path: request.library.path }
      : undefined;
  const file: FileViewerFile = {
    path: request.path,
    ...(library ? { library } : {}),
    ...(request.line !== undefined ? { line: request.line } : {}),
    ...(request.fragment ? { fragment: request.fragment } : {}),
    ...(request.error ? { error: request.error } : {}),
    // Reopening a file without a place to jump to keeps where it was read.
    ...(previous?.scroll && request.line === undefined && !request.fragment
      ? { scroll: previous.scroll }
      : {}),
    // Reopening a file keeps its unsaved changes.
    ...(previous?.draft ? { draft: previous.draft } : {}),
  };
  return showTab(state, pane, file, request.besideId);
}

/** Show `file` as the pane's active tab, opening or raising its window. */
function showTab(
  state: FileViewerState,
  pane: FileViewerPane,
  file: FileViewerFile,
  besideId: string | undefined,
): FileViewerState {
  const previous = pane.files.some((entry) => entry.path === file.path);
  const nextFiles = previous
    ? pane.files.map((entry) => (entry.path === file.path ? file : entry))
    : [...pane.files, file];
  const key = pane.key;
  const isOpen = state.open.includes(key);
  const window = state.windows[key];
  const opened =
    Math.max(0, ...Object.values(state.windows).map((entry) => entry.opened)) +
    1;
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
        besideId: window?.besideId ?? besideId,
        focus: (window?.focus ?? 0) + 1,
        opened,
      },
    },
  };
}

/**
 * Open the Library's rules page in the pane's viewer, on the Library side
 * at the pane's agent's project (the agent window's Library button).
 * @internal
 */
export function openLibraryRules(
  state: FileViewerState,
  request: FileViewerPaneRef & { besideId?: string },
): FileViewerState {
  if (!validRef(request)) return state;
  const pane: FileViewerPane = { ...paneFor(state, request), side: "library" };
  // The page follows the agent's project again.
  delete pane.libraryProject;
  return showTab(
    state,
    pane,
    { path: FILE_VIEWER_RULES_TAB, rules: true },
    request.besideId,
  );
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
 * Close a pane's window; its tabs stay for the next open on this page.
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

/** Keep how far a pane's file is scrolled. @internal */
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

function updateFile(
  state: FileViewerState,
  key: string,
  path: string,
  change: (file: FileViewerFile) => FileViewerFile,
): FileViewerState {
  return updatePane(state, key, (pane) => {
    const file = pane.files.find((entry) => entry.path === path);
    if (!file) return pane;
    const next = change(file);
    return next === file
      ? pane
      : {
          ...pane,
          files: pane.files.map((entry) => (entry === file ? next : entry)),
        };
  });
}

/**
 * Start editing the file from `text` (named by `base`), or show its editor
 * again when a draft is already kept.
 * @internal
 */
export function editViewerFile(
  state: FileViewerState,
  key: string,
  path: string,
  text: string,
  base: string,
): FileViewerState {
  if (!base) return state;
  const pane = state.panes.find((entry) => entry.key === key);
  if (!pane) return state;
  const shown = pane.files.find((file) => file.path === path);
  if (!shown || shown.rules || fileViewerDraftsFull(pane, path)) return state;
  return updateFile(state, key, path, (file) =>
    file.draft
      ? file.draft.editing
        ? file
        : { ...file, draft: { ...file.draft, editing: true } }
      : { ...file, draft: { text, original: text, base, editing: true } },
  );
}

/** Keep the edited text. @internal */
export function changeViewerDraft(
  state: FileViewerState,
  key: string,
  path: string,
  text: string,
): FileViewerState {
  const pane = state.panes.find((entry) => entry.key === key);
  if (pane && fileViewerDraftsFull(pane, path)) return state;
  return updateFile(state, key, path, (file) =>
    !file.draft || file.draft.text === text
      ? file
      : { ...file, draft: { ...file.draft, text } },
  );
}

/** Show the editor or the rendered file; the draft stays. @internal */
export function showViewerDraft(
  state: FileViewerState,
  key: string,
  path: string,
  editing: boolean,
): FileViewerState {
  return updateFile(state, key, path, (file) =>
    !file.draft || file.draft.editing === editing
      ? file
      : { ...file, draft: { ...file.draft, editing } },
  );
}

/**
 * The host now holds `text` (named by `base`): it is the draft's new start,
 * and what was typed since the save was sent stays unsaved.
 * @internal
 */
export function savedViewerDraft(
  state: FileViewerState,
  key: string,
  path: string,
  text: string,
  base: string,
): FileViewerState {
  return updateFile(state, key, path, (file) =>
    file.draft
      ? { ...file, draft: { ...file.draft, original: text, base } }
      : file,
  );
}

/**
 * Start the draft again from the host's current text, dropping unsaved
 * changes (Reload), or drop it altogether when `text` is null (Discard).
 * @internal
 */
export function resetViewerDraft(
  state: FileViewerState,
  key: string,
  path: string,
  disk: { text: string; base: string } | null,
): FileViewerState {
  return updateFile(state, key, path, (file) => {
    if (!file.draft) return file;
    if (!disk) {
      const next = { ...file };
      delete next.draft;
      return next;
    }
    return {
      ...file,
      draft: {
        text: disk.text,
        original: disk.text,
        base: disk.base,
        editing: file.draft.editing,
      },
    };
  });
}

/** Keep the pane's Files tree folders that are open. @internal */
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

/** Keep the checkout picked in the pane, until reload. @internal */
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

/** Show another top folder in the pane's navigator. @internal */
export function chooseViewerRoot(
  state: FileViewerState,
  key: string,
  root: string,
): FileViewerState {
  if (!validId(root)) return state;
  return updatePane(state, key, (pane) =>
    pane.root === root ? pane : { ...pane, root },
  );
}

/** Show the navigator's Files or Library side. @internal */
export function chooseViewerSide(
  state: FileViewerState,
  key: string,
  side: "files" | "library",
): FileViewerState {
  return updatePane(state, key, (pane) =>
    (pane.side ?? "files") === side ? pane : { ...pane, side },
  );
}

/** Show another project on the Library side and its rules page. @internal */
export function chooseViewerLibraryProject(
  state: FileViewerState,
  key: string,
  project: string,
): FileViewerState {
  if (!validId(project)) return state;
  return updatePane(state, key, (pane) =>
    pane.libraryProject === project
      ? pane
      : { ...pane, libraryProject: project },
  );
}

/** Show or hide the pane's navigator. @internal */
export function showViewerNavigator(
  state: FileViewerState,
  key: string,
  shown: boolean,
): FileViewerState {
  return updatePane(state, key, (pane) =>
    pane.navigator === shown ? pane : { ...pane, navigator: shown },
  );
}

/**
 * Forget the panes that have closed: those absent from a connection whose
 * every pane is observed now (`livePanes` answers null for a connection that
 * is not, such as one offline or stale, whose panes stay kept).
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

/**
 * The page's viewer state: each pane's viewer plus the open windows, held in
 * memory only.
 * @internal
 */
export function createFileViewerStore() {
  let state = EMPTY_FILE_VIEWER;
  const listeners = new Set<() => void>();
  const update = (next: FileViewerState) => {
    if (next === state) return;
    state = next;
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
    openRules: (request: FileViewerPaneRef & { besideId?: string }) =>
      update(openLibraryRules(state, request)),
    select: (key: string, path: string) =>
      update(selectViewerFile(state, key, path)),
    closeFile: (key: string, path: string) =>
      update(closeViewerFile(state, key, path)),
    closeWindow: (key: string) => update(closeViewerWindow(state, key)),
    scroll: (key: string, path: string, top: number) =>
      update(scrollViewerFile(state, key, path, top)),
    edit: (key: string, path: string, text: string, base: string) =>
      update(editViewerFile(state, key, path, text, base)),
    change: (key: string, path: string, text: string) =>
      update(changeViewerDraft(state, key, path, text)),
    show: (key: string, path: string, editing: boolean) =>
      update(showViewerDraft(state, key, path, editing)),
    saved: (key: string, path: string, text: string, base: string) =>
      update(savedViewerDraft(state, key, path, text, base)),
    reset: (
      key: string,
      path: string,
      disk: { text: string; base: string } | null,
    ) => update(resetViewerDraft(state, key, path, disk)),
    expand: (ref: FileViewerPaneRef, expanded: readonly string[]) =>
      update(expandViewerFolders(state, ref, expanded)),
    chooseWorktree: (ref: FileViewerPaneRef, worktree: string) =>
      update(chooseViewerWorktree(state, ref, worktree)),
    chooseRoot: (key: string, root: string) =>
      update(chooseViewerRoot(state, key, root)),
    chooseSide: (key: string, side: "files" | "library") =>
      update(chooseViewerSide(state, key, side)),
    chooseLibraryProject: (key: string, project: string) =>
      update(chooseViewerLibraryProject(state, key, project)),
    showNavigator: (key: string, shown: boolean) =>
      update(showViewerNavigator(state, key, shown)),
    prune: (livePanes: (connectionId: string) => ReadonlySet<string> | null) =>
      update(pruneFileViewer(state, livePanes)),
  };
}

export type FileViewerStore = ReturnType<typeof createFileViewerStore>;

/**
 * The page's viewer store.
 * @internal
 */
export const fileViewerStore = createFileViewerStore();

/**
 * The page's viewer store; a test or fixture may give its own.
 * @internal
 */
export const FileViewerStoreContext =
  createContext<FileViewerStore>(fileViewerStore);

export function useFileViewerStore(): FileViewerStore {
  return useContext(FileViewerStoreContext);
}

/** The Files tree's open folders, kept for the pane in page memory (#1988). */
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
