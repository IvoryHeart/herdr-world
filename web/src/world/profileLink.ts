import { type WorldProfiles, profileOf } from "../../../shared/worldProfiles";

/**
 * The profile an agent was launched from, as World published it
 * (shared/worldProfiles.ts) and the agent-settings link shows it: Edit
 * profile · <name> when World's catalogue holds it, Profile · <name> for one
 * only the terminal recorded, else Profiles…. An agent launched from a
 * profile shows that profile as it is now, with `changed`: World stores no
 * launch receipt yet (agent-university 2.10), so the profile may have
 * changed since the agent started.
 */
/** @internal exported for its tests */
export const PROFILE_MAY_HAVE_CHANGED =
  "This profile may have changed since this agent started.";

export function profileLinkFor(
  profiles: WorldProfiles | null,
  connectionId: string,
  terminalId: string | undefined,
): { profileId?: string; label: string; changed?: string } {
  const profile = profileOf(profiles, connectionId, terminalId);
  if (profile?.known && profile.name)
    return {
      profileId: profile.profile_id,
      label: `Edit profile · ${profile.name}`,
      changed: PROFILE_MAY_HAVE_CHANGED,
    };
  return profile?.name
    ? { label: `Profile · ${profile.name}`, changed: PROFILE_MAY_HAVE_CHANGED }
    : { label: "Profiles…" };
}
