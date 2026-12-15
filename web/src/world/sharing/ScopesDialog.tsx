import { useState } from "react";
import {
  otherWorldName,
  type PublishedShare,
  parseScopes,
  type ShareScope,
} from "../../../../shared/shareGrants";
import { ScopeFields } from "./ScopeFields";
import { ShareModal } from "./ShareModal";
import { ShareOutcome } from "./ShareOutcome";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { useShareChange } from "./useShareChange";

/** Change what the other person may do in a share. */
export function ScopesDialog({
  share,
  commands,
  onClose,
}: {
  share: PublishedShare;
  commands: ShareGrantCommands;
  onClose: () => void;
}) {
  const [scopes, setScopes] = useState<ShareScope[]>(share.scopes);
  const { busy, failure, outcome, send } = useShareChange(onClose);
  const chosen = parseScopes(scopes);

  const submit = () => {
    if (chosen) void send(() => commands.scopes(share, chosen));
  };

  if (outcome !== null)
    return (
      <ShareOutcome
        title="Permissions changed"
        outcome={outcome}
        onClose={onClose}
      />
    );
  return (
    <ShareModal
      title={`What ${otherWorldName(share)} may do`}
      failure={failure}
      onSubmit={submit}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !chosen}>
            Save
          </button>
        </>
      }
    >
      <ScopeFields
        scopes={scopes}
        {...(chosen ? {} : { problem: "Choose at least one permission." })}
        disabled={busy}
        onChange={setScopes}
      />
      <p className="share-note">
        A narrower list takes effect at once for what they ask next.
      </p>
      {share.scopes.includes("join") && !scopes.includes("join") ? (
        <p className="share-warning" role="alert">
          This stops the container, because what they started in it can only be
          ended that way. Anything you run there stops too; you can start it
          again in Containers.
        </p>
      ) : null}
    </ShareModal>
  );
}
