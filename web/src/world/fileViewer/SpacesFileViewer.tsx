import { ChevronLeft, X } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useSystemBack } from "../../systemBack";
import { useWorldRuntime } from "../runtimeStore";
import { readWorldObject } from "../worldObject";
import { FileViewerPaneView, useFileViewerPruning } from "./FileViewerWindows";
import { fileViewerTitle } from "./fileViewerRead";
import {
  spacesFileViewerPane,
  useFileViewerState,
  useFileViewerStore,
} from "./fileViewerState";
import "./fileViewer.css";

/**
 * Spaces' file viewer (#1988): the same viewer, tabs and store as Town's
 * window, docked beside the Spaces room's terminal and Inspector on desktop
 * and a full screen with Back on a phone. Spaces has no World windows, so it
 * docks the open viewer a file was last opened in on this connection: the
 * Inspector's Files tree (whichever room it shows), quick open, Changes, Chat
 * and terminal links all land in the panel beside the terminal.
 */
export default function SpacesFileViewer({
  connectionId,
  mobile,
}: {
  connectionId: string;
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
  const pane = spacesFileViewerPane(state, connectionId);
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
