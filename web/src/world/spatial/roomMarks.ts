/**
 * What a room's label shows of its desks (the Room labels setting, owner try
 * 5, item 14): by default only the marks that point at attention, red (it
 * needs you: blocked, a question, out of fuel) and green (done, to
 * review), so a label stays short; or every desk, working and dark too.
 * The marks are each desk's urgency as World publishes its agents
 * (urgency.ts `agentUrgency`), never a count a view makes.
 */

import { AGENT_URGENCY_ORDER, type AgentUrgency } from "./urgency";

export type RoomMarks = "attention" | "all";

export const ROOM_MARKS_DEFAULT: RoomMarks = "attention";

/** A saved Room labels choice, or the default for anything else. */
export const roomMarks = (value: unknown): RoomMarks =>
  value === "all" ? "all" : ROOM_MARKS_DEFAULT;

const URGENT = new Set<string>(AGENT_URGENCY_ORDER);

/** A room's desk marks as its label shows them, in desk order. */
export function roomMarksShown<M extends AgentUrgency | string | null>(
  marks: readonly M[],
  shown: RoomMarks,
): M[] {
  return shown === "all"
    ? [...marks]
    : marks.filter((mark) => mark !== null && URGENT.has(mark));
}
