/**
 * Town's facts for Board (#787): the same read models Town reads, computed
 * from the same World with Town's own functions, so every number Board shows
 * is Town's number for the same thing. Nothing here is Board's own copy:
 *
 * - counts, hosts and unreviewed finishes are the Town summary
 *   (town/townSummary.ts) over Town's office projection with World's
 *   published reception order and finished agents (town/townWaiting.ts,
 *   #1694) applied as Town applies them;
 * - each agent's status as Town presents it (a finished, unreviewed agent is
 *   done; a reviewed one is quiet) comes from that same projection.
 */

import { EMPTY_OFFICE_OBSERVABILITY } from "../officeObservability";
import { withTownWaiting, type TownWaiting } from "../town/townWaiting";
import { townCalls, townSummary, type TownSummary } from "../town/townSummary";
import type { WorldNeedsYou } from "../worldNeedsYou";
import type { WorldAgentStatus, WorldObject } from "../worldObject";

export type BoardFacts = {
  summary: TownSummary;
  /** Each agent's status as Town presents it, by World node ID. */
  presented: ReadonlyMap<string, WorldAgentStatus>;
};

/** Town's office with World's reception order and finishes, as Board reads it. */
export function boardFacts(
  office: Parameters<typeof withTownWaiting>[0],
  waiting: TownWaiting,
  world: Pick<WorldObject, "nodeById">,
  asks: Parameters<typeof townSummary>[4],
  published: WorldNeedsYou,
): BoardFacts {
  const shown = withTownWaiting(office, waiting);
  const lastActivityAt = (nodeId: string | null) => {
    const node = nodeId ? world.nodeById.get(nodeId) : undefined;
    return node && (node.kind === "agent" || node.kind === "terminal")
      ? node.lastActivityAt
      : undefined;
  };
  const summary = townSummary(
    shown,
    townCalls(shown.roster),
    EMPTY_OFFICE_OBSERVABILITY,
    (agent) => lastActivityAt(agent.nodeId),
    asks,
    published,
  );
  const presented = new Map(
    shown.roster.map(({ agent }) => [agent.nodeId, agent.semanticStatus]),
  );
  return { summary, presented };
}
