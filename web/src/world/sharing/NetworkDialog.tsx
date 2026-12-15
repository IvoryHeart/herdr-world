import { useState } from "react";
import {
  SHARE_NETWORK_WORDS,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import type { PublishedShare } from "../../../../shared/shareGrants";
import { otherWorldName } from "../../../../shared/shareGrants";
import { NetworkField } from "./NetworkField";
import { ShareModal } from "./ShareModal";
import { ShareOutcome } from "./ShareOutcome";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { useShareChange } from "./useShareChange";

/**
 * Change a shared container's outbound network (design D11). Like a change
 * of permissions it is recorded and the other person's World learns it; it
 * also stops the container, which starts again with the new setting.
 */
export function NetworkDialog({
  share,
  commands,
  onClose,
}: {
  share: PublishedShare;
  commands: ShareGrantCommands;
  onClose: () => void;
}) {
  const [network, setNetwork] = useState<ShareNetwork>(share.network);
  const { busy, failure, outcome, send } = useShareChange(onClose);
  const changed = network !== share.network;

  if (outcome !== null)
    return (
      <ShareOutcome
        title="Network changed"
        outcome={outcome}
        onClose={onClose}
      />
    );
  return (
    <ShareModal
      title={`Network of ${share.share_id}`}
      failure={failure}
      onSubmit={() => {
        if (changed) void send(() => commands.network(share, network));
      }}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !changed}>
            Change to {SHARE_NETWORK_WORDS[network].toLowerCase()}
          </button>
        </>
      }
    >
      <NetworkField network={network} disabled={busy} onChange={setNetwork} />
      {changed ? (
        <p className="share-warning" role="alert">
          This stops the container: it can't change its network while it runs.
          Anything running there stops, for {otherWorldName(share)} too; start
          it again in Containers and it starts with the new setting. Their World
          shows the change.
        </p>
      ) : null}
    </ShareModal>
  );
}
