// What the selected thing is, as World publishes it, and what this window can
// do with it. The nine actions and their places come from the shared table
// (rules/townCard.js); the app only looks and opens. It answers, chats,
// marks done, starts, bins and pairs nothing: those stay in place, dimmed,
// and World's page does them.
import { notify, run } from "herdr";
import { openDesk } from "../desks.js";
import { town } from "../facts.js";
import { state } from "../feeds.js";
import { NEEDS_WORLD, openInWorld } from "../world.js";
import { memory, select, selected, told } from "./memory.js";
import { closePlace, openPlace, toSpaces } from "./places.js";
import { townActions } from "./rules/townCard.js";
import { townNextStep } from "./rules/townNext.js";
import { liveRefs, refOf } from "./selection.js";

export const IN_WORLD = "Do this in World's page";
/** Until World has the move command (#1993), a desk does not lift here. */
export const NO_MOVE = `Moving a desk needs a newer World than ${NEEDS_WORLD}: its move command.`;
export const movable = () => false;

const PLACE_NAMES = {
  post: "Post office",
  warehouse: "Warehouse",
  shipyard: "Shipyard",
  library: "Library",
  university: "University",
  observatory: "Observatory",
  apartments: "Apartments",
  center: "City hall",
};

/** The building of an agent's room. */
const hostOf = (agent, view = town()) =>
  (view?.hosts ?? []).find((host) =>
    host.rooms.some((room) => room.key === agent.roomKey),
  );

/** An agent or room World lists now, by its key. */
function find(kind, key, view = town()) {
  const hosts = view?.hosts ?? [];
  if (kind === "room")
    for (const host of hosts) {
      const room = host.rooms.find((one) => one.key === key);
      if (room) return { room, host };
    }
  if (kind === "agent") {
    // An agent, or a plain terminal that asked something.
    const agent =
      view?.people.find((one) => one.key === key) ??
      hosts
        .flatMap((host) => host.rooms.flatMap((room) => room.shells))
        .find((one) => one.key === key);
    if (agent) return { agent, host: hostOf(agent, view) };
  }
  return null;
}
const where = (kind, key) => {
  const found = find(kind, key);
  const one = found?.agent ?? found?.room;
  return one
    ? { connectionId: one.connection, generation: one.generation }
    : null;
};

export const agentRef = (agent) => refOf(where, "agent", agent.key);
export const roomRef = (room) => refOf(where, "room", room.key);

/**
 * The selection if it is still there on the connection and generation it was
 * made on, with what World says of it now; null otherwise.
 */
export function current() {
  const ref = selected();
  if (!ref || !liveRefs([ref], where).length) return null;
  if (ref.kind === "place") {
    const host = (town()?.hosts ?? []).find(
      (one) => `office-${one.key}` === ref.key,
    );
    return { ref, name: host?.name ?? PLACE_NAMES[ref.key] ?? ref.key, host };
  }
  const found = find(ref.kind, ref.key);
  return found
    ? { ref, ...found, name: (found.agent ?? found.room).name }
    : null;
}

/** The selection as the shared table reads it. */
export function subjectOf(chosen) {
  if (!chosen) return null;
  if (chosen.agent) {
    const { agent } = chosen;
    return {
      kind: "agent",
      stale: !agent.current,
      asking: agent.mood === "blocked" || agent.mood === "ask",
      finished: agent.mood === "done",
      hasDesk: agent.mood !== "shell",
    };
  }
  if (chosen.room) return { kind: "room", stale: !chosen.room.current };
  return { kind: "place" };
}

/** Why this window can't do an action on the selection, or null when it can. */
export function appWhy(id, chosen) {
  if (id === "terminal" && chosen?.agent) return null;
  if (id === "chat" && !chosen?.agent) return null;
  if (id === "move" && chosen?.agent) return movable() ? null : NO_MOVE;
  return IN_WORLD;
}

/** The nine actions in their places, each with why it can't run here. */
export function actionsOf(chosen) {
  const subject = subjectOf(chosen);
  if (!subject) return [];
  return townActions(subject).map((one) => ({
    ...one,
    why: one.why ?? appWhy(one.id, chosen),
  }));
}

/** World's page for the selection. */
export function inWorld(chosen, cx) {
  if (chosen?.agent)
    return openInWorld(
      [
        "agent",
        `pane:${chosen.agent.pane}`,
        "--connection",
        chosen.agent.connection,
      ],
      cx,
    );
  if (chosen?.room)
    return openInWorld(
      [
        "room",
        `workspace:${chosen.room.id}`,
        "--connection",
        chosen.room.connection,
      ],
      cx,
    );
  return openInWorld(["view", "town"], cx);
}

/** The agent's terminal to the dock; again, its tab in Herdr's own layout. */
export function terminal(chosen, cx) {
  const agent = chosen?.agent;
  if (!agent || state.example) return;
  if (memory.docked === agent.key && agent.core && agent.terminal) {
    memory.docked = null;
    toSpaces();
    run("agent.focus", { terminal: agent.terminal });
    return;
  }
  memory.docked = agent.key;
  openDesk(agent, cx);
}

/** Opens the selection: a building in place, a room's Office, an agent's terminal. */
export function openIt(chosen, cx) {
  if (!chosen) return;
  if (chosen.agent) return terminal(chosen, cx);
  if (chosen.host) return openPlace(`office-${chosen.host.key}`);
  if (chosen.ref.kind === "place") openPlace(chosen.ref.key);
}

/** Runs an action of the card or its key; what this window can't do says so. */
export function act(id, cx) {
  const chosen = current();
  if (!chosen) return;
  const why = appWhy(id, chosen);
  if (why) {
    notify({ title: "Not here", body: why, level: "info" });
    return;
  }
  if (id === "terminal") terminal(chosen, cx);
  else if (id === "chat") openIt(chosen, cx);
}

/** Everyone waiting for you, as World orders them (office-model.js). */
export const waiting = (view = town()) => view?.waiting ?? [];

/** Selects someone who needs you and opens their Office. */
export function visit(agent) {
  const ref = agentRef(agent);
  const host = hostOf(agent);
  if (!ref || !host) return;
  openPlace(`office-${host.key}`);
  select(ref);
}

/** Where `N` stood last: its agent, and its place in the list then. */
let cursor = null;

/**
 * `N` and `Shift+N`: the next or previous who needs you, by the web Town's
 * own step (rules/townNext.js). Starting from a selected agent who waits, it
 * goes on from there.
 */
export function step(by) {
  const keys = waiting().map((one) => one.agent.key);
  const chosen = selected()?.key;
  const from = keys.includes(chosen)
    ? { key: chosen, index: keys.indexOf(chosen) }
    : cursor;
  const next = townNextStep(keys, from, by);
  cursor = next;
  if (next) visit(waiting()[next.index].agent);
}

/** `Esc`: one step back. Find, then the selection, then the open building. */
export function back() {
  if (memory.searching) {
    memory.searching = false;
    memory.search = "";
    told();
  } else if (selected() && selected().kind !== "place") select(null);
  else if (memory.open) {
    select(null);
    closePlace();
  } else select(null);
}
