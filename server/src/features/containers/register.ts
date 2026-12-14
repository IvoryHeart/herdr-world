import {
  CONTAINER_ENGINE_SETTING_KEY,
  parseContainerEngine,
} from "../../../../shared/containerEngine";
import { shareContainerName } from "../../containers/share-container";
import { defineFeature, featureKey } from "../contract";
import { ledgerImageBuildHistory } from "./build-image";
import { ledgerCopyInHistory } from "./copy-in";
import { ledgerShareUpdateHistory } from "./share-update";
import { createContainers } from "./service";
import { containersVerbs } from "./verbs";

export const containersKey =
  featureKey<ReturnType<typeof createContainers>>("containers");
export const feature = defineFeature({
  id: containersKey,
  capability: "share-world",
  requires: [],
  verbs: containersVerbs,
  create(kernel) {
    const containers = createContainers({
      chosenEngine: async () =>
        parseContainerEngine(
          (await kernel.settings.read()).ui[CONTAINER_ENGINE_SETTING_KEY],
        ),
      hosts: kernel.profiles,
      sharedWith: (engine, name) =>
        kernel.storage.shares
          ?.list()
          .find(
            (share) =>
              share.role === "owner" &&
              share.state === "active" &&
              share.engine === engine &&
              shareContainerName(share.shareId) === name,
          )?.grant.person ?? null,
      copyHistory: ledgerCopyInHistory(
        () => kernel.storage.ledger(),
        () => kernel.clock.now(),
      ),
      buildHistory: ledgerImageBuildHistory(
        () => kernel.storage.ledger(),
        () => kernel.clock.now(),
      ),
      updateHistory: ledgerShareUpdateHistory(
        () => kernel.storage.ledger(),
        () => kernel.clock.now(),
      ),
    });
    return {
      api: containers,
      rpc: Object.fromEntries(
        containersVerbs.map(({ name }) => [name, containers.rpc]),
      ),
      // Every call is bounded by its own timeout; an image build is ended here.
      stop: { quiesce: () => containers.stop() },
    };
  },
});
