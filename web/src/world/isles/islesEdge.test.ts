import { expect, test } from "bun:test";
import { edgeArrows } from "../spatial/edgeArrows";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { townEdgeArrows, type TownEdgeMark } from "../town/townEdgeArrows";
import { islesEdgeAgents, islesEdgeTargets } from "./islesEdge";
import type { IslesTarget } from "./islesTargets";

/*
 * The World view's edge arrows: the agents and marks Town's arrows show, by
 * the same rules, where the 3D camera has them.
 */
const { scene } = sceneOf([
  { name: "home", rooms: [["blocked", "working"], ["done"], ["idle"]] },
]);
const targets = scene.agents.map(
  (agent, n): IslesTarget => ({
    key: `agent:${agent.key}`,
    kind: "agent",
    island: agent.island,
    name: agent.key,
    text: agent.key,
    x: 100 * (n + 1),
    y: 0,
    z: 0,
    radius: 1,
    priority: 0,
    agent: agent.key,
    plot: agent.plot,
  }),
);
const size = { width: 80, height: 60 };
const rect = { left: 0, top: 0, right: 80, bottom: 60 };

test("they point at the agents, and with the marks, Town's point at", () => {
  const agents = islesEdgeAgents(targets, scene.agents, new Set());
  const arrows = edgeArrows(
    islesEdgeTargets(agents, (x, y) => ({ x, y, front: true }), size),
    rect,
  );
  const marks: Partial<Record<string, TownEdgeMark>> = {
    blocked: "needs",
    done: "done",
  };
  const town = townEdgeArrows(
    scene.agents.flatMap((agent, n) => {
      const mark = marks[agent.status];
      return mark
        ? [
            {
              key: agent.key,
              mark,
              buildingKey: agent.plot,
              x: 100 * (n + 1),
              y: 0,
            },
          ]
        : [];
    }),
    {
      x: 40,
      y: 30,
      z: 1,
      viewport: {
        ...size,
        inset: { left: 0, top: 0, right: 0, bottom: 0 },
      },
    },
    "room",
  );
  expect(arrows).toEqual(town);
  expect(arrows[0]!.mark).toBe("needs");
});

test("finished work still to review has one, a stale agent has none", () => {
  const idle = scene.agents.find(({ status }) => status === "idle")!;
  const marked = (reviewing: string[], agents = scene.agents) =>
    islesEdgeAgents(targets, agents, new Set(reviewing)).map(({ key }) => key);
  expect(marked([])).not.toContain(idle.key);
  expect(marked([idle.key])).toContain(idle.key);
  expect(
    marked(
      [idle.key],
      scene.agents.map((agent) => ({ ...agent, grey: true })),
    ),
  ).toEqual([]);
});

test("an agent behind the camera points the way to turn, never on screen", () => {
  const [agent] = islesEdgeAgents(targets, scene.agents, new Set());
  // Mirrored through the middle: it says left, the agent is to the right.
  const [at] = islesEdgeTargets(
    [agent!],
    () => ({ x: 30, y: 30, front: false }),
    size,
  );
  expect(at!.x).toBeGreaterThan(size.width);
  const [arrow] = edgeArrows([at!], rect);
  expect(arrow!.compass).toBe("east");
});
