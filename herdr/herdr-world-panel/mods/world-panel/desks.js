// Moving about: which building shows, and the desks open beside the Office.
//
// A desk is a terminal of herdr-core. An agent of the Herdr TUI has none, so
// its desk is a helper: a core terminal running Herdr's own `terminal attach`,
// which World names. Closing the desk ends the helper, never the agent.
//
// In a layout that is not World's there is no place beside the Office, and the
// layout is the person's: a terminal that is in one of their tabs is shown
// there, and any other opens in one window over them.
import {
  closeOverlay,
  hc,
  layout,
  notify,
  openOverlay,
  panes,
  run,
  terminals,
} from "herdr";
import { coreOf, town } from "./facts.js";
import { changed, show, showing, source, state } from "./feeds.js";
import { MOD } from "./name.js";
import { DESKS_AT_ONCE, openDesks, withDesks } from "./office-model.js";
import { signIn } from "./tree.js";
import { chosen, parse, site, world } from "./world.js";

export function goTo(place) {
  if (showing() === place) return;
  show(place);
  run("layout.select", { stack: "buildings", child: place });
}

/** On a helper: whose terminal it shows, and World's word for "not a desk". */
export const HELPER = "world.desk";
/** The very program a helper was started with. */
const RUNS = "world.runs";
const HIDDEN = "world.float";

/** Whether desks open beside the Office: only in World's own layout. */
export const besideOffice = () => Boolean(signIn(layout()));

/** The desk in a window of its own: { terminal, overlay }, or null. */
let single = null;

/** The terminals on the open desks. */
export function opened() {
  if (state.example) return new Set();
  const tree = layout();
  if (signIn(tree)) return new Set(openDesks(tree));
  return new Set(single ? [single.terminal] : []);
}
const at = (address) => terminals().find((one) => one.address === address);
const isHere = (terminal) => Boolean(terminal && at(terminal));

/**
 * Whose terminal a helper shows: this World's connection and Herdr's own id
 * for the terminal. A pane's id may be another's later, or in another World.
 */
const seat = (agent) =>
  agent.terminalId &&
  JSON.stringify([site.key, agent.connection, agent.terminalId]);
const sits = (one, agent) =>
  Boolean(one?.labels?.[HELPER]) && one.labels[HELPER] === seat(agent);

/**
 * Which terminal of this app shows an agent now, or null. The app makes its
 * whole list anew each time it is asked, and cuts off a drawing that takes too
 * long: what it drew before stays, and clicks there do nothing. So a drawing
 * reads the list once for everyone in it, never once for each.
 */
export function seating() {
  const here = new Set();
  const helpers = new Map();
  for (const { address, labels } of terminals()) {
    here.add(address);
    const whose = labels?.[HELPER];
    if (whose && !helpers.has(whose)) helpers.set(whose, address);
  }
  return (agent) =>
    here.has(agent.terminal)
      ? agent.terminal
      : (helpers.get(seat(agent)) ?? null);
}
/** Whether this terminal is here, and whom of these agents it shows. */
export function occupant(terminal, agents) {
  const one = at(terminal);
  return {
    here: Boolean(one),
    agent: agents.find(
      (agent) => agent.terminal === terminal || sits(one, agent),
    ),
  };
}

/**
 * Whether this terminal still is a helper: a program put in its place keeps
 * its address and labels, and is not this view's to end.
 */
const isHelper = (one) =>
  Boolean(one?.labels?.[HELPER]) &&
  one.labels[RUNS] === JSON.stringify(one.argv);
/**
 * Ends a helper. At once when this window sees it: closing a desk takes away
 * the block that asked, and whatever it still waits for. Else the core is asked.
 */
async function end(terminal) {
  let one = at(terminal);
  if (!one) {
    const answer = await hc(["get", terminal, "--json"]).catch(() => null);
    one = parse(answer?.stdout ?? "");
  }
  if (isHelper(one)) await hc(["kill", terminal]).catch(() => null);
}

/**
 * Whether these are the desks now: a moment later in `layout()`. The one place
 * that writes a layout's desks, and only in World's own: a block called `desks`
 * in any other is the person's, even with a desk in it.
 */
