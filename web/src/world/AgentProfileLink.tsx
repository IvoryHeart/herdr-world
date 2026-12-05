import { openProfileEditor } from "./agentProfiles";
import { profileLinkFor } from "./profileLink";
import { useWorldProfiles } from "./useWorldProfiles";

/**
 * The agent-settings popover's way to its profile: Edit profile when the
 * agent was launched from one, as World published it, else Profiles. The
 * profile is shown as it is now, marked as possibly changed since the start.
 */
export function AgentProfileLink({
  connectionId,
  terminalId,
}: {
  connectionId: string;
  terminalId?: string;
}) {
  const link = profileLinkFor(useWorldProfiles(), connectionId, terminalId);
  return (
    <>
      <button
        type="button"
        className="workspace-inspector-agent-settings-link"
        onClick={() => openProfileEditor(link.profileId)}
      >
        {link.label}
      </button>
      {link.changed ? (
        <span className="workspace-inspector-agent-profile-note">
          {link.changed}
        </span>
      ) : null}
    </>
  );
}
