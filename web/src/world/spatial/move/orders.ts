/**
 * What a right-click would order the selected agents to do, for every view
 * that selects agents: said by the pointer before the press, and done with
 * the moves, message and bin World already has. A room or desk moves them; a
 * pull request or another agent opens a message to one of them, filled in
 * and never sent; a bus stop puts one in the bin; open ground orders
 * nothing. Pure: the view runs the order.
 */

import { type GroupMovePlan, planGroupMove } from "./groupMove";
import {
  type TownCarryCommand,
  townCarryCommand,
  townCarryFor,
  type TownDropHit,
  type TownDropModel,
  townDropTarget,
} from "./townDropRules";

/** What the pointer is over, as an order reads it. */
export type OrderTarget =
  | Extract<TownDropHit, { kind: "room" | "desk" | "agent" }>
  /** A pull request by its reference ("owner/repo#12") and what World says of it. */
  | { kind: "pullRequest"; ref: string; why: string }
  | { kind: "bin"; stop: string | null };

export type Order =
  /** One agent's move, with today's own confirmations. */
  | { kind: "move"; command: TownCarryCommand; label: string }
  /** Several agents' moves: shown first, then one by one (groupMove.ts). */
  | { kind: "group"; plan: GroupMovePlan; label: string }
  | { kind: "message"; agentKey: string; text: string; label: string }
  | { kind: "bin"; agentKey: string; stop: string | null; label: string }
  /** Nothing to do there, and why when there is something to say. */
  | { kind: "none"; reason: string | null };

const none = (reason: string | null = null): Order => ({
  kind: "none",
  reason,
});

/** A job for one goes to one: a resting agent first, else the first selected. */
function oneOf(keys: readonly string[], model: TownDropModel) {
  const agents = keys.flatMap((key) => {
    const agent = model.agents.get(key);
    return agent && !agent.stale && (agent.canOpenInSpaces || agent.coreChat)
      ? [agent]
      : [];
  });
  return (
    agents.find(
      ({ semanticStatus }) =>
        semanticStatus === "idle" || semanticStatus === "done",
    ) ?? agents[0]
  );
}

/** The order `target` means for the agents selected, `keys`. */
export function orderFor(
  keys: readonly string[],
  target: OrderTarget | null,
  model: TownDropModel,
): Order {
  const only = keys.length === 1 ? keys[0]! : null;
  if (!target || !keys.length) return none();
  if (target.kind === "agent") {
    // An agent has nothing to be told about itself.
    if (keys.includes(target.key)) return none();
    const about = model.agents.get(target.key);
    if (!about) return none();
    const room = model.rooms.get(about.roomKey)?.displayLabel;
    return message(
      keys,
      model,
      `About ${about.displayLabel}${room ? ` in ${room}` : ""}: `,
      `about ${about.displayLabel}`,
    );
  }
  if (target.kind === "pullRequest")
    return message(
      keys,
      model,
      `Please look at ${target.ref}: ${target.why}.`,
      `about #${target.ref.split("#").pop()}`,
    );
  if (target.kind === "bin") {
    if (!only) return none("Only one agent at a time goes in the bin");
    const agent = model.agents.get(only);
    return agent
      ? {
          kind: "bin",
          agentKey: only,
          stop: target.stop,
          label: `Put ${agent.displayLabel} in the bin`,
        }
      : none("That agent has gone");
  }
  if (only) {
    const drag = townCarryFor({ kind: "agent", key: only }, model);
    if (!drag) return none("That agent can't be moved now");
    const drop = townDropTarget(drag, target, model);
    drag.target = drop;
    return drop.key
      ? {
          kind: "move",
          command: townCarryCommand(drag, drop.key),
          label: drop.label,
        }
      : none(drop.label);
  }
  // Several agents go to a room, never all to one desk.
  const roomKey =
    target.kind === "room" ? target.key : model.desks.get(target.key)?.roomKey;
  const plan = roomKey ? planGroupMove(keys, roomKey, model) : null;
  if (!plan) return none();
  return "reason" in plan
    ? none(plan.reason)
    : { kind: "group", plan, label: plan.title };
}

function message(
  keys: readonly string[],
  model: TownDropModel,
  text: string,
  about: string,
): Order {
  const agent = oneOf(keys, model);
  return agent
    ? {
        kind: "message",
        agentKey: agent.key,
        text,
        label: `Write to ${agent.displayLabel} ${about}`,
      }
    : none("None of the selected agents can be written to now");
}
