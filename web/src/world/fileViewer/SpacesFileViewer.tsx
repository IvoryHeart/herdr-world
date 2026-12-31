import { ChevronLeft, X } from "lucide-react";
import { useCallback, useMemo } from "react";
import { useSystemBack } from "../../systemBack";
import { useWorldRuntime } from "../runtimeStore";
import { readWorldObject } from "../worldObject";
import { FileViewerRoomView } from "./FileViewerWindows";
import { fileViewerTitle } from "./fileViewerRead";
import {
  fileViewerRoomKey,
  useFileViewerState,
  useFileViewerStore,
} from "./fileViewerState";
import "./fileViewer.css";

/**
 * Spaces' file viewer (#1988): the same viewer, tabs and store as Town's
 * window, docked beside the Spaces room's terminal and Inspector on desktop
 * and a full screen with Back on a phone. Spaces has no World windows, so it
 * shows the viewer of the room it shows.
 */
export default function SpacesFileViewer({
  connectionId,
  workspaceId,
  mobile,
}: {
  connectionId: string;
  workspaceId: string;
  mobile: boolean;
}) {
  const store = useFileViewerStore();
  const state = useFileViewerState(store);
  const runtime = useWorldRuntime();
  // The published rooms: the viewer reads through them and shows their names.
  const spaces = useMemo(
    () => readWorldObject(runtime.connections, connectionId).spaces,
    [runtime.connections, connectionId],
  );
  const key = fileViewerRoomKey(connectionId, workspaceId);
  const room = state.open.includes(key)
    ? state.rooms.find((entry) => entry.key === key)
    : undefined;
  const close = useCallback(() => store.closeRoom(key), [store, key]);
  useSystemBack(Boolean(room), close, "panel");
  if (!room) return null;
  const label = fileViewerTitle(room, spaces);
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
      <FileViewerRoomView room={room} spaces={spaces} store={store} />
    </aside>
  );
}
