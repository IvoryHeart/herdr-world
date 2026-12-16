import { Copy } from "lucide-react";

/**
 * A one-time invitation link to hand over. World shows it only now, sends
 * it nowhere and never shows it again: the sharer passes it on themselves.
 * Whoever opens it first can ask to join, so it still lets nobody in until
 * the sharer allows them.
 */
export function InvitationView({
  invitation,
  onCopy,
}: {
  invitation: string;
  onCopy: (text: string) => void;
}) {
  return (
    <div className="share-invitation" data-field="invitation">
      <label className="form-field">
        <span>Invitation link</span>
        <textarea
          aria-label="Invitation link"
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
        Send it to them yourself; World shows it only now. It works once, for a
        day. When they open it, you still choose Allow before they get in.
      </p>
      <p className="share-note">
        Your Worlds connect directly. While a direct path is found, the
        connection may pass through n0's free public relay; it is end-to-end
        encrypted either way.
      </p>
    </div>
  );
}
