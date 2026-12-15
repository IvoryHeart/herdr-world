import { useState } from "react";
import type { PublishedShare } from "../../../../shared/shareGrants";
import { InvitationView } from "./InvitationView";
import { ShareModal } from "./ShareModal";
import type { ShareGrantCommands } from "./shareGrantCommands";

/**
 * A new invitation link for a share nobody was let in to yet. It replaces
 * the old one, which stops working, and is shown once.
 */
export function InvitationDialog({
  share,
  commands,
  onCopy,
  onClose,
}: {
  share: PublishedShare;
  commands: ShareGrantCommands;
  onCopy: (text: string) => void;
  onClose: () => void;
}) {
  const [invitation, setInvitation] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.inviteAgain(share);
    setBusy(false);
    if ("why" in sent) return setFailure(sent.why);
    if (sent.reply.invite) return setInvitation(sent.reply.invite);
    setFailure("World made a new invitation but gave no link; try again.");
  };
  if (invitation !== null)
    return (
      <ShareModal
        title="Your new invitation"
        onClose={onClose}
        actions={
          <button type="button" onClick={onClose}>
            Done
          </button>
        }
      >
        <InvitationView invitation={invitation} onCopy={onCopy} />
      </ShareModal>
    );
  return (
    <ShareModal
      title="Invite again"
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Make a new link
          </button>
        </>
      }
    >
      <p className="share-note">
        World makes a new link for {share.share_id}. The link you sent before
        stops working, and anyone waiting with it is not let in.
      </p>
    </ShareModal>
  );
}
