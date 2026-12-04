import { defineFeature, featureKey } from "../contract";
import { declare, object, policies, result } from "../../verbs/declaration";
import { ownerPresence } from "./clock";

/**
 * When each browser page last saw the owner (input on a visible tab), by
 * the service's clock: `herdr-world open` (#1383) shows its element in the
 * page seen most recently. Kept per socket, in memory, and gone with it.
 */
export type PresenceSockets = {
  lastSeen(socket: object): number | undefined;
};

export const presenceKey = featureKey<PresenceSockets>("presence");
export const feature = defineFeature({
  id: presenceKey,
  capability: "world-surfaces/desk-attention",
  requires: [],
  verbs: [
    declare(
      "rpc",
      "world.presence.seen",
      object(),
      result,
      "reconcilable",
      policies({ browser: "allow" }),
      ["world"],
      ["operation owner validation"],
    ),
  ],
  create: () => {
    const seen = new WeakMap<object, number>();
    return {
      api: { lastSeen: (socket) => seen.get(socket) },
      rpc: {
        "world.presence.seen": ({ id, method, sendReply, ws }) => {
          const sighting = ownerPresence.seen();
          seen.set(ws, sighting.now);
          sendReply({ id, result: sighting }, method);
        },
      },
    };
  },
});
