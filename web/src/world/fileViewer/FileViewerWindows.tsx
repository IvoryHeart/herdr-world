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
import {
  useFileViewerState,
  useFileViewerStore,
  type FileViewerRoom,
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

/** Every open file viewer window, one per room. */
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
        const room = state.rooms.find((entry) => entry.key === key);
        const window = state.windows[key];
        return room ? (
          <FileViewerWindow
            key={key}
            room={room}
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
  room,
  spaces,
  besideId,
  focus,
  store,
}: {
  room: FileViewerRoom;
  spaces: readonly FileViewerSpace[];
  besideId?: string;
  focus: number;
  store: FileViewerStore;
}) {
  const label = fileViewerTitle(room, spaces);
  const close = useCallback(() => store.closeRoom(room.key), [store, room.key]);
  return (
    <WorldPanel
      name={`file-viewer:${room.key}`}
      label={label}
      besideId={besideId}
      focusKey={focus}
      onClose={close}
    >
      <FileViewerRoomView room={room} spaces={spaces} store={store} />
    </WorldPanel>
  );
}

/**
 * One room's viewer: its tabs and the shown file, read on its own connection.
 * @internal
 */
export function FileViewerRoomView({
  room,
  spaces,
  store,
}: {
  room: FileViewerRoom;
  spaces: readonly FileViewerSpace[];
  store: FileViewerStore;
}) {
  const readSpace = fileViewerReadSpace(room, spaces);
  // The body owns the last text, so it stays mounted while the room's host
  // goes offline or stale and comes back: only what it may read changes. The
  // provider keeps the room's connection and last generation meanwhile, so
  // nothing is read from another connection.
  const lastGeneration = useRef<number | null>(null);
  if (readSpace) lastGeneration.current = readSpace.generation;
  return (
    <OperationalContext.Provider
      value={{
        connectionId: room.connectionId,
        runtimeGeneration:
          readSpace?.generation ?? lastGeneration.current ?? -1,
      }}
    >
      <FileViewerBody
        room={room}
        readWorkspaceId={readSpace?.nativeId ?? null}
        unavailable={fileViewerUnavailable(room, spaces)}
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
  room,
  readWorkspaceId,
  unavailable,
  store,
}: {
  room: FileViewerRoom;
  readWorkspaceId: string | null;
  /** Why nothing is read now; the last text stays. */
  unavailable: string | null;
  store: FileViewerStore;
}) {
  const client = useConnectionClient();
  const [reads, setReads] = useState<Readonly<Record<string, FileRead>>>({});
  const readsRef = useRef(reads);
  readsRef.current = reads;
  const activePath = room.activePath;
  const active = room.files.find((file) => file.path === activePath) ?? null;
  const panelId = `file-viewer-panel-${useMemo(
    () => room.key.replace(/[^a-z0-9]+/gi, "-"),
    [room.key],
  )}`;

  const read = useCallback(
    (path: string, refresh: boolean) => {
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
      if (!refresh)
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
          if (/superseded|connection changed/i.test(message)) return;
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

  // Read the shown file when it changes or its connection comes back.
  const readPath = active && !active.error ? active.path : null;
  useEffect(() => {
    if (!readPath) return;
    read(readPath, Boolean(readsRef.current[readPath]?.preview));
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
      paths: room.files.map((file) => file.path),
      activePath,
      previewPath: null,
    }),
    [room.files, activePath],
  );
  const current = active ? (reads[active.path] ?? NOT_READ) : null;
  const openFile = useCallback(
    (path: string, fragment?: string) => {
      const root = current?.preview?.root ?? "";
      store.open({
        connectionId: room.connectionId,
        workspaceId: room.workspaceId,
        path: root ? absolutePath(root, entryFor(path, null)) : path,
        fragment,
      });
    },
    [store, room.connectionId, room.workspaceId, current?.preview?.root],
  );
  return (
    <div className="file-viewer" data-file-viewer={room.key}>
      <FilePreviewTabs
        tabs={tabs}
        panelId={panelId}
        onSelect={(path) => store.select(room.key, path)}
        onPin={() => {}}
        onClose={(path) => store.closeFile(room.key, path)}
        onEmptyFocus={() => {}}
      />
      {active && current ? (
        <div className="file-viewer-detail" id={panelId} role="tabpanel">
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
            loading={!active.error && current.loading && !current.preview}
            error={active.error ?? (current.preview ? null : current.error)}
            unopened={Boolean(active.error)}
            line={active.line}
            fragment={active.fragment}
            host
            onOpenFile={openFile}
            onRefresh={() => read(active.path, true)}
          />
        </div>
      ) : null}
    </div>
  );
}
