import { useState } from "react";
import {
  otherWorldName,
  type PublishedShare,
  REVOKE_NOTE,
} from "../../../../shared/shareGrants";
import { ShareModal } from "./ShareModal";
import { ShareOutcome } from "./ShareOutcome";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { useShareChange } from "./useShareChange";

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
  const { busy, failure, outcome, send } = useShareChange(
    onClose,
    `Revoked. ${REVOKE_NOTE}`,
  );
  const ready = ending === "archive" || sure;
  /** Each choice of ending starts without the extra confirmation. */
  const choose = (next: Ending) => {
    setEnding(next);
    setSure(false);
  };

  const submit = () => {
    if (ready) void send(() => commands.revoke(share, { container: ending }));
  };

  if (outcome !== null)
    return (
      <ShareOutcome title="Share revoked" outcome={outcome} onClose={onClose} />
    );
  return (
    <ShareModal
      title={`Revoke ${share.share_id}`}
      failure={failure}
      onSubmit={submit}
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
        {otherWorldName(share)} is refused at once. Then the container ends,
        which also ends any login already open in it.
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
