/**
 * Moving several agents to one room, for every view that selects agents
 * (Town and the World view). There is no bulk command: the moves are World's
 * own, one at a time, each agent looked up again before its own, and the
 * first refusal or unknown result stops the rest. A set that would close a
 * room, or start an agent on another runtime, is refused whole: those stay
 * single moves, with their own confirmation. Pure but for the ports it is
 * given; roomSeat.ts decides each agent's seat.
 */

import type { OfficeAgent } from "../../herdrOfficeProjection";
import { roomSeat } from "./roomSeat";
import type { TownCarryCommand, TownDropModel } from "./townDropRules";
import { townMoveResult, type TownMoveOutcome } from "./townMoves";

type Model = Pick<TownDropModel, "rooms" | "desks" | "agents" | "agentSeats">;

/** An agent as the group was made: a later one in its place is not it. */
type GroupMember = {
  key: string;
  label: string;
  /** Its connection, runtime generation and terminal. */
  witness: string;
};

/** One of World's moves, and the agents it brings. */
type GroupStep = {
  members: GroupMember[];
  command: Extract<TownCarryCommand, { kind: "agent" | "desk" }>;
};

export type GroupMovePlan = {
  roomKey: string;
  /** What the pointer and the button say: "Move 3 agents to storefront". */
  title: string;
  steps: GroupStep[];
  /** Selected agents that are in the room already. */
  stays: GroupMember[];
};

const witnessOf = (agent: OfficeAgent) => {
  const at = agent.currentTerminalRef;
  return `${at.connectionId}\0${at.generation}\0${at.nativeId}`;
};

const agents = (count: number) => `${count} agent${count === 1 ? "" : "s"}`;

/** Who would move to `roomKey` and how, or why this set can't go together. */
export function planGroupMove(
  keys: readonly string[],
  roomKey: string,
  model: Model,
  /** Desks given out already, which the model may not show yet. */
  given: ReadonlySet<string> = new Set(),
): GroupMovePlan | { reason: string } {
  const room = model.rooms.get(roomKey);
  if (!room) return { reason: "That room is gone" };
  const leaving = new Set<string>();
  const stays: GroupMember[] = [];
  const members = new Map<string, GroupMember>();
  for (const key of new Set(keys)) {
    const agent = model.agents.get(key);
    if (!agent) return { reason: "One of the selected agents has gone" };
    const member = {
      key,
      label: agent.displayLabel,
      witness: witnessOf(agent),
    };
    if (agent.roomKey === roomKey) stays.push(member);
    else {
      leaving.add(key);
      members.set(key, member);
    }
  }
  if (!members.size)
    return {
      reason: `${stays.length === 1 ? "It is" : "They are"} already in ${room.displayLabel}`,
    };
  const steps: GroupStep[] = [];
  const taken = new Set(given);
  const desksLeaving = new Map<string, Set<string>>();
  for (const member of members.values()) {
    const seat = roomSeat(member.key, roomKey, model, leaving, taken);
    if ("reason" in seat)
      return { reason: `${member.label} can't go: ${seat.reason}` };
    if (seat.handoff)
      return {
        reason: `${member.label} would restart on another runtime: move it on its own`,
      };
    const { command } = seat;
    if (command.kind === "agent") {
      taken.add(command.deskKey);
      steps.push({ members: [member], command });
      continue;
    }
    // Agents that share a desk go with it, in one move.
    const together = steps.find(
      ({ command: other }) =>
        other.kind === "desk" && other.deskKey === command.deskKey,
    );
    if (together) {
      together.members.push(member);
      continue;
    }
    steps.push({ members: [member], command });
    const desk = model.desks.get(command.deskKey)!;
    if (desk.coreOpen) continue;
    const gone = desksLeaving.get(desk.roomKey) ?? new Set<string>();
    desksLeaving.set(desk.roomKey, gone.add(desk.key));
  }
  // Herdr closes a room when its last desk leaves.
  for (const [key, gone] of desksLeaving) {
    const source = model.rooms.get(key);
    if (gone.size >= (source?.observedDeskCount ?? 0))
      return {
        reason: `That would close ${source?.displayLabel ?? "their room"}: move its last desk on its own`,
      };
  }
  return {
    roomKey,
    title: `Move ${agents(members.size)} to ${room.displayLabel}`,
    steps,
    stays,
  };
}

