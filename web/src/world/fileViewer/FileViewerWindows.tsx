import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clock } from "../../clock";
import { FilePreviewTabs } from "../../components/FilePreviewTabs";
import { InspectorFilePreview } from "../../components/LazyFilePreviewContent";
import {
  absolutePath,
  requestFilePreview,
} from "../../components/fileExplorerResources";
import { OperationalContext } from "../../store";
import type { FileExplorerEntry, FilePreview } from "../../types";
import { useConnectionClient } from "../../useConnectionClient";
import { WorldPanel } from "../windows/WorldPanel";
import type { WorldObject } from "../worldObject";
import {
  livePaneIds,
  useFileViewerState,
  useFileViewerStore,
  type FileViewerPane,
  type FileViewerStore,
} from "./fileViewerState";
import {
  FILE_VIEWER_REFRESH_MS,
  fileViewerReadSpace,
  fileViewerTitle,
  fileViewerUnavailable,
  isMissingFileError,
  keepUnchangedPreview,
  type FileViewerSpace,
} from "./fileViewerRead";
import "./fileViewer.css";

/**
 * A pane that closes takes its viewer state with it: forget the panes absent
 * from a host whose every room and pane World observes now. A host offline,
 * stale or still being read keeps its panes' state.
 */
export function useFileViewerPruning(world: Pick<WorldObject, "hosts">) {
  const store = useFileViewerStore();
  useEffect(() => {
    const live = new Map<string, ReadonlySet<string>>();
    for (const host of world.hosts) {
      if (host.stale || host.hostState !== "active" || !host.spaces.length)
        continue;
      if (host.spaces.some((space) => space.stale || !space.children.length))
        continue;
      live.set(
        host.connectionId,
        livePaneIds(
          host.spaces.flatMap((space) =>
            space.children.map((leaf) => leaf.pane.pane_id),
          ),
          host.spaces.map((space) => space.nativeId),
        ),
      );
    }
    store.prune((connectionId) => live.get(connectionId) ?? null);
  }, [world.hosts, store]);
}

/** Every open file viewer window, one per pane. */
export function FileViewerWindows({
  spaces,
}: {
  spaces: readonly FileViewerSpace[];
}) {
  const store = useFileViewerStore();
  const state = useFileViewerState(store);
  return (
    <>
      {state.open.map((key) => {
        const pane = state.panes.find((entry) => entry.key === key);
        const window = state.windows[key];
        return pane ? (
          <FileViewerWindow
            key={key}
            pane={pane}
            spaces={spaces}
            besideId={window?.besideId}
            focus={window?.focus ?? 0}
            store={store}
          />
        ) : null;
      })}
    </>
  );
}

function FileViewerWindow({
  pane,
  spaces,
  besideId,
  focus,
  store,
}: {
  pane: FileViewerPane;
  spaces: readonly FileViewerSpace[];
  besideId?: string;
  focus: number;
  store: FileViewerStore;
}) {
  const label = fileViewerTitle(pane, spaces);
  const close = useCallback(
    () => store.closeWindow(pane.key),
    [store, pane.key],
  );
  return (
    <WorldPanel
      name={`file-viewer:${pane.key}`}
      label={label}
      besideId={besideId}
      focusKey={focus}
      onClose={close}
    >
      <FileViewerPaneView pane={pane} spaces={spaces} store={store} />
    </WorldPanel>
  );
}

/**
 * One pane's viewer: its tabs and the shown file, read on its own connection
 * through the room the pane is in.
 * @internal
 */
export function FileViewerPaneView({
  pane,
  spaces,
  store,
}: {
  pane: FileViewerPane;
  spaces: readonly FileViewerSpace[];
  store: FileViewerStore;
}) {
  const readSpace = fileViewerReadSpace(pane, spaces);
  // The body owns the last text, so it stays mounted while the room's host
  // goes offline or stale and comes back: only what it may read changes. The
  // provider keeps the room's connection and last generation meanwhile, so
  // nothing is read from another connection.
  const lastGeneration = useRef<number | null>(null);
  if (readSpace) lastGeneration.current = readSpace.generation;
  return (
    <OperationalContext.Provider
      value={{
        connectionId: pane.connectionId,
        runtimeGeneration:
          readSpace?.generation ?? lastGeneration.current ?? -1,
      }}
    >
      <FileViewerBody
        pane={pane}
        readWorkspaceId={readSpace?.nativeId ?? null}
        unavailable={fileViewerUnavailable(pane, spaces)}
        store={store}
      />
    </OperationalContext.Provider>
  );
}

