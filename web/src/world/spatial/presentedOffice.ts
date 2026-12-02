import { useMemo, useRef } from "react";
import type { AgentUsageStop } from "../../../../shared/usageStop";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { reviewedAgentKeys } from "../useReviewedWork";
import type { WorldLeafObject, WorldObject } from "../worldObject";
import { useTownFinished, withTownFinished } from "./finished";
import { withTownOutOfFuel } from "./outOfFuel";

const leafOf = (world: WorldObject, nodeId: string): WorldLeafObject | null => {
  const node = world.nodeById.get(nodeId);
  return node && (node.kind === "agent" || node.kind === "terminal")
    ? (node as WorldLeafObject)
    : null;
};

/**
 * The office as every spatial view presents it (Town, the World view):
 * agents that finished unchecked are done, checked ones idle (finished.ts,
 * the page's one observation over `aggregate`, the unfiltered World), and
 * agents stopped on a usage limit are out of fuel (outOfFuel.ts).
 * `reviewed` is the one reviewed record
 * (useReviewedWork); `stops` the current usage stops. Returns the presented
 * office, the finishes and the agents whose finished work is checked; each
 * stays the same object while its inputs are.
 */
export function usePresentedOffice(
  world: WorldObject,
  observed: HerdrOfficeProjection,
  reviewed: (leaf: WorldLeafObject) => boolean,
  stops: ReadonlyMap<string, AgentUsageStop>,
  aggregate: WorldObject = world,
) {
  const { finished } = useTownFinished(aggregate);
  // Read the latest World without recomputing on every revision: only the
  // roster, the finishes and the reviewed record decide the checked keys.
  const latestWorld = useRef(world);
  latestWorld.current = world;
  const checked = useRef<ReadonlySet<string>>(new Set());
  const seen = useMemo(
    () =>
      (checked.current = reviewedAgentKeys(
        observed.roster,
        finished,
        (nodeId) => leafOf(latestWorld.current, nodeId),
        reviewed,
        checked.current,
      )),
    [observed, finished, reviewed],
  );
  const office = useMemo(
    () => withTownOutOfFuel(withTownFinished(observed, finished, seen), stops),
    [observed, finished, seen, stops],
  );
  return { office, finished, seen };
}