export type GroupMoveState =
  | "waiting"
  | "moving"
  | "moved"
  /** It was in the room already. */
  | "stays"
  | "refused"
  /** It may have moved: World could not tell. */
  | "unknown"
  /** Not tried: an earlier one stopped the group. */
  | "skipped";

export type GroupMoveRow = {
  key: string;
  label: string;
  state: GroupMoveState;
  detail?: string;
};

/** Every selected agent's row before anything is sent. */
export const groupMoveRows = (plan: GroupMovePlan): GroupMoveRow[] => [
  ...plan.steps.flatMap(({ members }) =>
    members.map(({ key, label }) => ({
      key,
      label,
      state: "waiting" as const,
    })),
  ),
  ...plan.stays.map(({ key, label }) => ({
    key,
    label,
    state: "stays" as const,
  })),
];

/**
 * A step as it stands now: its agents are the ones the group was made of and
 * World still moves them the same way, or why not.
 */
function recheck(
  { members, command }: GroupStep,
  roomKey: string,
  model: Model,
  given: ReadonlySet<string>,
): { command: GroupStep["command"] } | { reason: string } {
  for (const member of members) {
    const agent = model.agents.get(member.key);
    if (!agent || witnessOf(agent) !== member.witness)
      return { reason: "It changed since you selected it" };
  }
  const now = planGroupMove(
    members.map(({ key }) => key),
    roomKey,
    model,
    given,
  );
  if ("reason" in now) return now;
  const [step, ...more] = now.steps;
  // Another free desk is as good; another desk of its own is a surprise.
  if (!step || more.length || step.command.kind !== command.kind)
    return { reason: "Its desk changed since you selected it" };
  return { command: step.command };
}

/**
 * Runs a plan's moves in order, telling `onRows` after every change. Resolves
 * with the last rows; never moves on past a refusal or an unknown result.
 */
export async function runGroupMove(
  plan: GroupMovePlan,
  ports: {
    /** World as it is now, read again before every move. */
    model(): Model;
    send(command: GroupStep["command"]): Promise<TownMoveOutcome>;
    onRows(rows: readonly GroupMoveRow[]): void;
    /** Whoever asked has left: nothing more is sent. */
    left(): boolean;
  },
): Promise<readonly GroupMoveRow[]> {
  let rows: readonly GroupMoveRow[] = groupMoveRows(plan);
  const put = (
    step: GroupStep,
    state: GroupMoveState,
    detail?: string,
  ): void => {
    const mine = new Set(step.members.map(({ key }) => key));
    rows = rows.map((row) =>
      mine.has(row.key)
        ? {
            key: row.key,
            label: row.label,
            state,
            ...(detail ? { detail } : {}),
          }
        : row,
    );
    ports.onRows(rows);
  };
  // The view may redraw only after the next step: what this run gave out is
  // remembered here.
  const given = new Set<string>();
  for (const [index, step] of plan.steps.entries()) {
    if (ports.left()) {
      for (const rest of plan.steps.slice(index)) put(rest, "skipped");
      break;
    }
    const now = recheck(step, plan.roomKey, ports.model(), given);
    let ended: GroupMoveState;
    if ("reason" in now) {
      ended = "refused";
      put(step, ended, now.reason);
    } else {
      put(step, "moving");
      if (now.command.kind === "agent") given.add(now.command.deskKey);
      try {
        const outcome = await ports.send(now.command);
        const result = townMoveResult(outcome);
        ended =
          result === "moved"
            ? "moved"
            : result === "returned"
              ? "refused"
              : "unknown";
        put(step, ended, outcome.message);
      } catch (cause) {
        ended = "unknown";
        put(step, ended, String(cause));
      }
    }
    if (ended === "moved") continue;
    for (const left of plan.steps.slice(index + 1)) put(left, "skipped");
    break;
  }
  return rows;
}

/** How a group's moves ended, in a line: "Moved 2 of 3 · tester: busy". */
export function groupMoveSummary(rows: readonly GroupMoveRow[]) {
  const asked = rows.filter(({ state }) => state !== "stays");
  const moved = asked.filter(({ state }) => state === "moved").length;
  const stop = asked.find(
    ({ state }) => state === "refused" || state === "unknown",
  );
  if (!stop) return `Moved ${agents(moved)}`;
  const why = stop.detail ?? "World could not say why";
  return `Moved ${moved} of ${asked.length} · ${stop.label} ${
    stop.state === "unknown" ? "may not have moved" : "did not move"
  }: ${why}`;
}
