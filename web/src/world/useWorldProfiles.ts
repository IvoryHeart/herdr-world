import { useSyncExternalStore } from "react";
import type { WorldProfiles } from "../../../shared/worldProfiles";
import { worldRuntimeStore } from "./runtimeStore";

const NO_PROFILES: WorldProfiles = { town_master: null, agents: [] };
let standIn: WorldProfiles | null = null;
const standInListeners = new Set<() => void>();

/**
 * @internal A fixture that renders views without a service states what World
 * published (testing/townMasterFixture.ts); null returns to the replica.
 */
export function publishProfilesForFixture(value: WorldProfiles | null) {
  standIn = value;
  for (const listener of standInListeners) listener();
}

/** The replica's published profiles now, for code outside React (chimes). */
export const publishedProfiles = (): WorldProfiles =>
  standIn ?? worldRuntimeStore.get().profiles ?? NO_PROFILES;

function subscribe(listener: () => void) {
  standInListeners.add(listener);
  const stop = worldRuntimeStore.subscribe(listener);
  return () => {
    standInListeners.delete(listener);
    stop();
  };
}

/**
 * Each agent's launch profile and the one Town master, as World published
 * them (`profiles`, shared/worldProfiles.ts); no view looks them up itself.
 */
export function useWorldProfiles(): WorldProfiles {
  return useSyncExternalStore(subscribe, publishedProfiles, publishedProfiles);
}
