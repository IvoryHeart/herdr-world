import {
  cardKey,
  hostColorKey,
  tabCardKey,
} from "../../../shared/terminalColor";
import type { AgentsPort } from "../storage/agent-store";
import type { PlaceCopy } from "../storage/place-store";
import type { BoardLayoutDocument } from "./board-types";

type Row = Record<string, unknown>;
const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/**
 * The places one complete listing shows, each with the Board values it
 * carries now (world-agent-identity task 7.2): the host, every room, and
 * every tab that does not hold exactly one agent (a tab with one agent is
 * that agent's, task 7.3). A key the listing does not name waits.
 * @internal exported for the driver test.
 */
export function placeCopies(
  connectionId: string,
  panes: readonly Row[],
  tabs: readonly Row[],
  layout: Pick<BoardLayoutDocument, "colors" | "room_pins">,
): PlaceCopy[] {
  const terminals = new Map<string, string[]>();
  const agents = new Map<string, number>();
  const add = (key: string, terminal: string | null) => {
    const list = terminals.get(key) ?? [];
    if (terminal) list.push(terminal);
    terminals.set(key, list);
  };
  for (const pane of panes) {
    const terminal = text(pane.terminal_id);
    const room = text(pane.workspace_id);
    const tab = text(pane.tab_id);
    if (room) add(`room:${room}`, terminal);
    if (tab) {
      add(`tab:${tab}`, terminal);
      if (text(pane.agent)) agents.set(tab, (agents.get(tab) ?? 0) + 1);
    }
  }
  const rooms = new Set<string>();
  for (const row of [...tabs, ...panes]) {
    const room = text(row.workspace_id);
    if (room) rooms.add(room);
  }
  const colour = (key: string) => layout.colors[key] ?? null;
  const copies: PlaceCopy[] = [
    {
      kind: "host",
      native_id: connectionId,
      terminals: [],
      facts: { colour: colour(hostColorKey(connectionId)) },
    },
  ];
  for (const room of [...rooms].sort()) {
    const key = cardKey(connectionId, room);
    copies.push({
      kind: "room",
      native_id: room,
      terminals: terminals.get(`room:${room}`) ?? [],
      facts: {
        colour: colour(key),
        "town.spot": layout.room_pins[key] ?? null,
      },
    });
  }
  for (const row of tabs) {
    const tab = text(row.tab_id);
    if (!tab || agents.get(tab) === 1) continue;
    copies.push({
      kind: "tab",
      native_id: tab,
      terminals: terminals.get(`tab:${tab}`) ?? [],
      facts: { colour: colour(tabCardKey(connectionId, tab, rooms)) },
    });
  }
  return copies;
}

/**
 * World's place records beside its agents: each complete, current listing
 * copies the Board's host, room and tab colours and room spots onto place
 * records through the store's single writer. Only a changed copy is written,
 * one at a time, in the order World saw them. Nothing reads the copies until
 * World-as-one step 3 moves colour; the Board rows stay their source.
 */
export function createPlaceRecords(deps: {
  port(): AgentsPort | undefined;
  adapter(connectionId: string): string;
  isCurrent(connectionId: string, generation: number): boolean;
  layout(): Pick<BoardLayoutDocument, "colors" | "room_pins"> | undefined;
  log(message: string): void;
}) {
  const written = new Map<string, string>();
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = (task: () => Promise<unknown>) => {
    const next = queue.then(task, task).catch((error: unknown) => {
      deps.log(`World places not recorded: ${String(error)}`);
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
      const layout = deps.layout();
      if (!tabs || !layout) return Promise.resolve();
      const places = placeCopies(connectionId, panes, tabs, layout);
      const identity = JSON.stringify(places);
      if (written.get(connectionId) === identity) return Promise.resolve();
      return enqueue(async () => {
        const port = deps.port();
        if (!port || !deps.isCurrent(connectionId, generation)) return;
        await port.places({
          type: "places",
          adapter: deps.adapter(connectionId),
          connection_id: connectionId,
          places,
        });
        written.set(connectionId, identity);
      });
    },
    /** The runtime closed a room or tab, confirmed by an absence read. */
    closed(connectionId: string, kind: "room" | "tab", nativeId: string) {
      written.delete(connectionId);
      return enqueue(async () => {
        await deps.port()?.places({
          type: "place-closed",
          connection_id: connectionId,
          kind,
          native_id: nativeId,
        });
      });
    },
  };
}
