import type { EdgeMark, EdgeTarget } from "../spatial/edgeArrows";
import type { IslesAgent } from "./islesModel";
import type { IslesTarget } from "./islesTargets";

/**
 * Where the World view's marked agents stand for the shared edge arrows
 * (spatial/edgeArrows.ts): those Town's arrows point at too, by the same
 * marks. An agent behind the camera points the way you would turn.
 */

const EDGE_MARK: Partial<Record<NonNullable<IslesAgent["mark"]>, EdgeMark>> = {
  blocked: "needs",
  ask: "asks",
  done: "done",
};

/** The agents an arrow may point at, each at its label's anchor. */
export type IslesEdgeAgent = Omit<EdgeTarget, "x" | "y"> & {
  at: { x: number; y: number; z: number };
};

/**
 * The marked agents of the islands shown. `reviewing`: agents whose finished
 * work Needs you still lists though their mark has gone (townEdgeMarked).
 */
export function islesEdgeAgents(
  targets: readonly IslesTarget[],
  agents: readonly Pick<IslesAgent, "key" | "mark" | "grey">[],
  reviewing: ReadonlySet<string>,
): IslesEdgeAgent[] {
  const of = new Map(agents.map((agent) => [agent.key, agent]));
  const out = new Map<string, IslesEdgeAgent>();
  for (const target of targets) {
    if (target.kind !== "agent" || !target.agent || out.has(target.agent))
      continue;
    const agent = of.get(target.agent);
    if (!agent || agent.grey) continue;
    const mark =
      (agent.mark && EDGE_MARK[agent.mark]) ??
      (reviewing.has(agent.key) ? "done" : undefined);
    if (!mark) continue;
    out.set(agent.key, {
      key: agent.key,
      mark,
      buildingKey: target.plot ?? target.island,
      at: { x: target.x, y: target.y, z: target.z },
    });
  }
  return [...out.values()];
}

/** The agents where the view has them now, in CSS pixels. */
export function islesEdgeTargets(
  agents: readonly IslesEdgeAgent[],
  project: (
    x: number,
    y: number,
    z: number,
  ) => { x: number; y: number; front: boolean },
  size: { width: number; height: number },
): EdgeTarget[] {
  const cx = size.width / 2;
  const cy = size.height / 2;
  return agents.map(({ at, ...agent }) => {
    const { x, y, front } = project(at.x, at.y, at.z);
    if (front) return { ...agent, x, y };
    // Projected from behind, a point lands mirrored through the middle: turn
    // it back, and well past the edge, for it is never on screen.
    const dx = cx - x;
    const dy = cy - y;
    const away = (size.width + size.height) / (Math.hypot(dx, dy) || 1);
    return {
      ...agent,
      x: cx + dx * away,
      y: dx || dy ? cy + dy * away : cy + size.width + size.height,
    };
  });
}
