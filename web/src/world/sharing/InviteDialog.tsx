import { useState } from "react";
import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import type {
  ShareInviteTarget,
  ShareScope,
} from "../../../../shared/shareGrants";
import { InvitationView } from "./InvitationView";
import { NetworkNote } from "./NetworkField";
import { ScopeFields } from "./ScopeFields";
import type { ShareGrantCommands } from "./shareGrantCommands";
import { checkInvite, type InviteDraft } from "./shareGrantForm";
import { DEFAULT_SCOPES } from "./shareScopeWords";
import { ShareModal } from "./ShareModal";

const TARGET_CHANGED =
  "That container stopped, was made again or reconnected since you chose it. Close this and invite again.";

const sameTarget = (a: ShareInviteTarget, b: ShareInviteTarget) =>
  a.connection_id === b.connection_id &&
  a.generation === b.generation &&
  a.container_id === b.container_id;

/**
 * Invite a person to a running container: their Tailscale login and what
 * they may do, then the invitation to hand over. What is typed lives here
 * until it is sent; the share itself is World's. The containers are the
 * targets World's service published; one chosen here is sent only while
 * World still publishes it, the same connection, generation and container.
 */
export function InviteDialog({
  targets,
  commands,
  onCopy,
  onClose,
}: {
  targets: readonly ShareInviteTarget[];
  commands: ShareGrantCommands;
  onCopy: (text: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<InviteDraft>({
    target: targets[0] ?? null,
    person: "",
    scopes: DEFAULT_SCOPES,
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<string | null>(null);
  const check = checkInvite(draft);
  const problems = submitted && !check.ok ? check.problems : {};
  const set = (patch: Partial<InviteDraft>) =>
    setDraft((now) => ({ ...now, ...patch }));
  const target = draft.target;

  const submit = async () => {
    setSubmitted(true);
    if (!check.ok || busy) return;
    if (!targets.some((each) => sameTarget(each, check.target)))
      return setFailure(TARGET_CHANGED);
    setBusy(true);
    setFailure(null);
    const sent = await commands.invite(
      check.target,
      check.person,
      check.scopes,
      check.target.network,
    );
    setBusy(false);
    if ("why" in sent) return setFailure(sent.why);
    if (sent.reply.invite) return setInvitation(sent.reply.invite);
    setFailure(
      "World shared the container but gave no invitation. Use Show invitation in the list.",
    );
  };

  if (invitation !== null)
    return (
      <ShareModal
        title="Your invitation"
        onClose={onClose}
        actions={
          <button type="button" onClick={onClose}>
            Done
          </button>
        }
      >
        <InvitationView
          invitation={invitation}
          person={draft.person.trim()}
          onCopy={onCopy}
        />
      </ShareModal>
    );
  return (
    <ShareModal
      title="Invite a person"
      failure={failure}
      onSubmit={() => void submit()}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            Invite
          </button>
        </>
      }
    >
      {targets.length > 1 ? (
        <label className="form-field" data-field="container">
          <span>Container</span>
          <select
            aria-label="Container"
            value={draft.target?.connection_id ?? ""}
            disabled={busy}
            onChange={(event) =>
              set({
                target:
                  targets.find(
                    (each) => each.connection_id === event.target.value,
                  ) ?? null,
              })
            }
          >
            {targets.map((target) => (
              <option key={target.connection_id} value={target.connection_id}>
                {target.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="share-note">
          Container: {draft.target?.label ?? targets[0]?.label}
        </p>
      )}
      <label className="form-field" data-field="person">
        <span>Their Tailscale login</span>
        <input
          type="text"
          aria-label="Their Tailscale login"
          aria-invalid={problems.person ? true : undefined}
          value={draft.person}
          placeholder="name@example.com"
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => set({ person: event.target.value })}
        />
        {problems.person ? (
          <small className="modal-error" role="alert">
            {problems.person}
          </small>
        ) : null}
      </label>
      <ScopeFields
        scopes={draft.scopes}
        {...(problems.scopes ? { problem: problems.scopes } : {})}
        disabled={busy}
        onChange={(scopes: ShareScope[]) => set({ scopes })}
      />
      {target ? (
        <div className="form-field" data-field="network">
          <span>Network: {SHARE_NETWORK_WORDS[target.network]}</span>
          <NetworkNote network={target.network} />
          <small className="share-note">
            The invitation says so, and they see it before they accept.
          </small>
        </div>
      ) : null}
      <p className="share-note">
        Needs Tailscale installed and signed in on this computer. World shows
        you the invitation next; you give it to them yourself.
      </p>
    </ShareModal>
  );
}
