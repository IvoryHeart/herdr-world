import { useEffect, useState } from "react";
import type { PublishedShare } from "../../../../shared/shareGrants";
import { InvitationView } from "./InvitationView";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { ShareModal } from "./ShareModal";
import { failureText } from "./useSharedContainers";

/** The invitation of a share still only offered, to give to the person again. */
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
  useEffect(() => {
    let current = true;
    commands.invitation(share.uid).then(
      (text) => current && setInvitation(text),
      (cause: unknown) =>
        current &&
        setFailure(failureText(cause, "World could not show the invitation.")),
    );
    return () => {
      current = false;
    };
  }, [commands, share.uid]);
  return (
    <ShareModal
      title="Your invitation"
      failure={failure}
      onClose={onClose}
      actions={
        <button type="button" onClick={onClose}>
          Done
        </button>
      }
    >
      {invitation !== null ? (
        <InvitationView
          invitation={invitation}
          person={share.person}
          onCopy={onCopy}
        />
      ) : failure ? null : (
        <p className="share-note" role="status">
          Reading the invitation…
        </p>
      )}
    </ShareModal>
  );
}
