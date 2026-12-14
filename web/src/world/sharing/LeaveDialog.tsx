import { useState } from "react";
import type { PublishedShare } from "../../../../shared/shareGrants";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { ShareModal } from "./ShareModal";

/** Leave a share someone else made; the service says what it could tell them. */
export function LeaveDialog({
  share,
  commands,
  onClose,
}: {
  share: PublishedShare;
  commands: Pick<ShareGrantCommands, "leave">;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.leave(share);
    if ("why" in sent) {
      setBusy(false);
      return setFailure(sent.why);
    }
    onClose();
  };
  return (
    <ShareModal
      title={`Leave ${share.share_id}`}
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="danger" disabled={busy}>
            Leave
          </button>
        </>
      }
    >
      <p className="share-note">
        The container leaves your World and your open logins end. Programs you
        started inside keep running, so stop them first. To come back you need a
        new invitation from {share.person}.
      </p>
    </ShareModal>
  );
}
