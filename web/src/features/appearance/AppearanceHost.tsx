import { useEffect, useState } from "react";
import { lazyWithReload } from "../../lazyWithReload";
import { WORLD_AGENT_PROFILES_EVENT } from "../../world/agentProfiles";
import type { FeatureSlotProps } from "../FeatureHosts";

const ProfileEditor = lazyWithReload("world-profile-editor", () =>
  import("../../world/ProfileEditor").then((module) => ({
    default: module.ProfileEditor,
  })),
);

/** The existing profile editor, opened by Settings, Town, Board or the launcher. */
export function AppearanceHost({
  world,
  onLaunch,
}: FeatureSlotProps["editors"]) {
  const [editing, setEditing] = useState<{ profileId?: string } | null>(null);
  useEffect(() => {
    const onProfiles = (event: Event) =>
      setEditing({ profileId: (event as CustomEvent<string>).detail });
    window.addEventListener(WORLD_AGENT_PROFILES_EVENT, onProfiles);
    return () =>
      window.removeEventListener(WORLD_AGENT_PROFILES_EVENT, onProfiles);
  }, []);
  return editing ? (
    <ProfileEditor
      world={world}
      initialId={editing.profileId}
      onLaunch={onLaunch}
      onClose={() => setEditing(null)}
    />
  ) : null;
}
