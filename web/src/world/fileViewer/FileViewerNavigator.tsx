/**
 * The viewer's navigator (#2035): a **Files | Library** switch at the top of
 * the side panel. Files is the same tree the Inspector shows, with each
 * project (room) on the pane's host as a top folder; Library is the host's
 * Library for a project, in the Library's colours, with who reads each
 * file and the project's rules on one page. Opening a file on either side
 * opens it in the viewer's tabs by its absolute path, so both open the same
 * tab. Loaded with the first viewer that shows it, as the Inspector's tree is.
 */
import type { MemoryTarget } from "../../../../shared/memory";
import { FileExplorerPanel } from "../../components/FileExplorerDialog";
import "./fileViewerLibrary.css";
import {
  FileViewerLibrarySide,
  type OpenLibraryFile,
} from "./FileViewerLibrary";
import type { FileViewerSpace } from "./fileViewerRead";
import { useViewerTreeFolders, type FileViewerPane } from "./fileViewerState";

export type FileViewerNavigatorProps = {
  pane: FileViewerPane;
  /** The published rooms on the pane's host, World's names and order. */
  rooms: readonly FileViewerSpace[];
  /** The host's Library, when World offers one there. */
  library: MemoryTarget | null;
  /** The shown side; Library only when the host offers one. */
  side: "files" | "library";
  /** The Files side's top folder: a room id. */
  root: string;
  activePath: string | null;
  onSide: (side: "files" | "library") => void;
  onRoot: (root: string) => void;
  onLibraryProject: (project: string) => void;
  onOpenFile: (
    path: string,
    options: { line?: number; fragment?: string; error?: string },
  ) => void;
  onOpenLibrary: OpenLibraryFile;
  onRules: () => void;
};

export default function FileViewerNavigator({
  pane,
  rooms,
  library,
  side,
  root,
  activePath,
  onSide,
  onRoot,
  onLibraryProject,
  onOpenFile,
  onOpenLibrary,
  onRules,
}: FileViewerNavigatorProps) {
  const ownFolders = useViewerTreeFolders(pane);
  const showLibrary = side === "library" && library;
  return (
    <nav
      className={`file-viewer-navigator${showLibrary ? " is-library" : ""}`}
      aria-label="Navigator"
    >
      {library ? (
        <div
          className="file-viewer-sides"
          role="group"
          aria-label="Files or Library"
        >
          <button
            type="button"
            aria-pressed={!showLibrary}
            onClick={() => onSide("files")}
          >
            Files
          </button>
          <button
            type="button"
            aria-pressed={Boolean(showLibrary)}
            onClick={() => onSide("library")}
          >
            Library
          </button>
        </div>
      ) : null}
      {showLibrary ? (
        <div className="file-viewer-tree">
          <FileViewerLibrarySide
            pane={pane}
            target={library}
            activePath={activePath}
            onProject={onLibraryProject}
            onOpen={onOpenLibrary}
            onRules={onRules}
          />
        </div>
      ) : (
        <>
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
            </select>
          </label>
          <div className="file-viewer-tree">
            <FileExplorerPanel
              key={root}
              open
              workspaceId={root}
              // The pane's own room keeps the folders its Inspector tree opened.
              folders={root === pane.workspaceId ? ownFolders : undefined}
              onClose={() => {}}
              onOpenFile={onOpenFile}
            />
          </div>
        </>
      )}
    </nav>
  );
}
