// The Office, from World's own answer to `herdr-world ls --json`. World
// decides who needs you, who finished, every name, host and order; nothing
// here works any of that out again.
import {
  CARPETS,
  COLOURS,
  THEMES,
  hash,
  list,
  shade,
  text,
} from "./colours.js";
import { node } from "./tree.js";

const paneKey = (connection, pane) => JSON.stringify([connection, pane]);

export const lsReply = (reply) => Array.isArray(reply.result?.groups);

const COLOUR_NAMES = Object.keys(COLOURS);

/** The core terminal a World pane is, as the Herdr app writes it. */
const qualified = (machine, id) => (machine ? `${machine}/${id}` : id);

/** What it is doing, unless that only repeats its name or its harness. */
function doingOf(pane, name) {
  const doing = text(pane.task_summary) || text(pane.title);
  const harness = text(pane.agent);
  const plain = [name, harness, `${name} · ${harness}`];
  return plain.includes(doing) ? "" : doing;
}

/** Town draws a person from the terminal they sit at. */
const identityOf = (connection, pane) =>
  JSON.stringify([connection, "terminal", pane.terminal_id ?? pane.pane_id]);

/** The building World gives it, with its chosen colour as the roof. */
export function themeOf(building) {
  const number = (Number(building.theme) || 0) % THEMES.length;
  const chosen = COLOURS[building.colour];
  const theme = { ...THEMES[number], number };
  return chosen ? { ...theme, roof: shade(chosen, -0.15) } : theme;
}

/** What an agent's bubble says, most urgent first. */
function moodOf(pane, blocked) {
  if (blocked || pane.status === "blocked") return "blocked";
  if (pane.needs_you) return "ask";
  if (pane.finished) return "done";
  if (pane.status === "working") return "working";
  return pane.status === "unknown" ? "unknown" : "idle";
}

/**
 * World's buildings: rooms, desks and who stands at reception. `cores` maps a
 * herdr-core id to the name this Herdr app has for its machine ("" for this
 * computer's own core), so a desk can show its live terminal in this window.
 */
export function office(result, cores = {}) {
  const reception = list(result.reception);
  const waiting = new Set(
    reception
      .filter((entry) => entry.kind === "blocked")
      .map((entry) => paneKey(entry.connection_id, entry.pane_id)),
  );
  // World's open questions, each on the pane it placed it on, or on none. A
  // World before 0.4.2 lists none: its agents' marks stand for them.
  const asks = Array.isArray(result.asks) ? list(result.asks) : null;
  const asked = new Set(
    list(asks)
      .filter((one) => one.connection_id && one.pane_id)
      .map((one) => paneKey(one.connection_id, one.pane_id)),
  );
  const people = new Map();
  // Every agent and terminal, for the questions asked from a plain one.
  const everyone = new Map();
  const machines = list(result.groups);
  const hosts = result.town.buildings.map((building) => {
    const all = machines.flatMap((one) => list(one.runtimes));
    const runtimes = building.connection_ids.flatMap(
      (id) => all.find((one) => one.connection_id === id) ?? [],
    );
    const rooms = runtimes.flatMap((runtime) => {
      // A desk is this window's terminal only when World saw this very runtime
      // to be a core this app knows: cores share short terminal ids.
      const machine = cores[runtime.core_id];
      return list(runtime.workspaces).map((room) => {
        const connection = runtime.connection_id;
        const roomKey = `${connection}:${room.workspace_id}`;
        const chosen = COLOURS[room.colour] ? room.colour : null;
        const own = chosen ?? COLOUR_NAMES[hash(roomKey) % COLOUR_NAMES.length];
        const agents = [];
        const shells = [];
        for (const tab of list(room.tabs))
          for (const pane of list(tab.panes)) {
            const key = paneKey(connection, pane.pane_id);
            const name = text(pane.name) || text(tab.name) || text(pane.agent);
            const one = {
              key,
              look: pane.look ?? null,
              identity: identityOf(connection, pane),
              connection,
              pane: pane.pane_id,
              name,
              harness: text(pane.agent),
              doing: doingOf(pane, name),
              colour:
                COLOURS[pane.colour] ?? COLOURS[tab.colour] ?? COLOURS[own],
              mood: pane.agent ? moodOf(pane, waiting.has(key)) : "shell",
              agentId: pane.agent_id ?? null,
              current: runtime.current === true,
              core: runtime.runtime === "herdr-core",
              generation: runtime.connection_generation,
              terminalId: pane.terminal_id ?? null,
              terminal:
                machine !== undefined && runtime.runtime === "herdr-core"
                  ? qualified(machine, pane.pane_id)
                  : null,
              roomKey,
              room: text(room.name) || text(room.label),
              host: text(building.label),
              // A plain terminal that asked something is marked too.
              asks: asks ? asked.has(key) : pane.needs_you === true,
            };
            (pane.agent ? agents : shells).push(one);
            if (pane.agent) people.set(key, one);
            everyone.set(key, one);
          }
        return {
          key: roomKey,
          connection,
          generation: runtime.connection_generation,
          id: room.workspace_id,
          name: text(room.name) || text(room.label),
          // World cannot reach its runtime now: this is what it last saw.
          current: runtime.current === true,
          carpet: chosen ? null : CARPETS[hash(roomKey) % CARPETS.length],
          colour: COLOURS[own],
          // What needs you here, as World counts it: every question placed
          // on its terminals and every blocked agent.
          needs: Number(room.needs_you) || 0,
          agents,
          shells,
        };
      });
    });
    const connections = new Set(runtimes.map((one) => one.connection_id));
    return {
      key: building.key,
      name: text(building.label),
      live: runtimes.some((one) => one.current),
      // Its rooms World cannot reach now, while others of it answer.
      away: Number(building.unreachable_rooms) || 0,
      theme: themeOf(building),
      // Rooms with people first, then those with only terminals, each in
      // World's order.
      rooms: [
        ...rooms.filter((room) => room.agents.length),
        ...rooms.filter((room) => !room.agents.length && room.shells.length),
      ],
      queue: reception.flatMap((entry) => {
        const agent = connections.has(entry.connection_id)
          ? people.get(paneKey(entry.connection_id, entry.pane_id))
          : null;
        return agent ? [{ kind: entry.kind, at: entry.at ?? null, agent }] : [];
      }),
      // What needs you here, as World counts it for this building.
      needs: Number(building.needs_you) || 0,
    };
  });
  const all = [...people.values()];
  // Everyone at reception in World's own order across every building, never
  // regrouped building by building.
  const waits = reception.flatMap((entry) => {
    const agent = people.get(paneKey(entry.connection_id, entry.pane_id));
    return agent ? [{ kind: entry.kind, at: entry.at ?? null, agent }] : [];
  });
  const queued = new Set(waits.map((one) => one.agent));
  const blocked = waits.filter((one) => one.kind === "blocked");
  // Each question is a letter of its own, also one from a plain terminal or
  // one World placed on no terminal here (`agent` null): as many as World
  // counts.
  const questions = asks
    ? asks.map((one) => ({
        kind: "ask",
        at: Number(one.at) || null,
        askId: text(one.ask_id),
        agent: everyone.get(paneKey(one.connection_id, one.pane_id)) ?? null,
      }))
    : all
        .filter((one) => one.mood === "ask" && !queued.has(one))
        .map((agent) => ({ kind: "ask", at: null, agent }));
  const listed = new Set();
  return {
    hosts,
    people: all,
    // What each machine's own places hold, however its runtimes are grouped.
    machines: machines.map((one) => ({
      name: text(one.label),
      sections: list(one.sections),
    })),
    // The Post office: who waits for an answer, and who has finished, in
    // World's order; a question from someone still working comes after.
    letters: [...blocked, ...questions],
    // Needs you: everyone waiting for you, in World's own order of what needs
    // you (shared/needsYou.ts, published as `asks` then the blocked in
    // `reception`): its questions oldest first, then its blocked agents
    // oldest first. Each person once, where World lists them first; nothing
    // here sorts them again.
    waiting: [...questions, ...blocked].filter(
      (one) =>
        one.agent && !listed.has(one.agent.key) && listed.add(one.agent.key),
    ),
    parcels: waits.filter((one) => one.kind !== "blocked"),
    needsYou: Number(result.needs_you) || 0,
    working: result.town.working,
    finished: result.town.finished,
  };
}