type FileRead = {
  preview: FilePreview | null;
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

function entryFor(
  path: string,
  preview: FilePreview | null,
): FileExplorerEntry {
  return {
    name: path.split(/[\\/]/).pop() || path,
    path,
    type: "file",
    size: preview?.size ?? 0,
    mtime_ms: preview?.mtime_ms ?? 0,
    hidden: false,
  };
}

function FileViewerBody({
  pane,
  readWorkspaceId,
  unavailable,
  store,
}: {
  pane: FileViewerPane;
  readWorkspaceId: string | null;
  /** Why nothing is read now; the last text stays. */
  unavailable: string | null;
  store: FileViewerStore;
}) {
  const client = useConnectionClient();
  const [reads, setReads] = useState<Readonly<Record<string, FileRead>>>({});
  const readsRef = useRef(reads);
  readsRef.current = reads;
  const activePath = pane.activePath;
  const active = pane.files.find((file) => file.path === activePath) ?? null;
  const panelId = `file-viewer-panel-${useMemo(
    () => pane.key.replace(/[^a-z0-9]+/gi, "-"),
    [pane.key],
  )}`;

  const read = useCallback(
    (path: string, refresh: boolean, manual = false) => {
      if (!readWorkspaceId) {
        const reason = unavailable ?? "No open room on this host";
        setReads((current) => ({
          ...current,
          [path]: {
            ...(current[path] ?? NOT_READ),
            loading: false,
            stale: current[path]?.preview ? reason : null,
            error: current[path]?.preview ? null : reason,
          },
        }));
        return;
      }
      if (!client.isCurrent()) {
        setReads((current) => {
          const previous = current[path];
          return {
            ...current,
            [path]: previous?.preview
              ? { ...previous, loading: false, stale: "Host offline" }
              : { ...NOT_READ, loading: false, error: "Host offline" },
          };
        });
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
      requestFilePreview(readWorkspaceId, path, { client, refresh }).then(
        (preview) =>
          setReads((current) => ({
            ...current,
            [path]: {
              preview: keepUnchangedPreview(current[path]?.preview, preview),
              loading: false,
              error: null,
              deleted: false,
              stale: null,
            },
          })),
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
          setReads((current) => {
            const previous = current[path];
            if (!previous?.preview)
              return {
                ...current,
                [path]: {
                  ...NOT_READ,
                  loading: false,
                  error: message,
                  deleted: isMissingFileError(message),
                },
              };
            return {
              ...current,
              [path]: {
                ...previous,
                loading: false,
                refreshing: false,
                deleted: isMissingFileError(message),
                stale: isMissingFileError(message) ? null : message,
              },
            };
          });
        },
      );
    },
    [client, readWorkspaceId, unavailable],
  );

  // Read the shown file when it changes or its connection comes back: a
  // cached text shows at once while the file is read again.
  const readPath = active && !active.error ? active.path : null;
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
  const detailRef = useViewerScroll(
    store,
    pane.key,
    active,
    Boolean(current?.preview),
  );
  return (
    <div className="file-viewer" data-file-viewer={pane.key}>
      <FilePreviewTabs
        tabs={tabs}
        panelId={panelId}
        onSelect={(path) => store.select(pane.key, path)}
        onPin={() => {}}
        onClose={(path) => store.closeFile(pane.key, path)}
        onEmptyFocus={() => {}}
      />
      {active && current ? (
        <div
          ref={detailRef}
          className="file-viewer-detail"
          id={panelId}
          role="tabpanel"
        >
          {current.deleted && current.preview ? (
            <div className="file-viewer-notice" role="status">
              Deleted · showing the last text
            </div>
          ) : current.stale && current.preview ? (
            <div className="file-viewer-notice" role="status">
              {current.stale} · showing the last text
            </div>
          ) : null}
          <InspectorFilePreview
            entry={entryFor(active.path, current.preview)}
            preview={active.error ? null : current.preview}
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
        </div>
      ) : null}
    </div>
  );
}

/** How long scrolling rests before its position is remembered. */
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
 * Each pane's file keeps where it was read: scrolling is remembered with the
 * pane, and showing the file again (another tab, leaving the pane and coming
 * back, a reload) returns there, unless it opens at a line.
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
