import type { TownEdgeMark } from "./townEdgeArrows";
import { townBuildingOf } from "../spatial/hostGroups";
import { townNeedsYouAgentKey, type TownAgentRef } from "../spatial/next";

/** An agent an edge arrow may point at, with its mark and building. */
export type TownEdgeMarked = {
  key: string;
  mark: TownEdgeMark;
  /** The building it stands in (townBuildingOf), not its runtime host. */
  buildingKey: string;
};

/**
 * The agents edge arrows point at: those with a mark in Town, plus finished
 * work Needs you lists for review that Town shows idle. Town marks a finish
 * only when it saw the agent busy, so after a reload the shared review state,
 * as Needs you reads it, is what keeps that work findable.
 */
export function townEdgeMarked(
  marked: readonly TownEdgeMarked[],
  order: readonly { leafId: string | null; mark: TownEdgeMark }[],
  agents: ReadonlyMap<string, TownAgentRef>,
): TownEdgeMarked[] {
  const seen = new Set(marked.map((agent) => agent.key));
  const list = [...marked];
  for (const item of order) {
    if (item.mark !== "done") continue;
    const key = townNeedsYouAgentKey(agents, item.leafId);
    const agent = key ? agents.get(key) : undefined;
    if (!agent || agent.stale || seen.has(agent.key)) continue;
    seen.add(agent.key);
    list.push({
      key: agent.key,
      mark: "done",
      buildingKey: townBuildingOf(agent),
    });
  }
  return list;
}
