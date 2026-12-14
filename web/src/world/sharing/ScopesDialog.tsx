import { useState } from "react";
import {
  parseScopes,
  type PublishedShare,
  type ShareScope,
} from "../../../../shared/shareGrants";
import { ScopeFields } from "./ScopeFields";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { ShareModal } from "./ShareModal";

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
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const chosen = parseScopes(scopes);

  const submit = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.scopes(share, chosen);
    if ("why" in sent) {
      setBusy(false);
      return setFailure(sent.why);
    }
    onClose();
  };

  return (
    <ShareModal
      title={`What ${share.person} may do`}
      failure={failure}
      onSubmit={() => void submit()}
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
    </ShareModal>
  );
}
