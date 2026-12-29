import type { AgentProfile } from "../../../../shared/agentProfile";
import { defineFeature, featureKey } from "../contract";
import { profilesVerbs } from "./verbs";

/** A saved agent, without its role and brief: those are the owner's words. */
export type SavedAgent = Pick<
  AgentProfile,
  "id" | "name" | "harness" | "model" | "effort" | "skills" | "color" | "look"
> & { starter: boolean };

/** @internal Exported for its unit tests. */
export const savedAgent = (profile: AgentProfile): SavedAgent => ({
  id: profile.id,
  name: profile.name,
  harness: profile.harness,
  model: profile.model,
  effort: profile.effort,
  skills: profile.skills,
  color: profile.color,
  look: profile.look,
  starter: profile.starter === true,
});

export const profilesKey = featureKey<{ saved(): SavedAgent[] }>("profiles");
export const feature = defineFeature({
  id: profilesKey,
  capability: "world-surfaces/creation-profiles",
  requires: [],
  verbs: profilesVerbs,
  create(kernel) {
    return {
      api: {
        saved: () => kernel.storage.profiles().get().profiles.map(savedAgent),
      },
      rpc: {},
    };
  },
});
