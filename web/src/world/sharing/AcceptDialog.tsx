import { useState } from "react";
import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import { invitationNetwork } from "../../../../shared/shareGrants";
import { LoginKeyField } from "./LoginKeyField";
import { NetworkNote } from "./NetworkField";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { type AcceptDraft, checkAccept } from "./shareGrantForm";
import { ShareModal } from "./ShareModal";

/**
 * Accept an invitation: paste it, and name who it is expected from. World
 * asks that person's World and compares the name with the Tailscale login it
 * verifies, so a wrong name is refused there, in its own words.
 */
export function AcceptDialog({
  commands,
  onClose,
}: {
  commands: ShareGrantCommands;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<AcceptDraft>({
    invite: "",
    person: "",
    loginKey: "",
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const check = checkAccept(draft);
  const network = invitationNetwork(draft.invite);
  const problems = submitted && !check.ok ? check.problems : {};

  const submit = async () => {
    setSubmitted(true);
    if (!check.ok || busy) return;
    setBusy(true);
    setFailure(null);
    const sent = await commands.accept(
      check.invite,
      check.person,
      check.loginKey,
    );
    if ("why" in sent) {
      setBusy(false);
      return setFailure(sent.why);
    }
    onClose();
  };

  return (
    <ShareModal
      title="Accept an invitation"
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Accept
          </button>
        </>
      }
    >
      <label className="form-field" data-field="invite">
        <span>Invitation</span>
        <input
          type="text"
          aria-label="Invitation"
          aria-invalid={problems.invite ? true : undefined}
          value={draft.invite}
          placeholder="Paste the invitation"
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) =>
            setDraft((now) => ({ ...now, invite: event.target.value }))
          }
        />
        {problems.invite ? (
          <small className="modal-error" role="alert">
            {problems.invite}
          </small>
        ) : null}
      </label>
      {network ? (
        <div className="form-field" data-field="network">
          <span>The container's network: {SHARE_NETWORK_WORDS[network]}</span>
          <NetworkNote network={network} />
        </div>
      ) : null}
      <label className="form-field" data-field="person">
        <span>Expected from (their Tailscale login)</span>
        <input
          type="text"
          aria-label="Expected from"
          aria-invalid={problems.person ? true : undefined}
          value={draft.person}
          placeholder="name@example.com"
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) =>
            setDraft((now) => ({ ...now, person: event.target.value }))
          }
        />
        {problems.person ? (
          <small className="modal-error" role="alert">
            {problems.person}
          </small>
        ) : null}
      </label>
      <LoginKeyField
        value={draft.loginKey}
        problem={problems.loginKey}
        disabled={busy}
        onChange={(loginKey) => setDraft((now) => ({ ...now, loginKey }))}
      />
      <p className="share-note">
        The key is only needed to open the container; you can add it later.
        Needs Tailscale installed and signed in on this computer. Their World
        checks it is you before it accepts.
      </p>
    </ShareModal>
  );
}
