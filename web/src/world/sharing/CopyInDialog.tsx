import { FilePlus, GitBranch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CloseButton } from "../../components/CloseButton";
import { focusDialogElement } from "../../components/dialogFocus";
import { useEffectCallback } from "../../useEffectCallback";
import type { ContainersClient } from "./containersClient";
import type { SharedContainer } from "./containersReply";
import { CopyInItemRow } from "./CopyInParts";
import {
  type CopyInRow,
  checkItem,
  type DraftItem,
  hasProblems,
  MAX_COPY_IN_ITEMS,
  pendingRows,
  toRequestItem,
} from "./copyInForm";
import { failureText } from "./useSharedContainers";
import "./ShareDialog.css";

const blank = (id: number, kind: DraftItem["kind"]): CopyInRow => ({
  draft: { id, kind, path: "", branch: "" },
});

/**
 * Copy in…: chooses repository branches and files on this computer to copy
 * into one running shared container. What is typed lives here only; the
 * service checks, scans and copies, and each item's outcome is shown as it
 * answered. A retry sends only the items that did not copy.
 */
export function CopyInDialog({
  container,
  client,
  onClose,
}: {
  container: SharedContainer;
  client: ContainersClient;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<CopyInRow[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [historyLost, setHistoryLost] = useState(false);
  const nextId = useRef(1);
  const dialog = useRef<HTMLFormElement>(null);
  const close = useEffectCallback(onClose);

  useEffect(() => {
    const cancel = focusDialogElement(dialog.current);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancel();
      window.removeEventListener("keydown", onKey);
    };
  }, [close]);

  const add = (kind: DraftItem["kind"]) =>
    setRows((current) => [...current, blank(nextId.current++, kind)]);
  const edit = (id: number, patch: { path?: string; branch?: string }) =>
    setRows((current) =>
      current.map((row) =>
        row.draft.id === id ? { draft: { ...row.draft, ...patch } } : row,
      ),
    );
  const remove = (id: number) =>
    setRows((current) => current.filter((row) => row.draft.id !== id));

  const pending = pendingRows(rows);
  const problems = new Map(
    rows.map((row) => [row.draft.id, checkItem(row.draft, touched)]),
  );
  const retrying = pending.some((row) => row.outcome);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (busy || !pending.length) return;
    if (pending.some((row) => hasProblems(checkItem(row.draft, true)))) return;
    setBusy(true);
    setFailure(null);
    try {
      const reply = await client.copyIn(
        container,
        pending.map((row) => toRequestItem(row.draft)),
      );
      const sent = new Map(
        pending.map((row, index) => [row.draft.id, reply.results[index]]),
      );
      setRows((current) =>
        current.map((row) => ({
          draft: row.draft,
          outcome: sent.get(row.draft.id) ?? row.outcome,
        })),
      );
      setHistoryLost(!reply.historyRecorded);
    } catch (cause) {
      setFailure(failureText(cause, "World could not copy the items."));
    } finally {
      setBusy(false);
    }
  };

  const full = rows.length >= MAX_COPY_IN_ITEMS;
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        ref={dialog}
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Copy into a container"
        tabIndex={-1}
        onSubmit={(event) => void submit(event)}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>Copy into {container.shareId}</h2>
          <CloseButton onClick={onClose} />
        </div>
        <p className="share-note">
          Each item is copied once: a repository branch (its latest commit, with
          no remote) or a file, by its full path on this computer. An item that
          already exists in the container is not copied again.
        </p>
        <p className="share-note">
          Each item is checked for secrets first; an item with one is not
          copied. A repository branch goes in as its latest commit only: its
          older history stays on this computer, so nothing that was committed
          and later deleted is sent.
        </p>
        {rows.length ? (
          <ul className="copy-in-items" aria-label="Items to copy">
            {rows.map((row) => (
              <CopyInItemRow
                key={row.draft.id}
                row={row}
                problems={problems.get(row.draft.id) ?? {}}
                busy={busy}
                onChange={(patch) => edit(row.draft.id, patch)}
                onRemove={() => remove(row.draft.id)}
              />
            ))}
          </ul>
        ) : (
          <p className="share-note">Nothing chosen yet.</p>
        )}
        <div className="copy-in-add">
          <button
            type="button"
            className="ghost"
            disabled={busy || full}
            onClick={() => add("repository")}
          >
            <GitBranch size={12} aria-hidden="true" /> Add repository
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy || full}
            onClick={() => add("file")}
          >
            <FilePlus size={12} aria-hidden="true" /> Add file
          </button>
          {full ? (
            <small className="share-note">
              A copy takes at most {MAX_COPY_IN_ITEMS} items.
            </small>
          ) : null}
        </div>
        {historyLost ? (
          <p className="share-note" role="status">
            World could not record this copy in its history.
          </p>
        ) : null}
        {failure ? (
          <p className="modal-error" role="alert">
            {failure}
          </p>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>
            {rows.length && !pending.length ? "Done" : "Cancel"}
          </button>
          <button type="submit" disabled={busy || !pending.length}>
            {busy
              ? "Copying…"
              : retrying
                ? `Retry ${pending.length} item${pending.length === 1 ? "" : "s"}`
                : "Copy in"}
          </button>
        </div>
      </form>
    </div>
  );
}
