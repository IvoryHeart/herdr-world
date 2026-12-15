import { sharingOn } from "../../../../shared/sharingSetting";
import { runBounded } from "../../containers/bounded-run";
import { fileVault } from "../../integrations/vault";
import { createSharing, type Sharing } from "../../share/grants/compose";
import { startLoginProcess } from "../../share/login/process";
import { irohNet } from "../../share/net/iroh";
import { directKey } from "../../share/net/key";
import { containersKey } from "../containers/register";
import { defineFeature, type FeatureRpcHandler, featureKey } from "../contract";
import { shareNetKey } from "../share-net/register";
import { sharingVerbs } from "./verbs";

const revokedRpc =
  (sharing: Sharing | null): FeatureRpcHandler =>
  async ({ id, method, params, sendError, sendReply }) => {
    try {
      if (!sharing) throw new Error("Sharing needs World's storage.");
      const offset: unknown = Reflect.get(Object(params), "offset");
      sendReply(
        {
          id,
          result: sharing.olderRevoked(typeof offset === "number" ? offset : 0),
        },
        method,
      );
    } catch (error) {
      sendError(`${method}-error`, error);
    }
  };

export const sharingKey = featureKey<Sharing | null>("sharing");
export const feature = defineFeature({
  id: sharingKey,
  capability: "share-world",
  requires: [containersKey, shareNetKey],
  verbs: sharingVerbs,
  create(kernel, get) {
    const { shares, ledger } = kernel.storage;
    const containers = get(containersKey);
    const world = kernel.sharing;
    // The direct-connection library (D18) is loaded only when a share needs
    // it: the one the share-net feature installs and publishes.
    const { library } = get(shareNetKey);
    const sharing =
      shares && world?.routes
        ? createSharing({
            shares,
            async net() {
              const loaded = await library.load();
              return loaded.ok
                ? { ok: true, value: irohNet(loaded.value, kernel.scheduler) }
                : loaded;
            },
            key: directKey(fileVault(kernel.paths.sourceSecrets)),
            scheduler: kernel.scheduler,
            now: () => kernel.clock.now(),
            ledger,
            profiles: kernel.profiles,
            person: world.slot.person,
            engineRun: runBounded,
            startLogin: startLoginProcess,
            makeFolder: world.routes.makeFolder,
            keys: world.routes.keys,
            containers: containers.handle,
            networkOf: (engine, shareId) =>
              containers.inventory
                .published()
                ?.containers.find(
                  (each) => each.engine === engine && each.share_id === shareId,
                )?.network ?? null,
            questions: {
              open: () => ledger().openAsks().asks,
              close: world.closeQuestion,
            },
            instance: ({ engine, shareId }) =>
              world.slot.containers
                ?.published()
                ?.containers.find(
                  (box) =>
                    box.engine === engine &&
                    box.share_id === shareId &&
                    box.state === "running",
                )?.id ?? null,
            publish: world.publish,
            lettersChanged: world.lettersChanged,
            runsChanged: world.runsChanged,
            log: (message) => kernel.logger.warn(message),
            enabled: async () => sharingOn((await kernel.settings.read()).ui),
          })
        : null;
    if (world) world.slot.service = sharing;
    if (sharing) {
      world?.routes?.slot.fill(sharing.routes);
      world?.showLetters(sharing.letters);
      world?.askProvenance((asker) => sharing.provenance(asker.connection_id));
    }
    return {
      api: sharing,
      rpc: {
        "world.shares.revoked": revokedRpc(sharing),
      },
      listening: () => void sharing?.start(),
      stop: { quiesce: () => sharing?.stop() },
    };
  },
});
