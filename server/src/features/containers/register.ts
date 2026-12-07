import { defineFeature, featureKey } from "../contract";
import { createContainers } from "./service";
import { containersVerbs } from "./verbs";

export const containersKey =
  featureKey<ReturnType<typeof createContainers>>("containers");
export const feature = defineFeature({
  id: containersKey,
  capability: "share-world",
  requires: [],
  verbs: containersVerbs,
  create() {
    const containers = createContainers();
    return {
      api: containers,
      rpc: Object.fromEntries(
        containersVerbs.map(({ name }) => [name, containers.rpc]),
      ),
      // Every call is bounded by its own timeout; nothing runs in the background.
    };
  },
});
