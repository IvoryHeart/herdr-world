import { runBounded } from "../../containers/bounded-run";
import { createSharing, type Sharing } from "../../share/grants/compose";
import { tailscaleIdentity } from "../../share/identity/tailscale";
import { connectLogin } from "../../share/login/connect";
import { startLoginProcess } from "../../share/login/process";
import { sendToPeer } from "../../share/peer/client";
import { bunPeerServe } from "../../share/peer/listener";
import { PEER_LIMITS } from "../../share/peer/protocol";
import { containersKey } from "../containers/register";
import { defineFeature, type FeatureRpcHandler, featureKey } from "../contract";
import { sharingVerbs } from "./verbs";
import { sharingOn } from "../../../../shared/sharingSetting";

const inviteRpc =
  (sharing: Sharing | null): FeatureRpcHandler =>
  async ({ id, method, params, sendError, sendReply }) => {
    try {
      if (!sharing) throw new Error("Sharing needs World's storage.");
      const uid: unknown = Reflect.get(Object(params), "uid");
      sendReply(
        { id, result: { invite: await sharing.invite(String(uid)) } },
        method,
      );
    } catch (error) {
      sendError(`${method}-error`, error);
    }
  };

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
  requires: [containersKey],
  verbs: sharingVerbs,
  create(kernel, get) {
    const { shares, ledger } = kernel.storage;
    const containers = get(containersKey);
    const world = kernel.sharing;
    const sharing =
      shares && world?.routes
        ? createSharing({
            shares,
            identity: tailscaleIdentity(),
            serve: bunPeerServe,
            send: sendToPeer,
            scheduler: kernel.scheduler,
            now: () => kernel.clock.now(),
            ledger,
            profiles: kernel.profiles,
            person: world.slot.person,
            engineRun: runBounded,
            startLogin: startLoginProcess,
            connectLogin: connectLogin(kernel.scheduler, PEER_LIMITS.timeoutMs),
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
        "world.shares.invite": inviteRpc(sharing),
        "world.shares.revoked": revokedRpc(sharing),
      },
      listening: () => void sharing?.start(),
      stop: { quiesce: () => sharing?.stop() },
    };
  },
});
