import { ChevronLeft, X } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useSystemBack } from "../../systemBack";
import { useWorldRuntime } from "../runtimeStore";
import { readWorldObject } from "../worldObject";
import { FileViewerPaneView, useFileViewerPruning } from "./FileViewerWindows";
import { fileViewerTitle } from "./fileViewerRead";
import {
  fileViewerPaneKey,
  useFileViewerState,
  useFileViewerStore,
} from "./fileViewerState";
import "./fileViewer.css";

/**
 * Spaces' file viewer (#1988): the same viewer, tabs and store as Town's
 * window, docked beside the Spaces room's terminal and Inspector on desktop
 * and a full screen with Back on a phone. Spaces has no World windows, so it
 * shows the viewer of the pane it shows (the room's active pane).
 */
export default function SpacesFileViewer({
  connectionId,
  paneId,
  workspaceId,
  mobile,
}: {
  connectionId: string;
  paneId?: string;
  workspaceId: string;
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
  const key = fileViewerPaneKey({ connectionId, paneId, workspaceId });
  const pane = state.open.includes(key)
    ? state.panes.find((entry) => entry.key === key)
    : undefined;
  const close = useCallback(() => store.closeWindow(key), [store, key]);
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
