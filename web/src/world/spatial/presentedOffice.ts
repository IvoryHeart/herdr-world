import { useMemo } from "react";
import type { AgentUsageStop } from "../../../../shared/usageStop";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { WorldObject } from "../worldObject";
import { withTownOutOfFuel } from "./outOfFuel";
import { useTownWaiting, withTownWaiting } from "./waiting";

/**
 * The office as every spatial view presents it (Town, the World view):
 * World's reception order and finished, unreviewed agents (waiting.ts, as
 * `world.snapshot` publishes them over `world`), and agents stopped on a
 * usage limit out of fuel (outOfFuel.ts). `stops` are the current usage
 * stops. The office stays the same object while its inputs are.
 */
export function usePresentedOffice(
  world: Pick<WorldObject, "leaves">,
  observed: HerdrOfficeProjection,
  stops: ReadonlyMap<string, AgentUsageStop>,
): HerdrOfficeProjection {
  const waiting = useTownWaiting(world);
  return useMemo(
    () => withTownOutOfFuel(withTownWaiting(observed, waiting), stops),
    [observed, waiting, stops],
  );
}
