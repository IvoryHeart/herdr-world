import type { OrderTarget } from "../spatial/move/orders";
import type { IslesTruck } from "./islesYard";
import type { IslesTarget } from "./islesTargets";

/**
 * What a target on the islands is to a right-click's order
 * (spatial/move/orders.ts): a house its room, a desk or its + the room it is
 * in, a truck its pull request, a stop or the bus depot the bin; anything
 * else, and open ground, nothing.
 */
export function islesOrderTarget(
  target: IslesTarget | null,
  trucks: readonly Pick<IslesTruck, "key" | "ref" | "why">[],
): OrderTarget | null {
  switch (target?.kind) {
    case "house":
    case "seat":
      return target.plot ? { kind: "room", key: target.plot } : null;
    case "desk":
      return target.item ? { kind: "desk", key: target.item } : null;
    case "agent":
      return target.agent ? { kind: "agent", key: target.agent } : null;
    case "truck": {
      const truck = trucks.find(({ key }) => key === target.item);
      return truck
        ? { kind: "pullRequest", ref: truck.ref, why: truck.why }
        : null;
    }
    case "stop":
      return { kind: "bin" };
    default:
      return null;
  }
}
