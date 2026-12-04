import type { WorldDeskStore } from "./deskStateStore";
import type { WorldFinished } from "./worldFinished";
import type { WorldLeafObject } from "./worldObject";

/**
 * Marks reviewed a finish World published with its own review (#1694): one
 * only the service's reads saw, which Desk holds no stop for (herdr-core).
 * Undefined when World published no such finish for the leaf, so the caller
 * marks Desk's own stop instead.
 */
export function reviewPublishedFinish(
  store: Pick<WorldDeskStore, "mutate">,
  leaf: WorldLeafObject,
  finished: WorldFinished | undefined,
): Promise<boolean> | undefined {
  const seen = finished?.entries.find(
    ({ pane }) =>
      pane.connectionId === leaf.connectionId &&
      pane.paneId === leaf.pane.pane_id,
  )?.review;
  if (!seen) return undefined;
  return store.mutate("world.desk.review", seen.identity, {
    stop_id: seen.stop,
    reviewed: true,
  });
}
