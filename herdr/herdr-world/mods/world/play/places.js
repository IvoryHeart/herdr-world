// Going about the Town: which building is open in place, the Office that has
// your agents, and the way to Herdr's own layout and back. What is open is
// this window's memory; the view on show is the layout's.
import { layout, layouts, run } from "herdr";
import { town } from "../facts.js";
import { show, showing } from "../feeds.js";
import { node } from "../tree.js";
import { memory, select, told } from "./memory.js";

/** The views of the window's one stack. */
export const VIEWS = [
  ["town", "Town"],
  ["board", "Board"],
  ["desk", "Desk"],
];

/** Shows Town, Board or Desk; each stays as it was left. */
export function showView(view) {
  // The view takes the keyboard, so its keys work after a click on the strip.
  memory.refocus += 1;
  if (showing() !== view) {
    show(view);
    if (node(layout(), "views"))
      run("layout.select", { stack: "views", child: view });
  }
  told();
}

/**
 * The lot of the Office that has your agents: the first building World
 * reaches with someone in it, else its first.
 */
export function yourOffice(view = town()) {
  const hosts = view?.hosts ?? [];
  const host =
    hosts.find(
      (one) => one.live && one.rooms.some((room) => room.agents.length),
    ) ?? hosts[0];
  return host ? `office-${host.key}` : null;
}

/** The lot a place id means: "office" is the Office with your agents. */
export const lotOf = (place) => (place === "office" ? yourOffice() : place);

/** Opens a building in place in the Town, which comes on show. */
export function openPlace(place) {
  const key = lotOf(place);
  if (!key) return;
  memory.started = true;
  if (memory.open !== key) {
    memory.open = key;
    select({ kind: "place", key });
  }
  showView("town");
  told();
}

/** Closes the open building: the street is as it was. */
export function closePlace() {
  if (memory.open === null) return;
  memory.open = null;
  told();
}

/**
 * The person's own layout: the one other than this, else Herdr's `main`.
 * Switching changes nothing in it. The palette comes straight back;
 * ctrl-shift-l steps through every layout, World's among them.
 */
export function toSpaces() {
  const mine = layouts().filter((name) => name !== "world");
  const name =
    mine.length === 1 ? mine[0] : mine.includes("main") ? "main" : null;
  memory.away = true;
  run("layout.switch", name ? { name } : {});
}
