import { useState } from "react";
import type { PublishedShare } from "../../../../shared/shareGrants";
import { LoginKeyField } from "./LoginKeyField";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { checkLoginKey } from "./shareGrantForm";
import { ShareModal } from "./ShareModal";

/** Give, or replace, the key this person opens a received container with. */
export function LoginKeyDialog({
  share,
  commands,
  onClose,
}: {
  share: PublishedShare;
  commands: Pick<ShareGrantCommands, "giveKey">;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const check = checkLoginKey(draft);

  const submit = async () => {
    setSubmitted(true);
    if (!check.ok || busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.giveKey(share, check.loginKey);
    if ("why" in sent) {
      setBusy(false);
      return setFailure(sent.why);
    }
    onClose();
  };

  return (
    <ShareModal
      title={`Your login key for ${share.share_id}`}
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Send key
          </button>
        </>
      }
    >
      <LoginKeyField
        value={draft}
        problem={submitted && !check.ok ? check.problem : undefined}
        disabled={busy}
        onChange={setDraft}
      />
      {share.login_key ? (
        <p className="share-note">
          Replaces {share.login_key}. Any login open with it ends.
        </p>
      ) : null}
    </ShareModal>
  );
}
