import type { WorldAgentStatus } from "../worldObject";
import type { AgentUrgency } from "./urgency";

/**
 * The agent-state colours every view draws with: Town's status blocks over
 * its agents (town/townRenderer.ts), Board's night surface
 * (boardAppearance.css) and the World view's screens and windows draw from
 * this one palette, so the views read as one World (#906).
 * Idle and no-signal never glow in Town; Board's quiet squares use the last
 * two, a cool grey and a soft violet that sit back on the night ground.
 */
export const TOWN_STATE_COLORS: Readonly<Record<WorldAgentStatus, string>> = {
  working: "#6fc3ff",
  blocked: "#ffb547",
  done: "#7be08f",
  idle: "#8b93ad",
  unknown: "#c3a2ff",
};

/** A state colour as the number Pixi draws with. */
export const townStateColorNumber = (status: WorldAgentStatus) =>
  Number.parseInt(TOWN_STATE_COLORS[status].slice(1), 16);

/**
 * Each attention mark's colour (urgency.ts), as Town paints its bubbles
 * (town/townSprites.ts): the amber exclamation, the blue question mark, the
 * red fuel can and the green finish. The World view lights a desk's window
 * with its agent's mark; a mark always comes with text as well.
 */
export const AGENT_MARK_COLORS: Readonly<Record<AgentUrgency, string>> = {
  blocked: TOWN_STATE_COLORS.blocked,
  ask: "#4f7cc9",
  fuel: "#c43d3d",
  done: TOWN_STATE_COLORS.done,
};
