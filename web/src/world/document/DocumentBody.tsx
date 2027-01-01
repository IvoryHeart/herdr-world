import { useEffect, useMemo, useState } from "react";
import { bridge } from "../../api";
import { clock } from "../../clock";
import { InspectorFilePreview } from "../../components/LazyFilePreviewContent";
import type { FileExplorerEntry, FilePreview } from "../../types";
import { ResourceConnectionClientContext } from "../../useConnectionClient";
import { WorldPanel } from "../windows/WorldPanel";
import { documentRelativePath } from "../../../../shared/worldDocument";
import type { PlacedWorldDocument } from "../worldOpen";
import { documentFolderClient } from "./documentFolderClient";
import { type DocumentReadState, followDocument } from "./documentFollow";
import "./documentWindow.css";

/**
 * A document's window (#1975): a World panel window (movable and snappable
 * beside Town, Board or Desk; a full-screen detail screen on a phone) with
 * Files' own preview, on the document's connection and generation, so
 * Markdown shows its pictures and HTML, images and PDFs render as in Files.
 * Every Files read and file address it makes carries the folder World
 * showed the document in, so the host reads it, its pictures and its HTML
 * resources only inside that folder (real paths, symlinks followed) and
 * renders HTML from an agent's working folder as from a room's.
 */
export function DocumentBody({
  target,
  request,
  onClose,
}: {
  target: PlacedWorldDocument;
  request: number;
  onClose(): void;
}) {
  const client = useMemo(
    () =>
      documentFolderClient(
        bridge.connection(target.connection_id, target.generation),
        target.folder,
      ),
    [target.connection_id, target.generation, target.folder],
  );
  const relative = documentRelativePath(target.path, target.folder) ?? "";
  const [state, setState] = useState<DocumentReadState>({
    preview: null,
    loading: true,
    error: null,
  });
  const [reread, setReread] = useState(0);
  useEffect(
    () =>
      followDocument({
        read: () =>
          client.call("file.read", {
            workspace_id: target.workspace_id,
            path: relative,
          }) as Promise<FilePreview>,
        visible: () => document.visibilityState !== "hidden",
        clock,
        onState: setState,
      }),
    [client, target.workspace_id, relative, reread],
  );
  const name = target.path.split("/").pop() || target.path;
  const entry: FileExplorerEntry = {
    name,
    path: state.preview?.path ?? relative,
    type: "file",
    size: state.preview?.size ?? 0,
    mtime_ms: state.preview?.mtime_ms ?? 0,
    hidden: false,
  };
  return (
    <WorldPanel
      name="document"
      label={target.label}
      focusKey={request}
      onClose={onClose}
    >
      <div className="world-document" data-document-path={target.path}>
        <ResourceConnectionClientContext.Provider value={client}>
          <InspectorFilePreview
            entry={entry}
            preview={state.preview}
            loading={state.loading}
            error={state.error}
            host
            onRefresh={() => setReread((value) => value + 1)}
          />
        </ResourceConnectionClientContext.Provider>
      </div>
    </WorldPanel>
  );
}
