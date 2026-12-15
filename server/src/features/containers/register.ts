import {
  CONTAINER_ENGINE_SETTING_KEY,
  parseContainerEngine,
} from "../../../../shared/containerEngine";
import { shareContainerName } from "../../containers/share-container";
import {
  createEgressSupervisor,
  ownAddresses,
  resolveAll,
  tcpConnect,
} from "../../share/egress/supervisor";
import { startLoginProcess } from "../../share/login/process";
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
    /** The active share this World made of a container, if any. */
    const ownShare = (engine: string, shareId: string) =>
      kernel.storage.shares
        ?.list()
        .find(
          (share) =>
            share.role === "owner" &&
            share.state === "active" &&
            share.engine === engine &&
            share.shareId === shareId,
        ) ?? null;
    const containers = createContainers({
      // The share's network decides a start again; none names it: the container's own.
      networkFor: (engine, shareId) =>
        ownShare(engine, shareId)?.network ?? null,
      // World's side of each running container's internet access (D11).
      egress: createEgressSupervisor({
        start: startLoginProcess,
        resolve: resolveAll,
        ownAddresses,
        connect: tcpConnect,
        allowed: (engine, shareId) =>
          (ownShare(engine, shareId)?.network ?? "internet") === "internet",
        scheduler: kernel.scheduler,
        log: (message) => kernel.logger.warn(message),
      }),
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
      scheduler: kernel.scheduler,
      now: () => kernel.clock.now(),
      publish: () => kernel.sharing?.publish(),
      // A reason to keep looking at the engines: this World shares one.
      hasShares: () =>
        kernel.storage.shares
          ?.list()
          .some(
            (share) => share.role === "owner" && share.state === "active",
          ) ?? false,
    });
    // World's publication reads the inventory from the sharing slot.
    if (kernel.sharing) kernel.sharing.slot.containers = containers.inventory;
    return {
      api: containers,
      rpc: Object.fromEntries(
        containersVerbs.map(({ name }) => [name, containers.rpc]),
      ),
      // Every call is bounded by its own timeout; an image build and the
      // inventory's watch are ended here.
      listening: () => containers.inventory.start(),
      stop: { quiesce: () => containers.stop() },
    };
  },
});