function placed(desks) {
  const tree = layout();
  const next = signIn(tree) && withDesks(tree, desks);
  if (next) run("layout.set", { layout: next });
  return Boolean(next);
}

/** As the person asked, so the helpers of the desks that go end too. */
function setDesks(list) {
  const before = openDesks(layout());
  if (!placed(list)) return false;
  for (const one of before) if (!list.includes(one)) end(one);
  return true;
}

/**
 * Shows one terminal in a layout that is not World's. The app gives a window's
 * terminal the keyboard on a click only; `pane.focus` knows no such pane.
 */
function present(terminal) {
  if (panes().some((one) => one.terminal === terminal)) {
    run("pane.focus", { terminal });
    return;
  }
  if (single?.terminal === terminal) return;
  const overlay = openOverlay({
    kind: "window",
    // One desk at a time, where the person last left it.
    key: `${MOD}-desk`,
    width: 0.55,
    height: 0.65,
    layout: {
      type: "column",
      background: "#3a2f2b",
      children: [
        {
          id: `${MOD}-desk-plate`,
          type: "block",
          size: { px: 40 },
          content: { mod: MOD, props: { role: "plate", terminal } },
        },
        {
          id: `${MOD}-desk-screen`,
          type: "block",
          content: { terminal },
        },
      ],
    },
  });
  single = { terminal, overlay };
  changed();
}

/** That window has gone, however it was closed: so does a helper in it. */
export async function leftWindow(terminal, overlay) {
  if (single?.overlay === overlay) {
    single = null;
    changed();
  }
  // Opened again meanwhile, in the window that took this one's place.
  if (single?.terminal === terminal) return;
  // The app may be quitting: of all there is, it still sends this command.
  if (isHelper(at(terminal))) run("terminal.kill", { terminal });
  else await end(terminal);
}

const starting = new Set();
const soon = async (cx, ready) => {
  for (let tries = 0; tries < 20; tries += 1) {
    if (ready()) return true;
    await cx.sleep(100);
  }
  return ready();
};

/**
 * This agent's terminal in this app: { terminal }, with `made` when a helper
 * was started for it, or why there is none. A helper that is not shown ends.
 */
async function reach(agent, shownAt, cx, wanted) {
  const here = shownAt(agent);
  if (here) return { terminal: here };
  if (agent.core)
    return {
      why: `Connect this Herdr to ${agent.host} to open its terminals here.`,
    };
  const { reply, problem } = await world([
    "open",
    "agent",
    `pane:${agent.pane}`,
    "--connection",
    agent.connection,
    "--print",
    "--json",
  ]);
  const attach = reply?.result?.attach;
  if (!attach?.argv?.length)
    return {
      why: problem?.detail || "World knows no way to show this terminal here.",
    };
  // World looked again: the pane may be somebody else's by now.
  const { target } = reply.result;
  if (
    target?.terminal_id !== agent.terminalId ||
    target?.generation !== agent.generation
  )
    return { why: `${agent.name} is no longer there. Try again in a moment.` };
  // Where that program runs: World's computer, or the agent's own.
  const on = attach.on_world_host
    ? (site.found?.on ?? "")
    : coreOf(agent.connection);
  if (on === null)
    return {
      why: `Connect this Herdr to ${agent.host} to open its terminals here.`,
    };
  if (!wanted()) return {};
  const started = await hc([
    "run",
    "--bg",
    "--json",
    "--rm",
    "--no-parent",
    "--no-notify",
    "--label",
    `${HIDDEN}=desk`,
    "--label",
    `${HELPER}=${seat(agent)}`,
    "--label",
    `${RUNS}=${JSON.stringify(attach.argv)}`,
    ...(on ? ["--on", on] : []),
    "--",
    ...attach.argv,
  ]).catch(() => null);
  const terminal = parse(started?.stdout ?? "")?.address;
  if (!terminal || !(await soon(cx, () => at(terminal)))) {
    // It may yet appear, and would hold the agent's terminal unseen.
    if (terminal) await end(terminal);
    return { why: `Herdr could not open a terminal on ${agent.host}.` };
  }
  // Herdr gives a terminal to one viewer; World's page may take it back.
  await cx.sleep(600);
  return isHere(terminal)
    ? { terminal, made: true }
    : {
        why: `${agent.name}'s terminal is in use in another window. Close it there and try again.`,
      };
}

