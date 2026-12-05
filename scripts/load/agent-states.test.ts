import { expect, test } from "bun:test";
import type {
  WorldConnectionSnapshot,
  WorldSnapshotResult,
} from "../../server/src/world/snapshot-types";
import { agentStates, allIn, FINISHED } from "./agent-states";

const host = (
  panes: Record<string, string>,
  over: Partial<WorldConnectionSnapshot> = {},
) =>
  ({
    connection_id: "kit",
    state: "ready",
    generation: 2,
    snapshot_generation: 2,
    stale: false,
    snapshot: {
      panes: Object.entries(panes).map(([pane_id, status]) => ({
        pane_id,
        status,
      })),
    },
    ...over,
  }) as unknown as WorldConnectionSnapshot;

const world = (...connections: WorldConnectionSnapshot[]) =>
  ({ revision: 1, connections }) as unknown as WorldSnapshotResult;

const finished = (snapshot: WorldSnapshotResult, generation?: number) =>
  allIn(agentStates(snapshot, "kit", ["p1", "p2"], generation), FINISHED);

test("every agent seen finished on a fresh read of the run's generation", () => {
  const read = world(host({ p1: "done", p2: "idle" }));
  expect(agentStates(read, "kit", ["p1", "p2"])).toEqual({
    generation: 2,
    statuses: ["done", "idle"],
  });
  expect(finished(read, 2)).toBe(true);
  expect(finished(world(host({ p1: "done", p2: "working" })))).toBe(false);
});

test("a lost host, pane or generation never counts as finished", () => {
  expect(finished(world())).toBe(false);
  expect(finished(world(host({ p1: "done" })))).toBe(false);
  expect(finished(world(host({})))).toBe(false);
  expect(
    finished(world(host({ p1: "done", p2: "done" }, { snapshot: null }))),
  ).toBe(false);
  expect(
    finished(world(host({ p1: "done", p2: "done" }, { stale: true }))),
  ).toBe(false);
  expect(
    finished(world(host({ p1: "done", p2: "done" }, { state: "connecting" }))),
  ).toBe(false);
  expect(
    finished(
      world(host({ p1: "done", p2: "done" }, { snapshot_generation: 1 })),
    ),
  ).toBe(false);
  expect(
    finished(
      world(
        host(
          { p1: "done", p2: "done" },
          { generation: 3, snapshot_generation: 3 },
        ),
      ),
      2,
    ),
  ).toBe(false);
  expect(finished(world(host({ p1: "done", p2: "nonsense" })))).toBe(false);
  expect(allIn(agentStates(world(host({})), "kit", []), FINISHED)).toBe(false);
});
