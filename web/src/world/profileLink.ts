import { type WorldProfiles, profileOf } from "../../../shared/worldProfiles";

/**
 * The profile an agent was launched from, as World published it
 * (shared/worldProfiles.ts) and the agent-settings link shows it: Edit
 * profile · <name> when World's catalogue holds it, Profile · <name> for one
 * only the terminal recorded, else Profiles….
 */
export function profileLinkFor(
  profiles: WorldProfiles | null,
  connectionId: string,
  terminalId: string | undefined,
): { profileId?: string; label: string } {
  const profile = profileOf(profiles, connectionId, terminalId);
  if (profile?.known && profile.name)
    return {
      profileId: profile.profile_id,
      label: `Edit profile · ${profile.name}`,
    };
  return { label: profile?.name ? `Profile · ${profile.name}` : "Profiles…" };
}
