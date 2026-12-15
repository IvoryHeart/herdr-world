import { runBounded } from "../../containers/bounded-run";
import { connectLogin } from "../../share/login/connect";
import { startLoginProcess } from "../../share/login/process";
import { PEER_LIMITS } from "../../share/peer/protocol";
import { tailscaleIdentity } from "../../share/identity/tailscale";
import { createSharing, type Sharing } from "../../share/grants/compose";
import { sendToPeer } from "../../share/peer/client";
import { bunPeerServe } from "../../share/peer/listener";
import { containersKey } from "../containers/register";
import { defineFeature, type FeatureRpcHandler, featureKey } from "../contract";
import { sharingVerbs } from "./verbs";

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
              containerKey: world.slot.containerKey,
            },
            publish: world.publish,
            lettersChanged: world.lettersChanged,
            log: (message) => kernel.logger.warn(message),
          })
        : null;
    if (world) world.slot.service = sharing;
    if (sharing) {
      world?.routes?.slot.fill(sharing.routes);
      world?.showLetters(sharing.letters);
    }
    return {
      api: sharing,
      rpc: { "world.shares.invite": inviteRpc(sharing) },
      listening: () => void sharing?.start(),
      stop: { quiesce: () => sharing?.stop() },
    };
  },
});
