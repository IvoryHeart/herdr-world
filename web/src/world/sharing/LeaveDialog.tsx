import type { PublishedShare } from "../../../../shared/shareGrants";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { ShareModal } from "./ShareModal";
import { ShareOutcome } from "./ShareOutcome";
import { useShareChange } from "./useShareChange";

/**
 * Leave a share someone else made, or take the host of one they ended out of
 * this World; the service says what it could not tell them.
 */
export function LeaveDialog({
  share,
  commands,
  onClose,
}: {
  share: PublishedShare;
  commands: Pick<ShareGrantCommands, "leave">;
  onClose: () => void;
}) {
  const { busy, failure, outcome, send } = useShareChange(onClose);
  const ended = share.state === "revoked";
  const verb = ended ? "Remove" : "Leave";
  if (outcome !== null)
    return (
      <ShareOutcome
        title={`You left ${share.share_id}`}
        outcome={outcome}
        onClose={onClose}
      />
    );
  return (
    <ShareModal
      title={`${verb} ${share.share_id}`}
      failure={failure}
      onSubmit={() => void send(() => commands.leave(share))}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="danger" disabled={busy}>
            {verb}
          </button>
        </>
      }
    >
      <p className="share-note">
        {ended
          ? `${share.person} no longer shares this container with you. This only takes it out of your World's hosts; files you pulled from it stay yours.`
          : `The container leaves your World and your open logins end.${share.scopes.includes("join") ? " Their World then stops the container, so anything running in it ends too." : ""} To come back you need a new invitation from ${share.person}.`}
      </p>
    </ShareModal>
  );
}
