import { useCallback, useEffect, useMemo, useRef } from "react";
import { OperationalContext } from "../../store";
import { useCoreRuntimeConnection } from "../runtimeHooks";
import { WorldPanel } from "../windows/WorldPanel";
import type { WorldObject } from "../worldObject";
import { FileViewerBody } from "./FileViewerBody";
import {
  fileViewerDirty,
  livePaneIds,
  useFileViewerState,
  useFileViewerStore,
  type FileViewerPane,
  type FileViewerStore,
} from "./fileViewerState";
import {
  fileViewerReadSpace,
  fileViewerTitle,
  fileViewerUnavailable,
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

/** Each pane's viewer reopens where it was last moved, as its agent's does. */
function fileViewerPlaceKey(pane: FileViewerPane) {
  return JSON.stringify(["file-viewer", pane.connectionId, pane.paneId]);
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
  const title = fileViewerTitle(pane, spaces);
  // The title says when a tab holds changes not saved yet.
  const label = pane.files.some(fileViewerDirty) ? `${title} ●` : title;
  const close = useCallback(
    () => store.closeWindow(pane.key),
    [store, pane.key],
  );
  return (
    <WorldPanel
      name={`file-viewer:${pane.key}`}
      label={label}
      besideId={besideId}
      placeKey={fileViewerPlaceKey(pane)}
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
  // A herdr-core host's rooms, so its Files tree finds them (as the
  // Inspector's does); read-only rows, commands stay on the connection.
  const core = useCoreRuntimeConnection(pane.connectionId);
  const topology = useMemo(
    () =>
      core
        ? {
            workspaces: core.snapshot?.workspaces ?? [],
            tabs: core.snapshot?.tabs ?? [],
            panes: core.snapshot?.panes ?? [],
          }
        : undefined,
    [core],
  );
  const rooms = useMemo(
    () =>
      spaces.filter(
        (space) => space.connectionId === pane.connectionId && !space.stale,
      ),
    [spaces, pane.connectionId],
  );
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
        ...(topology ? { resourceTopology: topology } : {}),
      }}
    >
      <FileViewerBody
        pane={pane}
        rooms={rooms}
        readWorkspaceId={readSpace?.nativeId ?? null}
        unavailable={fileViewerUnavailable(pane, spaces)}
        store={store}
      />
    </OperationalContext.Provider>
  );
}
