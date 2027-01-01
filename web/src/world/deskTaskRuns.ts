import type { WorldLeafObject, WorldObject } from "./worldObject";
import type { WorldFinished } from "./worldFinished";

/**
 * Desk's task runs (openspec project-tasks), from what World published: a
 * failed run in World's finished set joins To review in that order, a run
 * still going on a live host is In flight, and every other run (passed, or
 * on a host World lost contact with) is an ended run In flight folds away.
 * Terminals Desk already shows as agents are left out.
 */
export function partitionTaskRuns(
  world: Pick<WorldObject, "hosts" | "leaves">,
  finished: WorldFinished | undefined,
  skip: (leaf: WorldLeafObject) => boolean = () => false,
) {
  const runs = world.leaves.filter((leaf) => leaf.taskRun && !skip(leaf));
  if (!runs.length) return { review: runs, working: runs, ended: runs };
  const stale = new Set(
    world.hosts
      .filter((host) => host.connection.stale)
      .map((host) => host.connectionId),
  );
  const order = new Map(
    (finished?.entries ?? [])
      .filter((entry) => entry.task)
      .map((entry, index) => [
        `${entry.pane.connectionId}\u0000${entry.pane.paneId}`,
        index,
      ]),
  );
  const place = (leaf: WorldLeafObject) =>
    order.get(`${leaf.connectionId}\u0000${leaf.pane.pane_id}`);
  const review = runs
    .filter((leaf) => place(leaf) !== undefined)
    .sort((left, right) => place(left)! - place(right)!);
  const working: WorldLeafObject[] = [];
  const ended: WorldLeafObject[] = [];
  for (const leaf of runs) {
    if (place(leaf) !== undefined) continue;
    if (leaf.taskRun?.state === "running" && !stale.has(leaf.connectionId))
      working.push(leaf);
    else ended.push(leaf);
  }
  return { review, working, ended };
}