/** Opens these agents' terminals as desks, and says what could not be. */
function openAll(agents, cx, desks) {
  const wanted = agents.filter((one) => !starting.has(one.key));
  if (!wanted.length) return;
  for (const one of wanted) starting.add(one.key);
  // Another World, or the example, chosen meanwhile: the click was not for it.
  const from = `${source()} ${chosen()}`;
  const still = () => `${source()} ${chosen()}` === from;
  cx.spawn(async (cx) => {
    try {
      const shownAt = seating();
      const found = await Promise.all(
        wanted.map((one) => reach(one, shownAt, cx, still)),
      );
      const made = found.flatMap((one) => (one.made ? one.terminal : []));
      if (!still()) {
        await Promise.all(made.map(end));
        return;
      }
      const ready = found.flatMap((one) => one.terminal ?? []);
      const failed = found.find((one) => one.why);
      if (failed)
        notify({
          title: "That terminal did not open",
          body: failed.why,
          level: "warning",
        });
      if (!ready.length) return;
      if (!besideOffice()) {
        present(ready[0]);
        return;
      }
      if (!desks(ready)) {
        await Promise.all(made.map(end));
        return;
      }
      goTo("office");
      await cx.sleep(150);
      if (still()) run("pane.focus", { terminal: ready[0] });
    } finally {
      for (const one of wanted) starting.delete(one.key);
    }
  });
}

const away = (host) =>
  notify({
    title: "That terminal did not open",
    body: `World cannot reach ${host} now.`,
    level: "warning",
  });

/** A live terminal beside the floor; a seventh desk takes the oldest's place. */
export function openDesk(agent, cx) {
  if (state.example || !agent) return;
  if (!agent.current) return away(agent.host);
  openAll([agent], cx, ([terminal]) => {
    const open = openDesks(layout());
    return (
      open.includes(terminal) ||
      setDesks([...open, terminal].slice(-DESKS_AT_ONCE))
    );
  });
}

/** The desk of the agent World lists so. */
export function openAgent(match, cx) {
  const agent = town()?.people.find(match);
  if (agent) openDesk(agent, cx);
  else gone("This agent");
}

/** A finished agent has no terminal left to show. */
export const gone = (name) =>
  notify({
    title: "Nothing is running there",
    body: `${name} has left its terminal. World's Apartments can bring a finished agent back.`,
    level: "info",
  });

/** Everyone in a room, or its plain terminals when nobody works there. */
export function openRoom(room, cx) {
  if (state.example || !room) return;
  const all = room.agents.length ? room.agents : room.shells;
  const live = all.filter((one) => one.current).slice(0, DESKS_AT_ONCE);
  // Elsewhere there is one desk: that of who waits there, else the first.
  const first = live.find((one) => one.mood === "blocked") ?? live[0];
  if (live.length) openAll(besideOffice() ? live : [first], cx, setDesks);
  else if (all.length) away(all[0].host);
}

const machineOf = (address) => address.split("/").slice(0, -1).join("/");

/**
 * Puts away desks whose terminal has ended. A machine that lists no terminal
 * at all may only be out of reach, so its desks stay. Nobody asked for this,
 * so it ends no terminal: one may run that this window has not seen yet.
 */
export function clearEnded() {
  const here = new Set(terminals().map((one) => one.address));
  const inReach = new Set([...here].map(machineOf));
  const open = openDesks(layout());
  const left = open.filter(
    (one) => here.has(one) || !inReach.has(machineOf(one)),
  );
  if (left.length < open.length && placed(left)) {
    // Its runtime may have stopped, as the Herdr TUI's agents' viewers end
    // with it: say so rather than let the desk vanish.
    const gone = open.length - left.length;
    notify({
      title: gone === 1 ? "A desk was put away" : `${gone} desks were put away`,
      body: "Its terminal ended: the program stopped, or the runtime it showed did. Open the agent again from the Office once it is back.",
      level: "info",
    });
  }
}

export function closeDesk(terminal, overlay) {
  if (overlay) closeOverlay(overlay);
  else setDesks(openDesks(layout()).filter((one) => one !== terminal));
}
