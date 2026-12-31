import { afterEach, expect, test } from "bun:test";
import { sceneOf } from "../../testing/isles-scale/islesSceneFixture";
import {
  liveSelection,
  type SpatialRef,
  spatialRef,
  spatialSelection,
} from "./selection";

const { office } = sceneOf([{ name: "local", rooms: [["working", "idle"]] }]);
const agent = office.roster[0]!.agent;
const room = office.rooms[0]!;

afterEach(() => spatialSelection.set([]));

test("an agent or room is held with the connection and generation it was selected on; one that is not there has no ref", () => {
  expect(spatialRef(office, "agent", agent.key)).toEqual({
    kind: "agent",
    key: agent.key,
    connectionId: agent.currentPaneRef.connectionId,
    generation: agent.currentPaneRef.generation,
  });
  expect(spatialRef(office, "room", room.key)).toMatchObject({
    kind: "room",
    generation: room.workspaceRef.generation,
  });
  expect(spatialRef(office, "agent", "gone")).toBeNull();
});

test("before an action the selection is checked again: an ended agent, a new generation or another connection drops out, never another in its place", () => {
  const held = spatialRef(office, "agent", agent.key)!;
  const place: SpatialRef = { kind: "place", key: "library" };
  expect(liveSelection([held, place], office)).toEqual([held, place]);
  const ended = {
    ...office,
    roster: office.roster.filter((one) => one.agent !== agent),
  };
  expect(liveSelection([held, place], ended)).toEqual([place]);
  for (const change of [
    { generation: agent.currentPaneRef.generation + 1 },
    { connectionId: "another" },
  ]) {
    const again = {
      ...office,
      roster: office.roster.map((one) =>
        one.agent === agent
          ? {
              ...one,
              agent: {
                ...agent,
                currentPaneRef: { ...agent.currentPaneRef, ...change },
              },
            }
          : one,
      ),
    };
    expect(liveSelection([held], again)).toEqual([]);
  }
});

test("listeners hear a change of selection, and not the same one set again", () => {
  let heard = 0;
  const stop = spatialSelection.subscribe(() => heard++);
  const held = spatialRef(office, "agent", agent.key)!;
  spatialSelection.set([held]);
  spatialSelection.set([{ ...held }]);
  expect(heard).toBe(1);
  expect(spatialSelection.get()).toEqual([held]);
  spatialSelection.set([]);
  expect(heard).toBe(2);
  stop();
  spatialSelection.set([held]);
  expect(heard).toBe(2);
});
