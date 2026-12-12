/**
 * What a press on an agent opens in every spatial view (Town, the World
 * view). Apart from press.ts, which the renderers read, so the Inspector's
 * selection rules stay out of what draws them.
 */

import type { OfficeAgent } from "../herdrOfficeProjection";
import type { TownOpens } from "../officePreferences";
import { worldNodeOpenView } from "../worldInspectorSelection";
import type { WorldObject } from "../worldObject";

/**
 * What a press on an agent opens in every spatial view, as every view
 * opens it (worldNodeOpenView): its chat when Chat can read it and the
 * Agents open setting chooses Chat, else its terminal; an agent World only
 * watches, its peek, which says why (a live core agent opens).
 */
export function townAgentOpens(
  world: WorldObject,
  agent: OfficeAgent,
  opens: TownOpens,
): "peek" | "chat" | "terminal" {
  if (agent.viewOnly && !agent.coreChat) return "peek";
  const node = world.nodeById.get(agent.nodeId);
  const view = node
    ? worldNodeOpenView(node, opens)
    : opens === "chat"
      ? "history"
      : "terminal";
  return view === "history" ? "chat" : "terminal";
}
