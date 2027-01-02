import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ConnectionClient } from "../api";
import { clock } from "../clock";
import type { ActiveFilePreviewSelection } from "../components/FilePreviewContent";
import type { FilePreview } from "../types";
import { documentRelativePath } from "../../../shared/worldDocument";
import { documentFolderClient } from "./document/documentFolderClient";
import { followDocument } from "./document/documentFollow";

/** A file an agent window's Files kept open after the agent's folder moved. */
export type KeptInspectorFile = {
  /** The worktree folder the file was read in. */
  folder: string;
  workspaceId: string;
  /** Its path inside that folder. */
  path: string;
  selection: ActiveFilePreviewSelection;
};

type Shown = Omit<KeptInspectorFile, "selection"> & {
  /** The window's resource binding when Files showed it. */
  binding: string;
  selection: ActiveFilePreviewSelection & {
    entry: NonNullable<ActiveFilePreviewSelection["entry"]>;
    preview: FilePreview;
  };
};

/**
 * A file the owner has open in an agent window's Files keeps showing by its
 * own path whatever the agent's working folder does next (#1975). Each file
 * shown from the admitted worktree is remembered; when the window's resource
 * binding changes (which empties Files) and the admitted worktree is no
 * longer the file's folder (the agent moved to another folder), it is kept: it stays on screen and is read again every few
 * seconds through the document read rooted at its old folder, which the host
 * still admits (`document_folder`). The owner switches to the agent's new
 * folder when they choose to; if the agent comes back to the same folder,
 * Files simply carries on there. A reconnect that keeps the binding keeps
 * Files' own selection, so nothing is kept or re-read for it.
 */
export function useKeptInspectorFile({
  base,
  workspaceId,
  binding,
  root,
  onReturn,
}: {
  /** The window's connection without a worktree binding. */
  base: ConnectionClient;
  workspaceId: string | undefined;
  /** The window's resource binding; Files empties when it changes. */
  binding: string;
  /** The admitted worktree's folder now; undefined while it is re-read. */
  root: string | undefined;
  /** The agent's worktree is the kept file's folder again. */
  onReturn(selection: ActiveFilePreviewSelection): void;
}) {
  const last = useRef<Shown | null>(null);
  const [kept, setKept] = useState<KeptInspectorFile | null>(null);
  const [reread, setReread] = useState(0);
  // An asked-for refresh reads at once; otherwise the kept read stays shown.
  const refreshing = useRef(false);
  const returned = useRef(onReturn);
  returned.current = onReturn;
  const keptRef = useRef(kept);
  keptRef.current = kept;

  /** A selection Files showed for the current worktree. */
  const remember = useCallback(
    (selection: ActiveFilePreviewSelection) => {
      const entry = selection.entry;
      if (!entry || selection.host || selection.unopened) {
        last.current = null;
        return;
      }
      // A re-read of the same file (loading, failed) keeps its last good read.
      if (!selection.preview) {
        if (last.current?.selection.entry.path !== entry.path)
          last.current = null;
        return;
      }
      const path = /^(?:\/|[a-z]:[\\/])/i.test(entry.path)
        ? root && documentRelativePath(entry.path, root)
        : entry.path;
      last.current =
        root && workspaceId && path
          ? {
              binding,
              folder: root,
              workspaceId,
              path,
              selection: { ...selection, entry, preview: selection.preview },
            }
          : null;
    },
    [binding, root, workspaceId],
  );

  // Kept from the render the worktree changes in, so neither Files' own
  // restore nor an empty frame ever replaces the file first.
  const moved = (shown: Shown | null): shown is Shown =>
    !!shown && shown.binding !== binding && shown.folder !== root;
  const pending = !kept && moved(last.current) ? last.current : null;
  useLayoutEffect(() => {
    const current = keptRef.current;
    if (current && root === current.folder) {
      // Back in the same folder: Files reads it there again.
      setKept(null);
      returned.current(current.selection);
      return;
    }
    const shown = last.current;
    if (!current && moved(shown)) {
      last.current = null;
      setKept(shown);
    }
    // moved() reads only binding and root.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binding, root]);
  const shownKept = kept ?? pending;

  const folder = shownKept?.folder;
  const client = useMemo(
    () => (folder ? documentFolderClient(base, folder) : undefined),
    [base, folder],
  );
  const keptPath = kept?.path;
  const keptWorkspace = kept?.workspaceId;
  useEffect(() => {
    const start = keptRef.current;
    if (!client || !start || !keptPath || !keptWorkspace) return;
    const stop = followDocument({
      read: () =>
        client.call("file.read", {
          workspace_id: keptWorkspace,
          path: keptPath,
        }) as Promise<FilePreview>,
      visible: () => document.visibilityState !== "hidden",
      clock,
      shown: refreshing.current
        ? undefined
        : (start.selection.preview ?? undefined),
      onState: (state) =>
        setKept((current) =>
          current && current.path === keptPath && current.folder === folder
            ? {
                ...current,
                selection: {
                  ...current.selection,
                  preview: state.preview,
                  loading: state.loading,
                  error: state.error,
                },
              }
            : current,
        ),
    });
    refreshing.current = false;
    return stop;
  }, [client, folder, keptPath, keptWorkspace, reread]);

  return {
    kept: shownKept,
    client,
    remember,
    /** The owner switches to the agent's new folder, or opens another file. */
    drop: useCallback(() => setKept(null), []),
    /** The owner chose another worktree: nothing is kept from this one. */
    forget: useCallback(() => {
      last.current = null;
      setKept(null);
    }, []),
    refresh: useCallback(() => {
      refreshing.current = true;
      setReread((value) => value + 1);
    }, []),
  };
}
