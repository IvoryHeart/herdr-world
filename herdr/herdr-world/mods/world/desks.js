// Moving about: which building shows, and the desks open beside the Office.
//
// A desk is a terminal of herdr-core. An agent of the Herdr TUI has none, so
// its desk is a helper: a core terminal running Herdr's own `terminal attach`,
// which World names. Closing the desk ends the helper, never the agent.
import { hc, layout, notify, run, terminals } from "herdr";
import { coreOf, town } from "./facts.js";
import { showing, show, state } from "./feeds.js";
import { DESKS_AT_ONCE, openDesks, withDesks } from "./office-model.js";
import { parse, site, world } from "./world.js";

export function goTo(place) {
  if (showing() === place) return;
  show(place);
  run("layout.select", { stack: "buildings", child: place });
}

/** On a helper: whose terminal it shows, and World's word for "not a desk". */
export const HELPER = "world.desk";
const HIDDEN = "world.float";

/** The terminals on the open desks. */
export const opened = () => new Set(state.example ? [] : openDesks(layout()));
const at = (address) => terminals().find((one) => one.address === address);
export const isHere = (terminal) => Boolean(terminal && at(terminal));

/** The terminal of this app that shows this agent now, or null. */
export const shownAt = (agent) =>
  isHere(agent.terminal)
    ? agent.terminal
    : (terminals().find((one) => one.labels?.[HELPER] === agent.key)?.address ??
      null);
/** Whether this terminal shows that agent. */
export const shows = (terminal, agent) =>
  agent.terminal === terminal || at(terminal)?.labels?.[HELPER] === agent.key;

function endHelper(terminal) {
  if (at(terminal)?.labels?.[HELPER]) hc(["kill", terminal]).catch(() => null);
}

function setDesks(list) {
  const before = openDesks(layout());
  const next = withDesks(layout(), list);
  if (!next) return;
  run("layout.set", { layout: next });
  for (const one of before) if (!list.includes(one)) endHelper(one);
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
 * This agent's terminal in this app, started when it needs a helper:
 * { terminal }, or why there is none.
 */
async function reach(agent, cx) {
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
  // Where that program runs: World's computer, or the agent's own.
  const on = attach.on_world_host
    ? (site.found?.on ?? "")
    : coreOf(agent.connection);
  if (on === null)
    return {
      why: `Connect this Herdr to ${agent.host} to open its terminals here.`,
    };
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
    `${HELPER}=${agent.key}`,
    ...(on ? ["--on", on] : []),
    "--",
    ...attach.argv,
  ]).catch(() => null);
  const terminal = parse(started?.stdout ?? "")?.address;
  if (started?.code !== 0 || !terminal || !(await soon(cx, () => at(terminal))))
    return { why: `Herdr could not open a terminal on ${agent.host}.` };
  // Herdr gives a terminal to one viewer; World's page may take it back.
  await cx.sleep(600);
  return isHere(terminal)
    ? { terminal }
    : {
        why: `${agent.name}'s terminal is in use in another window. Close it there and try again.`,
      };
}

/** Opens these agents' terminals as desks, and says what could not be. */
function openAll(agents, cx, desks) {
  const wanted = agents.filter((one) => !starting.has(one.key));
  if (!wanted.length) return;
  for (const one of wanted) starting.add(one.key);
  cx.spawn(async (cx) => {
    try {
      const found = await Promise.all(wanted.map((one) => reach(one, cx)));
      const ready = found.flatMap((one) => one.terminal ?? []);
      const failed = found.find((one) => one.why);
      if (failed)
        notify({
          title: "That terminal did not open",
          body: failed.why,
          level: "warning",
        });
      if (!ready.length) return;
      desks(ready);
      goTo("office");
      await cx.sleep(150);
      run("pane.focus", { terminal: ready[0] });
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
  if (state.example) return;
  if (!agent.current) return away(agent.host);
  openAll([agent], cx, ([terminal]) => {
    const open = openDesks(layout());
    if (!open.includes(terminal))
      setDesks([...open, terminal].slice(-DESKS_AT_ONCE));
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
  if (state.example) return;
  const all = room.agents.length ? room.agents : room.shells;
  const live = all.filter((one) => one.current).slice(0, DESKS_AT_ONCE);
  if (live.length) openAll(live, cx, setDesks);
  else if (all.length) away(all[0].host);
}

const machineOf = (address) => address.split("/").slice(0, -1).join("/");

/**
 * Puts away desks whose terminal has ended. A machine that lists no terminal
 * at all may only be out of reach, so its desks stay.
 */
export function clearEnded() {
  const inReach = new Set(terminals().map((one) => machineOf(one.address)));
  const open = openDesks(layout());
  const left = open.filter(
    (one) => isHere(one) || !inReach.has(machineOf(one)),
  );
  if (left.length < open.length) setDesks(left);
}

export const closeDesk = (terminal) =>
  setDesks(openDesks(layout()).filter((one) => one !== terminal));
