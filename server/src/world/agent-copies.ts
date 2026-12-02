import { appearanceKey } from "../../../shared/appearance";
import { interestKey } from "../../../shared/interest";
import { tabCardKey } from "../../../shared/terminalColor";
import { readTerminalSettings } from "../agent/terminal-tokens";
import { analyticsAgentId } from "../usage/activity";
import type { AgentsPort } from "../storage/agent-store";
import type { AgentCopy } from "../storage/agent-copy-store";
import type { AgentRecord } from "./agent-resolver";
import type { BoardDocument } from "./board-types";

type Row = Record<string, unknown>;
type Board = Pick<BoardDocument, "appearance" | "layout" | "relations">;
type Listing = {
  generation: number;
  panes: readonly Row[];
  tabs: readonly Row[];
};
const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;
const OWNED = ["colour", "look", "status_text"] as const;

/** A tab card's Board placement, or `null` when the Board holds none. */
function boardCard(layout: Board["layout"], key: string) {
  const card = {
    ...(layout.anchors[key] ? { anchor: layout.anchors[key] } : {}),
    ...(layout.offsets[key] ? { offset: layout.offsets[key] } : {}),
    ...(layout.pinned[key] ? { pinned: layout.pinned[key] } : {}),
    ...(layout.folded.includes(key) ? { folded: true as const } : {}),
  };
  return Object.keys(card).length ? card : null;
}

/**
 * The values one complete listing's seated agents hold in the Board's rows
 * (world-agent-identity task 7.3). A tab's values belong to an agent only
 * while the tab seats exactly that one agent; otherwise they stay pending. A
 * terminal's values belong to the agent seated in it. A group naming an agent
 * address rather than a terminal stays pending. Colour, look and status
 * copy only onto an agent that holds none yet: from then on the agent owns
 * them and a World command writes them (world-agent-identity 8.2).
 * @internal exported for the driver test.
 */
export function agentCopies(
  connectionId: string,
  { generation, panes, tabs }: Listing,
  agents: readonly AgentRecord[],
  board: Board,
): AgentCopy[] {
  const { layout } = board;
  const seated = new Map<string, number>();
  for (const pane of panes) {
    const tab = text(pane.tab_id);
    if (tab && text(pane.agent)) seated.set(tab, (seated.get(tab) ?? 0) + 1);
  }
  const rooms = new Set(
    [...tabs, ...panes].flatMap((row) => text(row.workspace_id) ?? []),
  );
  const byTerminal = new Map(
    panes.flatMap((pane) => {
      const terminal = text(pane.terminal_id);
      return terminal ? [[terminal, pane] as const] : [];
    }),
  );
  const appearance = board.appearance ?? {};
  const copies: AgentCopy[] = [];
  for (const agent of agents) {
    if (agent.seat?.connection_id !== connectionId) continue;
    const terminal = agent.seat.terminal_id;
    const pane = byTerminal.get(terminal);
    if (!pane || !text(pane.agent)) continue;
    const facts: AgentCopy["facts"] = {};
    const tab = text(pane.tab_id);
    if (tab && seated.get(tab) === 1) {
      const key = tabCardKey(connectionId, tab, rooms);
      const status =
        appearance[
          appearanceKey({
            connection_id: connectionId,
            kind: "tab",
            native_id: tab,
          })
        ];
      const pin = layout.desk_pins[key];
      facts.colour = layout.colors[key] ?? null;
      facts.status_text = status?.status ?? null;
      facts["town.desk"] = pin ? { rank: pin.rank ?? null } : null;
      facts["board.card"] = boardCard(layout, key);
    }
    const paneId = text(pane.pane_id);
    const look = paneId
      ? appearance[
          appearanceKey({
            connection_id: connectionId,
            kind: "pane",
            native_id: paneId,
          })
        ]
      : undefined;
    facts.look = look?.witness.includes(terminal)
      ? (look.avatar ?? null)
      : null;
    facts.interest =
      layout.interest[interestKey(connectionId, terminal)] ?? null;
    const settings = readTerminalSettings(pane);
    facts.profile = settings.profile_id
      ? { id: settings.profile_id, name: settings.profile_name }
      : null;
    facts["town.master"] = settings.master ?? null;
    // The agent owns its colour, look and status once it holds them (8.2):
    // a row it left behind on a native move never overwrites them.
    for (const field of OWNED)
      if (agent.appearance?.[field] !== undefined) delete facts[field];
    const groups: AgentCopy["groups"] = {};
    for (const group of board.relations.groups)
      for (const member of group.members)
        if (
          typeof member.ref !== "string" &&
          member.ref.connection_id === connectionId &&
          member.ref.terminal_id === terminal
        )
          groups[group.id] = { roles: [...member.roles] };
    copies.push({
      agent: agent.id,
      facts,
      groups,
      seat: { connection_id: connectionId, terminal_id: terminal },
      usage: analyticsAgentId(connectionId, generation, pane),
    });
  }
  return copies;
}

/**
 * World's agent copies: each complete, current listing, and each change to
 * World's agents, copies the Board's per-tab and per-terminal values onto the
 * agents they name through the store's single writer. Only a changed copy is
 * written, one at a time. Nothing reads the copies until the World-as-one
 * step that moves each fact; the Board rows stay their source.
 */
export function createAgentCopies(deps: {
  port(): AgentsPort | undefined;
  isCurrent(connectionId: string, generation: number): boolean;
  board(): Board | undefined;
  log(message: string): void;
}) {
  const listings = new Map<string, Listing>();
  const written = new Map<string, string>();
  let queue: Promise<unknown> = Promise.resolve();
  const copy = (connectionId: string) => {
    const listing = listings.get(connectionId);
    const port = deps.port();
    const board = deps.board();
    if (!listing || !port || !board) return queue;
    const copies = agentCopies(connectionId, listing, port.list(), board);
    const identity = JSON.stringify(copies);
    // A copy with nothing new still answers once the writes before it land.
    if (!copies.length || written.get(connectionId) === identity) return queue;
    const task = async () => {
      if (!deps.isCurrent(connectionId, listing.generation)) return;
      await port.copy({ type: "agent-copy", copies });
      written.set(connectionId, identity);
    };
    const next = queue.then(task, task).catch((error: unknown) => {
      deps.log(`World agent copies not recorded: ${String(error)}`);
    });
    queue = next;
    return next;
  };
  return {
    /** A complete listing of either runtime, with its tabs. */
    observeComplete(
      connectionId: string,
      generation: number,
      panes: readonly Row[],
      tabs?: readonly Row[],
    ) {
      if (!tabs) return queue;
      listings.set(connectionId, { generation, panes, tabs });
      return copy(connectionId);
    },
    /** World's agents changed: copy onto the ones each listing now seats. */
    agentsChanged() {
      return Promise.all([...listings.keys()].map(copy));
    },
  };
}
