import { useState } from "react";
import {
  type PublishedShare,
  REVOKE_NOTE,
} from "../../../../shared/shareGrants";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { ShareModal } from "./ShareModal";

type Ending = "archive" | "destroy";

/**
 * Revoke a share: the other person is refused at once, and the container is
 * stopped with its workspace kept or, only after an extra confirmation,
 * removed. The note about copies already pulled is always shown, and the
 * service's own account of what happened to the container after.
 */
export function RevokeDialog({
  share,
  commands,
  onClose,
}: {
  share: PublishedShare;
  commands: ShareGrantCommands;
  onClose: () => void;
}) {
  const [ending, setEnding] = useState<Ending>("archive");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const ready = ending === "archive" || sure;
  /** Each choice of ending starts without the extra confirmation. */
  const choose = (next: Ending) => {
    setEnding(next);
    setSure(false);
  };

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.revoke(share, { container: ending });
    setBusy(false);
    if ("why" in sent) return setFailure(sent.why);
    setOutcome(sent.reply.detail ?? `Revoked. ${REVOKE_NOTE}`);
  };

  if (outcome !== null)
    return (
      <ShareModal
        title="Share revoked"
        onClose={onClose}
        actions={
          <button type="button" onClick={onClose}>
            Done
          </button>
        }
      >
        <p className="share-note" role="status">
          {outcome}
        </p>
      </ShareModal>
    );
  return (
    <ShareModal
      title={`Revoke ${share.share_id}`}
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="danger" disabled={busy || !ready}>
            Revoke
          </button>
        </>
      }
    >
      <p className="share-note">
        {share.person} is refused at once. Then the container ends, which also
        ends any login already open in it.
      </p>
      <fieldset className="form-field share-ending" data-field="ending">
        <legend>The container</legend>
        <label>
          <input
            type="radio"
            name="share-ending"
            checked={ending === "archive"}
            disabled={busy}
            onChange={() => choose("archive")}
          />
          <span>Stop it and keep its workspace</span>
        </label>
        <label>
          <input
            type="radio"
            name="share-ending"
            checked={ending === "destroy"}
            disabled={busy}
            onChange={() => choose("destroy")}
          />
          <span>Remove it (its workspace volume is kept)</span>
        </label>
        {ending === "destroy" ? (
          <label data-field="confirm-remove">
            <input
              type="checkbox"
              checked={sure}
              disabled={busy}
              onChange={() => setSure(!sure)}
            />
            <span>Yes, remove the container</span>
          </label>
        ) : null}
      </fieldset>
      <p className="share-warning" role="note">
        {REVOKE_NOTE}
      </p>
    </ShareModal>
  );
}
