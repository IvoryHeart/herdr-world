/**
 * One pane's viewer body: the navigator, the open files as tabs, and the
 * shown file, read on the pane's own connection through the room the pane
 * is in (a Library item through the host's Library). An editable text file
 * switches between its rendered view and the editor (#2035); the draft stays
 * with its tab in page memory and saves through World to the file's host.
 * A file the Library holds says which agents read it, and the Library's
 * rules tab shows the project's rules on one page.
 */
import { PanelLeft } from "lucide-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MemoryTarget } from "../../../../shared/memory";
import { textFingerprint } from "../../../../shared/textFingerprint";
import { clock } from "../../clock";
import { FilePreviewTabs } from "../../components/FilePreviewTabs";
import { InspectorFilePreview } from "../../components/LazyFilePreviewContent";
import {
  absolutePath,
  requestFilePreview,
} from "../../components/fileExplorerResources";
import { lazyWithReload } from "../../lazyWithReload";
import type { FileExplorerEntry, FilePreview } from "../../types";
import { useConnectionClient } from "../../useConnectionClient";
import {
  libraryHosts,
  memoryCatalogState,
  memoryHosts,
  useMemoryStore,
} from "../memory/memoryClient";
import {
  FILE_VIEWER_REFRESH_MS,
  isMissingFileError,
  keepUnchangedPreview,
  type FileViewerSpace,
} from "./fileViewerRead";
import {
  fileViewerReadOnly,
  libraryReadOnly,
  readLibraryItem,
  saveLibraryItem,
  saveViewerFile,
  type FileViewerSaveFailure,
} from "./fileViewerSave";
import type { LibraryFile } from "./fileViewerLibraryModel";
import {
  FILE_VIEWER_RULES_TAB,
  fileViewerDirty,
  fileViewerDraftsFull,
  type FileViewerFile,
  type FileViewerPane,
  type FileViewerStore,
} from "./fileViewerState";

const LazyFileViewerEditor = lazyWithReload(
  "file-viewer-editor",
  () => import("./FileViewerEditor"),
);
const LazyFileViewerNavigator = lazyWithReload(
  "file-viewer-navigator",
  () => import("./FileViewerNavigator"),
);
const LazyFileViewerLibrary = lazyWithReload(
  "file-viewer-library",
  () => import("./FileViewerLibrary"),
);
const TAB_LABELS: ReadonlyMap<string, string> = new Map([
  [FILE_VIEWER_RULES_TAB, "Rules"],
]);

type FileRead = {
  preview: FilePreview | null;
  /** A Library item's revision, which its save names. */
  revision?: string;
  loading: boolean;
  error: string | null;
  /** The file was there and is gone now; the last text stays. */
  deleted: boolean;
  /** The last read failed for another reason; the last text stays. */
  stale: string | null;
  /** A refresh the user asked for is being read. */
  refreshing?: boolean;
};

const NOT_READ: FileRead = {
  preview: null,
  loading: true,
  error: null,
  deleted: false,
  stale: null,
};

function fileName(path: string) {
  return path.split(/[\\/]/).pop() || path;
}

function entryFor(
  path: string,
  preview: FilePreview | null,
): FileExplorerEntry {
  return {
    name: fileName(path),
    path,
    type: "file",
    size: preview?.size ?? 0,
    mtime_ms: preview?.mtime_ms ?? 0,
    hidden: false,
  };
}

/** The text a read names: a Library item's revision, else its fingerprint. */
function diskBaseOf(file: FileViewerFile | null, read: FileRead | null) {
  if (!file || !read?.preview) return null;
  if (file.library) return read.revision ?? null;
  const text = read.preview.text;
  return typeof text === "string" ? textFingerprint(text) : null;
}

