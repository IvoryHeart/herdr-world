/**
 * The viewer's navigator (#2035): the same Files tree the Inspector shows,
 * with each project (room) on the pane's host as a top folder and the host's
 * Library as one more. Opening a file opens it in the viewer's tabs. Loaded
 * with the first viewer that shows it, as the Inspector's tree is.
 */
import { useEffect, useMemo } from "react";
import type { MemoryTarget } from "../../../../shared/memory";
import { FileExplorerPanel } from "../../components/FileExplorerDialog";
import {
  memoryCatalogState,
  requestMemoryCatalog,
  useMemoryStore,
} from "../memory/memoryClient";
import { KIND_LABELS, shortPath } from "../memory/memoryModel";
import type { FileViewerSpace } from "./fileViewerRead";
import {
  FILE_VIEWER_LIBRARY_ROOT,
  libraryViewerPath,
  useViewerTreeFolders,
  type FileViewerLibraryItem,
  type FileViewerPane,
} from "./fileViewerState";

export type FileViewerNavigatorProps = {
  pane: FileViewerPane;
  /** The published rooms on the pane's host, World's names and order. */
  rooms: readonly FileViewerSpace[];
  /** The host's Library, when World offers one there. */
  library: MemoryTarget | null;
  /** The shown top folder: a room id or the Library. */
  root: string;
  activePath: string | null;
  onRoot: (root: string) => void;
  onOpenFile: (
    path: string,
    options: { line?: number; fragment?: string; error?: string },
  ) => void;
  onOpenLibrary: (item: FileViewerLibraryItem) => void;
};

export default function FileViewerNavigator({
  pane,
  rooms,
  library,
  root,
  activePath,
  onRoot,
  onOpenFile,
  onOpenLibrary,
}: FileViewerNavigatorProps) {
  const ownFolders = useViewerTreeFolders(pane);
  const showLibrary = root === FILE_VIEWER_LIBRARY_ROOT && library;
  return (
    <nav className="file-viewer-navigator" aria-label="Navigator">
      <label className="file-viewer-root">
        <span className="file-viewer-root-label">Project</span>
        <select
          value={root}
          onChange={(event) => onRoot(event.currentTarget.value)}
          aria-label="Top folder"
        >
          {rooms.map((room) => (
            <option key={room.nativeId} value={room.nativeId}>
              {
                room.label /* world-read-allow runtime_label: World's published room name from the World object */
              }
            </option>
          ))}
          {library ? (
            <option value={FILE_VIEWER_LIBRARY_ROOT}>Library</option>
          ) : null}
        </select>
      </label>
      <div className="file-viewer-tree">
        {showLibrary ? (
          <LibraryTree
            target={library}
            activePath={activePath}
            onOpen={onOpenLibrary}
          />
        ) : (
          <FileExplorerPanel
            key={root}
            open
            workspaceId={root}
            // The pane's own room keeps the folders its Inspector tree opened.
            folders={root === pane.workspaceId ? ownFolders : undefined}
            onClose={() => {}}
            onOpenFile={onOpenFile}
          />
        )}
      </div>
    </nav>
  );
}

/** The host's Library shelves, as the Library hall lists them. */
function LibraryTree({
  target,
  activePath,
  onOpen,
}: {
  target: MemoryTarget;
  activePath: string | null;
  onOpen: (item: FileViewerLibraryItem) => void;
}) {
  useMemoryStore();
  useEffect(() => {
    void requestMemoryCatalog(target);
  }, [target]);
  const state = memoryCatalogState(target);
  const catalog = state?.catalog;
  const shelves = useMemo(
    () =>
      (catalog?.sources ?? [])
        .map((source) => ({
          source,
          entries: (catalog?.entries ?? []).filter(
            (entry) => entry.source_id === source.id,
          ),
        }))
        .filter((shelf) => shelf.entries.length),
    [catalog],
  );
  if (!catalog)
    return (
      <p className="file-viewer-tree-note" role="status">
        {state?.status === "failed" ? state.error : "Reading the Library…"}
      </p>
    );
  if (!shelves.length)
    return (
      <p className="file-viewer-tree-note" role="status">
        The Library holds no notes on this host yet.
      </p>
    );
  return (
    <ul className="file-viewer-library" aria-label="Library">
      {shelves.map(({ source, entries }) => (
        <li key={source.id}>
          <div className="file-viewer-library-shelf" title={source.path}>
            {KIND_LABELS[source.kind]} · {shortPath(source.path)}
          </div>
          <ul>
            {entries.map((entry) => {
              const item = { sourceId: source.id, path: entry.path };
              const refused = entry.state === "refused";
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="file-viewer-library-entry"
                    aria-current={
                      activePath === libraryViewerPath(item)
                        ? "true"
                        : undefined
                    }
                    disabled={refused}
                    title={refused ? entry.reason : entry.path}
                    onClick={() => onOpen(item)}
                  >
                    {shortPath(entry.path)}
                  </button>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}
