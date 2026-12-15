import { useState } from "react";
import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import { endpointFingerprint } from "../../../../shared/shareGrants";
import { NetworkNote } from "./NetworkField";
import { ShareModal } from "./ShareModal";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { type AcceptDraft, checkAccept } from "./shareGrantForm";

/**
 * Open an invitation link: pasted here, or filled in when the link opened
 * World. It shows the sharer's World by fingerprint and the container's
 * network before joining; joining only asks, and the sharer still has to
 * allow it in their own World.
 */
export function AcceptDialog({
  commands,
  initial = "",
  onClose,
}: {
  commands: ShareGrantCommands;
  /** The link that opened World, if one did. */
  initial?: string;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<AcceptDraft>({ invite: initial });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const check = checkAccept(draft);
  const read = check.ok ? check.read : null;
  const problems = submitted && !check.ok ? check.problems : {};

  const submit = async () => {
    setSubmitted(true);
    if (!check.ok || busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.accept(check.invite);
    if ("why" in sent) {
      setBusy(false);
      return setFailure(sent.why);
    }
    onClose();
  };

  return (
    <ShareModal
      title="Join a share"
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Join
          </button>
        </>
      }
    >
      <label className="form-field" data-field="invite">
        <span>Invitation link</span>
        <input
          type="text"
          aria-label="Invitation link"
          aria-invalid={problems.invite ? true : undefined}
          value={draft.invite}
          placeholder="Paste the link they sent you"
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setDraft({ invite: event.target.value })}
        />
        {problems.invite ? (
          <small className="modal-error" role="alert">
            {problems.invite}
          </small>
        ) : null}
      </label>
      {read ? (
        <>
          <p className="share-note" data-field="sharer">
            From World {endpointFingerprint(read.endpoint)}; they can compare it
            with what their World shows.
          </p>
          <div className="form-field" data-field="network">
            <span>
              The container's network: {SHARE_NETWORK_WORDS[read.network]}
            </span>
            <NetworkNote network={read.network} />
          </div>
        </>
      ) : null}
      <p className="share-note">
        Joining asks to be let in; the person who shared it still has to allow
        it in their World.
      </p>
    </ShareModal>
  );
}