export function FileViewerBody({
  pane,
  rooms,
  readWorkspaceId,
  unavailable,
  store,
}: {
  pane: FileViewerPane;
  /** The published rooms on the pane's host, for the navigator. */
  rooms: readonly FileViewerSpace[];
  readWorkspaceId: string | null;
  /** Why nothing is read now; the last text stays. */
  unavailable: string | null;
  store: FileViewerStore;
}) {
  const client = useConnectionClient();
  useMemoryStore();
  // The host's Library, on the connection and generation World publishes.
  const memoryHost = memoryHosts().find(
    (host) => host.connection_id === pane.connectionId,
  );
  const libraryGeneration = memoryHost?.connection_generation;
  const libraryTarget = useMemo<MemoryTarget | null>(
    () =>
      libraryGeneration === undefined
        ? null
        : {
            connection_id: pane.connectionId,
            connection_generation: libraryGeneration,
          },
    [pane.connectionId, libraryGeneration],
  );
  const libraryOffered = libraryHosts().some(
    (host) => host.connection_id === pane.connectionId,
  );
  const libraryHostReason = libraryTarget
    ? memoryCatalogState(libraryTarget)?.catalog?.read_only_reason
    : undefined;

  const [reads, setReads] = useState<Readonly<Record<string, FileRead>>>({});
  const readsRef = useRef(reads);
  readsRef.current = reads;
  const filesRef = useRef(pane.files);
  filesRef.current = pane.files;
  /** Per file, how many saves landed: a read begun before one is dropped. */
  const saves = useRef(new Map<string, number>());
  const activePath = pane.activePath;
  const active = pane.files.find((file) => file.path === activePath) ?? null;
  const rulesShown = Boolean(active?.rules);
  const panelId = `file-viewer-panel-${useMemo(
    () => pane.key.replace(/[^a-z0-9]+/gi, "-"),
    [pane.key],
  )}`;

  const read = useCallback(
    (path: string, refresh: boolean, manual = false) => {
      const library = filesRef.current.find(
        (file) => file.path === path,
      )?.library;
      const reason = library
        ? libraryTarget
          ? null
          : "The Library is not available on this host now"
        : !readWorkspaceId
          ? (unavailable ?? "No open room on this host")
          : !client.isCurrent()
            ? "Host offline"
            : null;
      if (reason) {
        setReads((current) => ({
          ...current,
          [path]: {
            ...(current[path] ?? NOT_READ),
            loading: false,
            refreshing: false,
            stale: current[path]?.preview ? reason : null,
            error: current[path]?.preview ? null : reason,
          },
        }));
        return;
      }
      if (manual)
        setReads((current) => ({
          ...current,
          [path]: { ...(current[path] ?? NOT_READ), refreshing: true },
        }));
      else if (!refresh)
        setReads((current) =>
          current[path]?.preview
            ? current
            : { ...current, [path]: { ...NOT_READ } },
        );
      const saved = saves.current.get(path) ?? 0;
      const job: Promise<{ preview: FilePreview; revision?: string }> =
        library && libraryTarget
          ? readLibraryItem(libraryTarget, library)
          : requestFilePreview(readWorkspaceId!, path, {
              client,
              refresh,
            }).then((preview) => ({ preview }));
      job.then(
        ({ preview, revision }) => {
          // A save landed meanwhile: this text is older than the host's.
          if ((saves.current.get(path) ?? 0) !== saved) return;
          setReads((current) => ({
            ...current,
            [path]: {
              preview: keepUnchangedPreview(current[path]?.preview, preview),
              ...(revision ? { revision } : {}),
              loading: false,
              error: null,
              deleted: false,
              stale: null,
            },
          }));
        },
        (error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error);
          if (/superseded|connection changed/i.test(message)) {
            setReads((current) =>
              current[path]?.refreshing
                ? {
                    ...current,
                    [path]: { ...current[path], refreshing: false },
                  }
                : current,
            );
            return;
          }
          const missing =
            isMissingFileError(message) || /not.found/i.test(message);
          setReads((current) => {
            const previous = current[path];
            if (!previous?.preview)
              return {
                ...current,
                [path]: {
                  ...NOT_READ,
                  loading: false,
                  error: message,
                  deleted: missing,
                },
              };
            return {
              ...current,
              [path]: {
                ...previous,
                loading: false,
                refreshing: false,
                deleted: missing,
                stale: missing ? null : message,
              },
            };
          });
        },
      );
    },
    [client, readWorkspaceId, unavailable, libraryTarget],
  );

  // Read the shown file when it changes or its connection comes back: a
  // cached text shows at once while the file is read again.
  const readPath =
    active && !active.error && !active.rules ? active.path : null;
  useEffect(() => {
    if (!readPath) return;
    if (!readsRef.current[readPath]?.preview) read(readPath, false);
    read(readPath, true);
  }, [readPath, read]);

  // While shown, look again so a changed file refreshes and a deleted one
  // says so.
  useEffect(() => {
    if (!readPath) return;
    const path = readPath;
    const timer = clock.setInterval(() => {
      if (globalThis.document?.visibilityState === "hidden") return;
      read(path, true);
    }, FILE_VIEWER_REFRESH_MS);
    return () => clock.clearInterval(timer);
  }, [readPath, read]);

  const dirtyPaths = useMemo(
    () => new Set(pane.files.filter(fileViewerDirty).map((file) => file.path)),
    [pane.files],
  );
  const tabs = useMemo(
    () => ({
      paths: pane.files.map((file) => file.path),
      activePath,
      previewPath: null,
    }),
    [pane.files, activePath],
  );
  const current = active ? (reads[active.path] ?? NOT_READ) : null;
  const openFile = useCallback(
    (path: string, fragment?: string) => {
      const root = current?.preview?.root ?? "";
      store.open({
        connectionId: pane.connectionId,
        paneId: pane.paneId,
        workspaceId: pane.workspaceId,
        path: root ? absolutePath(root, entryFor(path, null)) : path,
        fragment,
      });
    },
    [store, pane, current?.preview?.root],
  );
  const mainRef = useRef<HTMLDivElement>(null);
  // On a narrow viewer the navigator covers the file: opening one shows it.
  const uncover = useCallback(() => {
    if (mainRef.current && !mainRef.current.offsetParent)
      store.showNavigator(pane.key, false);
  }, [store, pane.key]);
  const openAbsolute = useCallback(
    (
      path: string,
      options: { line?: number; fragment?: string; error?: string },
    ) => {
      store.open({
        connectionId: pane.connectionId,
        paneId: pane.paneId,
        workspaceId: pane.workspaceId,
        path,
        ...options,
      });
      uncover();
    },
    [store, pane.connectionId, pane.paneId, pane.workspaceId, uncover],
  );
  // A Library file opens as the tab for its absolute path: the same tab
  // Files opens, read through whichever opened it first.
  const openLibrary = useCallback(
    (file: LibraryFile) => {
      store.open({
        connectionId: pane.connectionId,
        paneId: pane.paneId,
        workspaceId: pane.workspaceId,
        path: file.path,
        library: { sourceId: file.source.id, path: file.entry.path },
      });
      uncover();
    },
    [store, pane.connectionId, pane.paneId, pane.workspaceId, uncover],
  );
  const openRules = useCallback(() => {
    store.openRules({
      connectionId: pane.connectionId,
      paneId: pane.paneId,
      workspaceId: pane.workspaceId,
    });
    uncover();
  }, [store, pane.connectionId, pane.paneId, pane.workspaceId, uncover]);

  const edit = useFileViewerEdit({
    pane,
    active: rulesShown ? null : active,
    current: rulesShown ? null : current,
    store,
    readWorkspaceId,
    unavailable,
    libraryTarget,
    libraryHostReason,
    client,
    read,
    saves,
    setReads,
  });

  const detailRef = useViewerScroll(
    store,
    pane.key,
    active,
    Boolean(current?.preview) && !edit.editing,
  );

  // Leaving the page drops unsaved changes: the browser asks first.
  const anyDirty = dirtyPaths.size > 0;
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  const closeFile = (path: string) => {
    if (
      dirtyPaths.has(path) &&
      !window.confirm(`Close ${fileName(path)} without saving your changes?`)
    )
      return;
    store.closeFile(pane.key, path);
  };

  const root =
    pane.root && rooms.some((room) => room.nativeId === pane.root)
      ? pane.root
      : pane.workspaceId;
  const side = pane.side === "library" && libraryOffered ? "library" : "files";
  const navigator =
    pane.navigator === undefined ? "auto" : pane.navigator ? "shown" : "hidden";
  const navRef = useRef<HTMLDivElement>(null);
  const toggleNavigator = () => {
    // Shown now, by hand or because the viewer is wide: hide it, and back.
    const visible = Boolean(navRef.current?.offsetParent);
    store.showNavigator(pane.key, !visible);
  };

  return (
    <div
      className={`file-viewer has-navigator is-navigator-${navigator}`}
      data-file-viewer={pane.key}
    >
      <div className="file-viewer-side" ref={navRef}>
        <Suspense
          fallback={<p className="file-viewer-tree-note">Loading files…</p>}
        >
          <LazyFileViewerNavigator
            pane={pane}
            rooms={rooms}
            library={libraryOffered ? libraryTarget : null}
            side={side}
            root={root}
            activePath={activePath}
            onSide={(next) => store.chooseSide(pane.key, next)}
            onRoot={(next) => store.chooseRoot(pane.key, next)}
            onLibraryProject={(next) =>
              store.chooseLibraryProject(pane.key, next)
            }
            onOpenFile={openAbsolute}
            onOpenLibrary={openLibrary}
            onRules={openRules}
          />
        </Suspense>
      </div>
      <div className="file-viewer-main" ref={mainRef}>
        <div className="file-viewer-tabs-row">
          <button
            type="button"
            className="file-viewer-icon-button"
            aria-label="Show or hide the navigator"
            title="Navigator"
            onClick={toggleNavigator}
          >
            <PanelLeft size={15} aria-hidden="true" />
          </button>
          <FilePreviewTabs
            tabs={tabs}
            panelId={panelId}
            dirty={dirtyPaths}
            labels={TAB_LABELS}
            onSelect={(path) => store.select(pane.key, path)}
            onPin={() => {}}
            onClose={closeFile}
            onEmptyFocus={() => {}}
          />
        </div>
        {active && rulesShown ? (
          <div
            className="file-viewer-detail file-viewer-library-page"
            id={panelId}
            role="tabpanel"
          >
            {libraryTarget && libraryOffered ? (
              <Suspense
                fallback={
                  <p className="file-viewer-empty">Reading the Library…</p>
                }
              >
                <LazyFileViewerLibrary
                  part="page"
                  pane={pane}
                  target={libraryTarget}
                  onOpen={openLibrary}
                />
              </Suspense>
            ) : (
              <p className="file-viewer-empty" role="status">
                The Library is not available on this host now.
              </p>
            )}
          </div>
        ) : active && current ? (
          <div
            ref={detailRef}
            className="file-viewer-detail"
            id={panelId}
            role="tabpanel"
          >
            {edit.bar}
            {libraryTarget && libraryOffered && !active.error ? (
              <Suspense fallback={null}>
                <LazyFileViewerLibrary
                  part="readBy"
                  target={libraryTarget}
                  path={active.path}
                />
              </Suspense>
            ) : null}
            {current.deleted && current.preview ? (
              <div className="file-viewer-notice" role="status">
                Deleted · showing the last text
              </div>
            ) : current.stale && current.preview ? (
              <div className="file-viewer-notice" role="status">
                {current.stale} · showing the last text
              </div>
            ) : null}
            {edit.editing && active.draft ? (
              <Suspense
                fallback={
                  <div className="file-viewer-notice" role="status">
                    Loading the editor…
                  </div>
                }
              >
                <LazyFileViewerEditor
                  key={active.path}
                  text={active.draft.text}
                  revision={edit.epoch}
                  path={active.path}
                  line={active.line}
                  onChange={(text) => store.change(pane.key, active.path, text)}
                  onSave={edit.save}
                />
              </Suspense>
            ) : (
              <InspectorFilePreview
                entry={entryFor(active.path, current.preview)}
                preview={active.error ? null : edit.shownPreview}
                loading={
                  !active.error &&
                  ((current.loading && !current.preview) ||
                    Boolean(current.refreshing))
                }
                error={active.error ?? (current.preview ? null : current.error)}
                unopened={Boolean(active.error)}
                line={active.line}
                fragment={active.fragment}
                host
                onOpenFile={openFile}
                onRefresh={() => read(active.path, true, true)}
              />
            )}
          </div>
        ) : !pane.files.length ? (
          <p className="file-viewer-empty">
            Open a file from the navigator to read or edit it here.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The shown file's edit: its bar (View/Edit, Save, Discard, read-only
 * reason), the changed-on-disk warning, and the save through World.
 */
function useFileViewerEdit({
  pane,
  active,
  current,
  store,
  readWorkspaceId,
  unavailable,
  libraryTarget,
  libraryHostReason,
  client,
  read,
  saves,
  setReads,
}: {
  pane: FileViewerPane;
  active: FileViewerFile | null;
  current: FileRead | null;
  store: FileViewerStore;
  readWorkspaceId: string | null;
  unavailable: string | null;
  libraryTarget: MemoryTarget | null;
  libraryHostReason: string | undefined;
  client: ReturnType<typeof useConnectionClient>;
  read: (path: string, refresh: boolean, manual?: boolean) => void;
  saves: React.MutableRefObject<Map<string, number>>;
  setReads: React.Dispatch<
    React.SetStateAction<Readonly<Record<string, FileRead>>>
  >;
}) {
  const [saving, setSaving] = useState<string | null>(null);
  const [notices, setNotices] = useState<Readonly<Record<string, string>>>({});
  /** Per file, bumped when its draft is replaced, so the editor reloads. */
  const [epochs, setEpochs] = useState<Readonly<Record<string, number>>>({});
  const path = active?.path ?? null;
  const draft = active?.draft ?? null;
  const dirty = active ? fileViewerDirty(active) : false;
  const preview = current?.preview ?? null;
  const diskText = preview?.text ?? null;
  const diskBase = useMemo(
    () => diskBaseOf(active, current),
    // The base changes only with the read text or revision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [Boolean(active?.library), current?.preview, current?.revision],
  );
  const readOnly = active?.error
    ? "Not opened"
    : active?.library
      ? preview
        ? libraryReadOnly(active.library, libraryHostReason)
        : "Not read yet"
      : fileViewerReadOnly(preview);
  const changed = Boolean(draft && diskBase && diskBase !== draft.base);
  const note = (file: string, text: string | null) =>
    setNotices((all) => {
      const next = { ...all };
      if (text) next[file] = text;
      else delete next[file];
      return next;
    });
  const bump = (file: string) =>
    setEpochs((all) => ({ ...all, [file]: (all[file] ?? 0) + 1 }));

  // A draft with nothing unsaved follows the file on disk without asking.
  useEffect(() => {
    if (!path || !changed || dirty || diskText === null || !diskBase) return;
    store.reset(pane.key, path, { text: diskText, base: diskBase });
    bump(path);
  }, [path, changed, dirty, diskText, diskBase, store, pane.key]);

  const save = useCallback(async () => {
    if (!active || !draft || saving || readOnly) return;
    const file = active.path;
    const text = draft.text;
    setSaving(file);
    note(file, null);
    let result: { base: string } | FileViewerSaveFailure;
    if (active.library)
      result = libraryTarget
        ? await saveLibraryItem(libraryTarget, active.library, text, draft.base)
        : { changed: false, message: "The Library is not available now" };
    else if (readWorkspaceId && client.isCurrent())
      result = await saveViewerFile(
        client,
        readWorkspaceId,
        file,
        text,
        draft.base,
      );
    else
      result = {
        changed: false,
        message: unavailable ?? "The host is offline",
      };
    setSaving(null);
    if ("base" in result) {
      const base = result.base;
      saves.current.set(file, (saves.current.get(file) ?? 0) + 1);
      setReads((all) => {
        const previous = all[file];
        if (!previous?.preview) return all;
        return {
          ...all,
          [file]: {
            ...previous,
            preview: {
              ...previous.preview,
              text,
              size: new TextEncoder().encode(text).length,
            },
            ...(active.library ? { revision: base } : {}),
            deleted: false,
            stale: null,
          },
        };
      });
      store.saved(pane.key, file, text, base);
      note(file, "Saved");
    } else {
      note(
        file,
        result.changed
          ? "Not saved: the file changed on disk since you opened it."
          : `Not saved: ${result.message}`,
      );
      if (result.changed) read(file, true);
    }
  }, [
    active,
    draft,
    saving,
    readOnly,
    libraryTarget,
    readWorkspaceId,
    client,
    unavailable,
    saves,
    setReads,
    store,
    pane.key,
    read,
  ]);

  // Unsaved drafts are never dropped, so a new edit waits for a free place;
  // a saved draft holds none and shows its file until one is free.
  const draftsFull = active ? fileViewerDraftsFull(pane, active.path) : false;
  const editing = Boolean(draft?.editing && !readOnly && !draftsFull);
  const shownPreview = useMemo(
    () =>
      preview && draft && preview.text !== draft.text
        ? { ...preview, text: draft.text }
        : preview,
    [preview, draft],
  );
  const epoch = `${path ?? ""}:${path ? (epochs[path] ?? 0) : 0}`;
  const notice = path ? notices[path] : undefined;

  // Read-only images and folders need no bar; a big text or a Library note
  // that cannot be edited says why.
  const showBar =
    Boolean(active && preview) &&
    (!readOnly ||
      Boolean(draft) ||
      (typeof preview?.text === "string" && !preview?.binary));
  const bar =
    showBar && active ? (
      <div className="file-viewer-editbar">
        {readOnly && !draft ? (
          <span className="file-viewer-readonly">{readOnly}</span>
        ) : (
          <>
            <div
              className="file-viewer-switch"
              role="group"
              aria-label="Show the file"
            >
              <button
                type="button"
                aria-pressed={!editing}
                onClick={() => store.show(pane.key, active.path, false)}
              >
                View
              </button>
              <button
                type="button"
                aria-pressed={editing}
                disabled={Boolean(readOnly) || draftsFull}
                title={draftsFull ? DRAFTS_FULL : undefined}
                onClick={() => {
                  if (draft) store.show(pane.key, active.path, true);
                  else if (diskText !== null && diskBase)
                    store.edit(pane.key, active.path, diskText, diskBase);
                }}
              >
                Edit
              </button>
            </div>
            {draft ? (
              <>
                <button
                  type="button"
                  className="file-viewer-save"
                  disabled={!dirty || saving === active.path}
                  title="Save (Ctrl+S)"
                  onClick={() => void save()}
                >
                  {saving === active.path ? "Saving…" : "Save"}
                </button>
                {dirty ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Discard your changes to ${fileName(active.path)}?`,
                        )
                      )
                        return;
                      store.reset(pane.key, active.path, null);
                      bump(active.path);
                      note(active.path, null);
                    }}
                  >
                    Discard
                  </button>
                ) : null}
              </>
            ) : null}
            <span className="file-viewer-save-status" role="status">
              {dirty
                ? "Unsaved changes"
                : draftsFull
                  ? DRAFTS_FULL
                  : (notice ?? "")}
            </span>
          </>
        )}
        {changed && dirty && draft ? (
          <div className="file-viewer-conflict" role="alert">
            <span>This file changed on disk since you opened it.</span>
            <button
              type="button"
              onClick={() => {
                if (diskText === null || !diskBase) return;
                store.reset(pane.key, active.path, {
                  text: diskText,
                  base: diskBase,
                });
                bump(active.path);
                note(active.path, null);
              }}
            >
              Reload (drop mine)
            </button>
            <button
              type="button"
              onClick={() => {
                if (diskText === null || !diskBase) return;
                // Saving next replaces the text on disk with yours.
                store.saved(pane.key, active.path, diskText, diskBase);
                note(active.path, null);
              }}
            >
              Keep mine
            </button>
          </div>
        ) : dirty && notice && notice !== "Saved" ? (
          <div className="file-viewer-conflict" role="alert">
            {notice}
          </div>
        ) : null}
      </div>
    ) : null;

  return { bar, editing, epoch, save, shownPreview };
}

const DRAFTS_FULL = "Save or discard a file first to edit another";

/** How long scrolling rests before its position is kept. */
const SCROLL_REMEMBER_MS = 250;
/** Frames a restored position waits for the file's text to lay out. */
const SCROLL_RESTORE_FRAMES = 30;

function scrollerIn(root: HTMLElement): HTMLElement | null {
  const code = root.querySelector<HTMLElement>(".cm-scroller");
  if (code) return code;
  const queue: HTMLElement[] = [root];
  while (queue.length) {
    const element = queue.shift()!;
    if (element.scrollHeight > element.clientHeight) {
      const overflow = getComputedStyle(element).overflowY;
      if (overflow === "auto" || overflow === "scroll") return element;
    }
    queue.push(...(Array.from(element.children) as HTMLElement[]));
  }
  return null;
}

/**
 * Each pane's file keeps where it was read: scrolling is kept with the pane
 * in page memory, and showing the file again (another tab, leaving the pane
 * and coming back) returns there, unless it opens at a line.
 */
function useViewerScroll(
  store: FileViewerStore,
  key: string,
  active: FileViewerPane["files"][number] | null,
  shown: boolean,
) {
  const [detail, setDetail] = useState<HTMLDivElement | null>(null);
  const path = active?.path ?? null;
  const restore =
    active && !active.line && !active.fragment ? (active.scroll ?? 0) : 0;
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  useEffect(() => {
    if (!detail || !path || !shown) return;
    let frame: number | null = null;
    let frames = 0;
    let restoring = restoreRef.current > 0;
    const apply = () => {
      frame = null;
      const scroller = scrollerIn(detail);
      const top = restoreRef.current;
      if (
        scroller &&
        (scroller.scrollHeight - scroller.clientHeight >= top ||
          ++frames >= SCROLL_RESTORE_FRAMES)
      ) {
        scroller.scrollTop = top;
        restoring = false;
        return;
      }
      if (frames < SCROLL_RESTORE_FRAMES)
        frame = clock.requestAnimationFrame(apply);
      else restoring = false;
    };
    if (restoring) frame = clock.requestAnimationFrame(apply);
    let timer: number | undefined;
    let pending: number | null = null;
    const remember = () => {
      timer = undefined;
      if (pending !== null) store.scroll(key, path, pending);
      pending = null;
    };
    const onScroll = (event: Event) => {
      if (restoring) return;
      // The file's own vertical scroller, not a wide code block in it.
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        target.scrollHeight <= target.clientHeight
      )
        return;
      pending = target.scrollTop;
      clock.clearTimeout(timer);
      timer = clock.setTimeout(remember, SCROLL_REMEMBER_MS);
    };
    detail.addEventListener("scroll", onScroll, true);
    return () => {
      detail.removeEventListener("scroll", onScroll, true);
      if (frame !== null) clock.cancelAnimationFrame(frame);
      clock.clearTimeout(timer);
      remember();
    };
  }, [detail, store, key, path, shown]);
  return setDetail;
}
