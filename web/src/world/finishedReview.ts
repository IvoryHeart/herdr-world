import { deskKey } from "../../../shared/deskState";
import type { WorldDeskStore } from "./deskStateStore";
import { deskIdentity } from "./useDeskState";
import type { WorldFinished } from "./worldFinished";
import type { WorldLeafObject } from "./worldObject";

/**
 * The review World published with a finish Desk has no stop for (#1694):
 * one only the service's reads saw (herdr-core). Its stop names that finish,
 * so it is the agent's current stop, and a report shown for it is read for it.
 */
export function publishedReview(
  leaf: WorldLeafObject,
  finished: WorldFinished | undefined,
) {
  return finished?.entries.find(
    ({ pane }) =>
      pane.connectionId === leaf.connectionId &&
      pane.paneId === leaf.pane.pane_id,
  )?.review;
}

/**
 * Marks reviewed a finish World published with its own review. Undefined
 * when World published no such finish for the leaf, so the caller marks
 * Desk's own stop instead. A caller that showed one finish's report (`stop`)
 * marks only that finish of that agent: once World published a newer finish
 * or another agent at the pane, the shown report is stale and nothing is
 * sent, so the newer work stays unreviewed.
 */
export function reviewPublishedFinish(
  store: Pick<WorldDeskStore, "mutate">,
  leaf: WorldLeafObject,
  finished: WorldFinished | undefined,
  stop?: string,
): Promise<boolean> | undefined {
  const seen = publishedReview(leaf, finished);
  if (!seen) return undefined;
  if (
    stop !== undefined &&
    (stop !== seen.stop ||
      deskKey(seen.identity) !== deskKey(deskIdentity(leaf)))
  )
    return Promise.resolve(false);
  return store.mutate("world.desk.review", seen.identity, {
    stop_id: seen.stop,
    reviewed: true,
  });
}
