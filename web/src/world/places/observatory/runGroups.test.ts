import { expect, test } from "bun:test";
import type { UsageAnalyticsIdentity } from "../../../../../shared/usageAnalytics";
import type { WorldObject } from "../../worldObject";
import {
  type ObservatoryRunNames,
  observatoryGroupLabel,
  worldRunNames,
} from "./runGroups";

/*
 * A group of the week's runs, named as both views name it: World's agent
 * or room, the read's project; one gone is "Earlier", none is "No".
 */

const id = (over: Partial<UsageAnalyticsIdentity>): UsageAnalyticsIdentity => ({
  connection_id: "c1",
  connection_generation: 1,
  agent_id: null,
  pane_id: null,
  workspace_id: null,
  project_id: null,
  ...over,
});

const names: ObservatoryRunNames = {
  agent: (identity) => (identity?.pane_id === "p1" ? "builder" : null),
  room: (identity) => (identity?.workspace_id === "w1" ? "storefront" : null),
};
const projects = [{ id: "proj-1", label: "example-org/widgets" }];

test("a group is named by World's agent, room or the read's project, else Earlier or No", () => {
  const label = (
    grouping: "agent" | "project" | "room",
    dimension: string | null,
    identity: UsageAnalyticsIdentity | null,
  ) =>
    observatoryGroupLabel(
      grouping,
      { dimension, identity },
      projects as never,
      names,
    );
  expect(label("agent", "a1", id({ pane_id: "p1" }))).toBe("builder");
  expect(label("agent", "a2", id({ pane_id: "gone" }))).toBe("Earlier agent");
  expect(label("agent", null, null)).toBe("No agent");
  expect(label("room", "r", id({ workspace_id: "w1" }))).toBe("storefront");
  expect(label("room", "r", id({ workspace_id: "w9" }))).toBe("Earlier room");
  expect(label("room", null, null)).toBe("No room");
  expect(label("project", "proj-1", null)).toBe("example-org/widgets");
  expect(label("project", "proj-9", null)).toBe("Earlier project");
  expect(label("project", null, null)).toBe("No project");
});

test("World's names: the agent in the run's pane on its connection, the room by its workspace", () => {
  const world = {
    leaves: [
      {
        kind: "agent",
        connectionId: "c1",
        pane: { pane_id: "p1" },
        name: "builder",
      },
      {
        kind: "terminal",
        connectionId: "c1",
        pane: { pane_id: "p2" },
        name: "shell",
      },
    ],
    spaces: [
      {
        connectionId: "c1",
        workspace: { workspace_id: "w1", name: "storefront" },
      },
    ],
  } as unknown as Pick<WorldObject, "leaves" | "spaces">;
  const named = worldRunNames(world);
  expect(named.agent(id({ pane_id: "p1" }))).toBe("builder");
  // A shell is no agent; another connection's pane is not this one.
  expect(named.agent(id({ pane_id: "p2" }))).toBeNull();
  expect(named.agent(id({ connection_id: "c2", pane_id: "p1" }))).toBeNull();
  expect(named.agent(null)).toBeNull();
  expect(named.room(id({ workspace_id: "w1" }))).toBe("storefront");
  expect(named.room(id({ workspace_id: "w2" }))).toBeNull();
});
