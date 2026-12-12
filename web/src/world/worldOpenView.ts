/**
 * Which Inspector views a World node opens in, and which it opens first, as
 * every view opens it. Kept apart from worldInspectorSelection.ts, which
 * reaches the whole app, so a spatial view's renderer can ask what a press
 * opens (spatial/agentOpens.ts) without it.
 */

import type { InspectorView } from "../workspaceResource";
import type { TownOpens } from "./officePreferences";
import { isCoreResourceNode, type WorldObjectNode } from "./worldObject";

export function worldIntentViews(node: WorldObjectNode): InspectorView[] {
  if (node.kind === "host") return [];
  // A live herdr-core node opens in the same Inspector: an agent's Chat
  // (the shared Chat, read through core), the watched terminal, Files and
  // Changes.
  const leaf = node.kind === "agent" || node.kind === "terminal" ? node : null;
  const core = leaf !== null && isCoreResourceNode(leaf);
  const coreChat =
    core && leaf.kind === "agent" && leaf.pane.runtime === "herdr-core";
  const coreTerminal = core && leaf.watch !== undefined;
  return [
    ...(coreChat ? (["history"] as const) : []),
    ...(node.capabilities.openTerminal || coreTerminal
      ? (["terminal"] as const)
      : []),
    ...(node.capabilities.files ? (["files"] as const) : []),
    ...(node.capabilities.changes ? (["changes"] as const) : []),
    ...(node.kind === "agent" && node.capabilities.agentHistory
      ? (["history"] as const)
      : []),
  ];
}

export function worldIntentInitialView(
  node: WorldObjectNode,
  preferred: InspectorView | null,
): InspectorView | null {
  const views = worldIntentViews(node);
  if (preferred && views.includes(preferred)) return preferred;
  if (views.includes("terminal")) return "terminal";
  return views[0] ?? null;
}

/**
 * What opening an agent or terminal shows, wherever it is opened (Town,
 * Board, Desk): prefer Chat when Agents open chooses it. The window stays on
 * Terminal until its conversation can actually be read. A plain shell opens
 * Terminal.
 */
export function worldNodeOpenView(
  node: WorldObjectNode,
  opens: TownOpens,
): InspectorView | null {
  if (
    opens === "chat" &&
    node.kind === "agent" &&
    worldIntentViews(node).includes("history")
  )
    return "history";
  return worldIntentInitialView(node, "terminal");
}