const json = (stdout) => {
  try {
    return JSON.parse(stdout) ?? {};
  } catch {
    return {};
  }
};
/**
 * This Herdr's name for each herdr-core it can show, by core id: its own core
 * ("", from `hc server status`) and its machines (`hc machine ls --json`).
 */
export function coreNames(status, machines) {
  const own = json(status).core?.id;
  return Object.fromEntries([
    ...list(json(machines).machines)
      .filter((machine) => machine.id && machine.name && !machine.temporary)
      .map((machine) => [machine.id, machine.name]),
    ...(own ? [[own, ""]] : []),
  ]);
}

/* ---------- open desks: live terminals beside the floor ---------- */

export const DESKS_AT_ONCE = 6;

/**
 * The dock beside the views: up to six live terminals. A layout from before
 * #1994 named it `desks`, beside the Office.
 */
const dockOf = (tree) => node(tree, "dock") ?? node(tree, "desks");

/** The terminals on the open desks, in the order they were opened. */
export const openDesks = (tree) =>
  list(dockOf(tree)?.children)
    .flatMap((column) => list(column.children))
    .flatMap((desk) => list(desk.children))
    .map((block) => block.content?.props)
    .filter((props) => props?.terminal)
    .sort((a, b) => a.order - b.order)
    .map((props) => props.terminal);

const EMPTY = {
  id: "desk-none",
  type: "block",
  content: { mod: "world", props: { piece: "empty" } },
};

function desk(terminal, order) {
  const id = `desk-${terminal.replace(/[^A-Za-z0-9]/g, "-")}`;
  return {
    id,
    type: "column",
    background: "#3a2f2b",
    radius: 6,
    border: { width: 2, color: "#1c1722" },
    resizable: false,
    children: [
      {
        id: `${id}-plate`,
        type: "block",
        size: { px: 40 },
        content: {
          mod: "world",
          props: { piece: "plate", terminal, order },
        },
      },
      { id: `${id}-screen`, type: "block", content: { terminal } },
    ],
  };
}

/**
 * The layout with these terminals in the dock: one column for up to two, then
 * two columns. No terminals hides the dock and gives the view the whole
 * width again.
 */
export function withDesks(tree, terminals) {
  const desks = dockOf(tree);
  if (!desks) return null;
  const before = openDesks(tree).length;
  const wide = (count) => count > 2;
  if (terminals.length && (!before || wide(before) !== wide(terminals.length)))
    // The Town keeps a little more than half while one column is docked.
    desks.size = { weight: wide(terminals.length) ? 1.6 : 0.85 };
  if (terminals.length) delete desks.hidden;
  else desks.hidden = true;
  const columns = wide(terminals.length) ? 2 : 1;
  desks.children = terminals.length
    ? Array.from({ length: columns }, (_, column) => ({
        id: `desks-${column}`,
        type: "column",
        gap: 8,
        children: terminals
          .map((terminal, order) => desk(terminal, order))
          .filter((_, order) => order % columns === column),
      }))
    : [EMPTY];
  return tree;
}
