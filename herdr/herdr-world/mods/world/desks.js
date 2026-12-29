// Moving about: which building shows, and the desks open beside the Office.
import { layout, run, terminals } from "herdr";
import { showing, show, state } from "./feeds.js";
import { DESKS_AT_ONCE, openDesks, withDesks } from "./office-model.js";
import { openInWorld } from "./world.js";

export function goTo(place) {
  if (showing() === place) return;
  show(place);
  run("layout.select", { stack: "buildings", child: place });
}

/** The terminals on the open desks. */
export const opened = () => new Set(state.example ? [] : openDesks(layout()));
export const isHere = (terminal) =>
  Boolean(terminal) && terminals().some((one) => one.address === terminal);

function setDesks(list) {
  const next = withDesks(layout(), list);
  if (next) run("layout.set", { layout: next });
}

/** A live terminal beside the floor; a seventh desk takes the oldest's place. */
export function openDesk(agent, cx) {
  if (state.example || !agent.current) return;
  if (!isHere(agent.terminal)) {
    openInWorld(
      ["agent", `pane:${agent.pane}`, "--connection", agent.connection],
      cx,
    );
    return;
  }
  const open = openDesks(layout());
  if (!open.includes(agent.terminal))
    setDesks([...open, agent.terminal].slice(-DESKS_AT_ONCE));
  goTo("office");
  cx.spawn(async (cx) => {
    await cx.sleep(150);
    run("pane.focus", { terminal: agent.terminal });
  });
}

/**
 * Puts away desks whose terminal on this computer has ended. Another
 * machine's may only be out of reach, so those stay.
 */
export function clearEnded() {
  if (!terminals().some((one) => !one.address.includes("/"))) return;
  const open = openDesks(layout());
  const left = open.filter((one) => one.includes("/") || isHere(one));
  if (left.length < open.length) setDesks(left);
}

export const closeDesk = (terminal) =>
  setDesks(openDesks(layout()).filter((one) => one !== terminal));

export function openRoom(room, cx) {
  if (state.example) return;
  const here = (room.agents.length ? room.agents : room.shells)
    .filter((agent) => agent.current && isHere(agent.terminal))
    .map((agent) => agent.terminal);
  if (here.length) {
    setDesks(here.slice(0, DESKS_AT_ONCE));
    goTo("office");
  } else
    openInWorld(
      ["room", `workspace:${room.id}`, "--connection", room.connection],
      cx,
    );
}
