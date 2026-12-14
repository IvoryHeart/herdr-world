import { Copy } from "lucide-react";

/**
 * An invitation to hand over. It names the share and this computer and
 * grants nothing by itself, so it is not a secret; World sends it nowhere,
 * the sharer passes it on.
 */
export function InvitationView({
  invitation,
  person,
  onCopy,
}: {
  invitation: string;
  person: string;
  onCopy: (text: string) => void;
}) {
  return (
    <div className="share-invitation" data-field="invitation">
      <label className="form-field">
        <span>Invitation</span>
        <textarea
          aria-label="Invitation"
          readOnly
          rows={3}
          value={invitation}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <button
        type="button"
        className="ghost"
        onClick={() => onCopy(invitation)}
      >
        <Copy size={12} aria-hidden="true" /> Copy
      </button>
      <p className="share-note">
        This is not a secret, and World sends it to no one. Give it to {person}{" "}
        yourself. It lets nobody in by itself: only {person}, signed in to
        Tailscale on their own computer, can accept it.
      </p>
    </div>
  );
}
