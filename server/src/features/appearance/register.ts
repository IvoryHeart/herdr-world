import { defineFeature, featureKey } from "../contract";
import type { createProfileServices } from "./service";

export const appearanceKey =
  featureKey<ReturnType<typeof createProfileServices>>("appearance");
export const feature = defineFeature({
  id: appearanceKey,
  capability: "world-surfaces/appearance",
  requires: [],
  // Colour, status and look change only through World commands
  // (server/src/service/world-colours.ts, world-one-object task 3.2).
  verbs: [],
  create(kernel) {
    // Profiles stay World's; per-terminal settings live in Herdr pane metadata.
    const appearance = kernel.createAppearance(
      kernel.revisionPublisher,
      kernel.connections,
      kernel.storage.profiles,
      () => kernel.clock.now(),
    );
    return {
      api: appearance,
      rpc: {},
      // Lazy services have no background resources; writes drain with the root.
    };
  },
});
