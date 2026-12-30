import { expect, test } from "bun:test";
import { partitionTaskRuns } from "./deskPartition";
import type { WorldFinished } from "./worldFinished";
import type { WorldLeafObject, WorldObject } from "./worldObject";
import type { WorldTaskRun } from "../../../shared/worldTaskRuns";

const run = (state: WorldTaskRun["state"]): WorldTaskRun => ({
  name: "test",
  from: "package.json",
  state,
  ...(state === "running" ? {} : { exit_code: state === "passed" ? 0 : 1 }),
});

const leaf = (
  id: string,
  connectionId: string,
  taskRun?: WorldTaskRun,
): WorldLeafObject =>
  ({
    id,
    connectionId,
    kind: "terminal",
    pane: { pane_id: id },
    ...(taskRun ? { taskRun } : {}),
  }) as unknown as WorldLeafObject;

const host = (connectionId: string, stale: boolean) =>
  ({ connectionId, connection: { stale } }) as WorldObject["hosts"][number];

test("Desk puts failed task runs World published finished in To review, running ones In flight, the rest folded", () => {
  const world = {
    hosts: [host("live", false), host("lost", true)],
    leaves: [
      leaf("running", "live", run("running")),
      leaf("failed-late", "live", run("failed")),
      leaf("failed-early", "live", run("failed")),
      leaf("passed", "live", run("passed")),
      leaf("lost-running", "lost", run("running")),
      leaf("lost-failed", "lost", run("failed")),
      leaf("plain", "live"),
      leaf("agent", "live", run("running")),
    ],
  };
  // The service publishes a failed run as finished (oldest first); a lost
  // host has none.
  const finished: WorldFinished = {
    entries: [
      { pane: { connectionId: "live", paneId: "failed-early" }, task: true },
      { pane: { connectionId: "live", paneId: "failed-late" }, task: true },
    ],
  };
  const lanes = partitionTaskRuns(
    world,
    finished,
    (each) => each.id === "agent",
  );
  const ids = (list: WorldLeafObject[]) => list.map((each) => each.id);
  expect(ids(lanes.review)).toEqual(["failed-early", "failed-late"]);
  expect(ids(lanes.working)).toEqual(["running"]);
  expect(ids(lanes.ended)).toEqual(["passed", "lost-running", "lost-failed"]);

  // Before World publishes it finished, a failed run is not To review.
  const unpublished = partitionTaskRuns(world, undefined);
  expect(unpublished.review).toEqual([]);
  expect(ids(unpublished.working)).toEqual(["running", "agent"]);
});
