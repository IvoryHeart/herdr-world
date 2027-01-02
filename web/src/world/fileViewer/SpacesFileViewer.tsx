import { ChevronLeft, X } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useSystemBack } from "../../systemBack";
import { useWorldRuntime } from "../runtimeStore";
import { readWorldObject } from "../worldObject";
import { FileViewerPaneView, useFileViewerPruning } from "./FileViewerWindows";
import { fileViewerTitle } from "./fileViewerRead";
import {
  type FileViewerPaneRef,
  spacesFileViewerPane,
  useFileViewerState,
  useFileViewerStore,
} from "./fileViewerState";
import "./fileViewer.css";

/**
 * Spaces' file viewer (#1988): the same viewer, tabs and store as Town's
 * window, docked beside the Spaces room's terminal and Inspector on desktop
 * and a full screen with Back on a phone. Spaces has no World windows, so it
 * docks the viewer of the room the open Inspector shows, where its Files tree,
 * quick open and Changes land, or else the focused room's active pane's,
 * where terminal and Chat links land.
 */
export default function SpacesFileViewer({
  connectionId,
  places,
  mobile,
}: {
  connectionId: string;
  places: readonly (FileViewerPaneRef | null | undefined)[];
  mobile: boolean;
}) {
  const store = useFileViewerStore();
  const state = useFileViewerState(store);
  const runtime = useWorldRuntime();
  // The published rooms: the viewer reads through them and shows their names.
  const world = useMemo(
    () => readWorldObject(runtime.connections, connectionId),
    [runtime.connections, connectionId],
  );
  useFileViewerPruning(world);
  const spaces = world.spaces;
  const pane = spacesFileViewerPane(state, places);
  const key = pane?.key;
  const close = useCallback(() => {
    if (key) store.closeWindow(key);
  }, [store, key]);
  useSystemBack(Boolean(pane), close, "panel");
  if (!pane) return null;
  const label = fileViewerTitle(pane, spaces);
  return (
    <aside
      className={`spaces-file-viewer ${mobile ? "is-mobile" : ""}`}
      aria-label={label}
    >
      <header className="spaces-file-viewer-bar">
        {mobile ? (
          <button
            type="button"
            className="spaces-file-viewer-button"
            aria-label={`Close ${label}`}
            title="Back"
            onClick={close}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
        ) : null}
        <strong className="spaces-file-viewer-title">{label}</strong>
        {mobile ? null : (
          <button
            type="button"
            className="spaces-file-viewer-button"
            aria-label={`Close ${label}`}
            title="Close"
            onClick={close}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </header>
      <FileViewerPaneView pane={pane} spaces={spaces} store={store} />
    </aside>
  );
}
