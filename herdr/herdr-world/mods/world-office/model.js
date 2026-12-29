// The Office, from World's own answer to `herdr-world ls --json`. World
// decides who needs you, who finished, every name, host and order; nothing
// here works any of that out again.
import { hash } from "./world.js";

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === "string" ? value.trim() : "");
const paneKey = (connection, pane) => JSON.stringify([connection, pane]);

export const lsReply = (reply) => Array.isArray(reply.result?.groups);

/** World's muted palette, one colour a room and its desks share. */
export const COLOURS = {
  red: "#a16e6a",
  orange: "#9a7555",
  yellow: "#877e50",
  green: "#658865",
  teal: "#4b8a87",
  blue: "#5f80a3",
  purple: "#83759f",
  pink: "#9a6e86",
};
const COLOUR_NAMES = Object.keys(COLOURS);
const CARPETS = [
  "#3d7c77",
  "#7a4f80",
  "#4e5e95",
  "#80693c",
  "#8b4e4e",
  "#4d7f56",
  "#6b5a8f",
  "#5c7a8c",
];

/** The core terminal a World pane is, as the Herdr app writes it. */
const qualified = (machine, id) => (machine ? `${machine}/${id}` : id);

/** What it is doing, unless that only repeats its name or its harness. */
function doingOf(pane, name) {
  const doing = text(pane.task_summary) || text(pane.title);
  const harness = text(pane.agent);
  const plain = [name, harness, `${name} · ${harness}`];
  return plain.includes(doing) ? "" : doing;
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
 * World's hosts as buildings: rooms, desks and who stands at reception.
 * `machines` maps a herdr-core id to the Herdr app's name for that machine
 * (`hc machine ls`), so a desk can show its live terminal in this window.
 */
export function office(result, machines = {}) {
  const local = new Set(
    list(result.hosts)
      .filter((host) => host.type === "local")
      .flatMap((host) => list(host.connection_ids)),
  );
  const reception = list(result.reception);
  const waiting = new Set(
    reception
      .filter((entry) => entry.kind === "blocked")
      .map((entry) => paneKey(entry.connection_id, entry.pane_id)),
  );
  const people = new Map();
  const hosts = list(result.groups).map((group) => {
    const runtimes = list(group.runtimes);
    const here = runtimes.some((one) => local.has(one.connection_id));
    const known = list(group.aliases).find((id) => machines[id]);
    // Two cores on one host share short terminal ids, so a bare id could be
    // either's: such a host's desks open in World, which keeps them apart.
    const oneCore =
      runtimes.filter((one) => one.runtime === "herdr-core").length === 1;
    const machine = here ? null : (machines[known] ?? null);
    const reachable = oneCore && (here || Boolean(known));
    const rooms = runtimes.flatMap((runtime) =>
      list(runtime.workspaces).map((room) => {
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
              look: JSON.stringify([connection, "terminal", pane.pane_id]),
              connection,
              pane: pane.pane_id,
              name,
              harness: text(pane.agent),
              doing: doingOf(pane, name),
              colour: COLOURS[tab.colour] ?? COLOURS[own],
              mood: pane.agent ? moodOf(pane, waiting.has(key)) : "shell",
              current: runtime.current === true,
              terminal:
                reachable && runtime.runtime === "herdr-core"
                  ? qualified(machine, pane.pane_id)
                  : null,
              room: text(room.name) || text(room.label),
              host: text(group.label),
            };
            (pane.agent ? agents : shells).push(one);
            if (pane.agent) people.set(key, one);
          }
        return {
          key: roomKey,
          connection,
          id: room.workspace_id,
          name: text(room.name) || text(room.label),
          carpet: chosen ? null : CARPETS[hash(roomKey) % CARPETS.length],
          colour: COLOURS[own],
          agents,
          shells,
        };
      }),
    );
    const connections = new Set(runtimes.map((one) => one.connection_id));
    return {
      key: group.key,
      name: text(group.label),
      live: runtimes.some((one) => one.current),
      theme: hash(String(group.key)),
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
    };
  });
  const all = [...people.values()];
  return {
    hosts,
    needsYou: Number(result.needs_you) || 0,
    working: all.filter((one) => one.mood === "working").length,
    finished: all.filter((one) => one.mood === "done").length,
  };
}

/** Herdr machine names by herdr-core id, from `hc machine ls --json`. */
export function machineNames(stdout) {
  try {
    return Object.fromEntries(
      list(JSON.parse(stdout).machines)
        .filter((machine) => machine.id && machine.name && !machine.temporary)
        .map((machine) => [machine.id, machine.name]),
    );
  } catch {
    return {};
  }
}

/* ---------- open desks: live terminals beside the floor ---------- */

export const DESKS_AT_ONCE = 6;

/** The node with this id, wherever the app has put it in the layout. */
export function node(tree, id) {
  if (!tree || typeof tree !== "object") return null;
  if (tree.id === id) return tree;
  for (const child of list(tree.children)) {
    const found = node(child, id);
    if (found) return found;
  }
  return null;
}

/** The terminals on the open desks, in the order they were opened. */
export const openDesks = (tree) =>
  list(node(tree, "desks")?.children)
    .flatMap((column) => list(column.children))
    .flatMap((desk) => list(desk.children))
    .map((block) => block.content?.props)
    .filter((props) => props?.terminal)
    .sort((a, b) => a.order - b.order)
    .map((props) => props.terminal);

const EMPTY = {
  id: "desk-none",
  type: "block",
  content: { mod: "world-office", props: { role: "empty" } },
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
          mod: "world-office",
          props: { role: "plate", terminal, order },
        },
      },
      { id: `${id}-screen`, type: "block", content: { terminal } },
    ],
  };
}

/**
 * The layout with these terminals on the open desks: one column for up to
 * two, then two columns. No terminals puts the desks away and gives the
 * floor the whole width again.
 */
export function withDesks(tree, terminals) {
  const desks = node(tree, "desks");
  if (!desks) return null;
  const before = openDesks(tree).length;
  const wide = (count) => count > 2;
  if (terminals.length && (!before || wide(before) !== wide(terminals.length)))
    desks.size = { weight: wide(terminals.length) ? 2.2 : 1.3 };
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
