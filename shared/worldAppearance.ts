/**
 * One colour and look resolver (openspec world-agent-identity task 8.1,
 * world-one-object tasks 3.1 and 3.2). World runs it once per publication and
 * publishes the result as `appearance` in `world.snapshot`; Town, Board,
 * Desk, Spaces and the CLI read it, and Apartments records the same result
 * for an agent that moves in.
 *
 * - Colour: the agent's own colour, else its tab's chosen colour, else the
 *   colour its spawning parent's
 *   tab shows (a chosen colour always beats inheritance), else its room's,
 *   else the room's default (shared/terminalColor.ts). A colour bound to a
 *   pane's occupant shows only while that occupant still holds the pane.
 * - Look: the agent's own look, else the avatar chosen for its pane, else
 *   its profile's look, else none (the view draws World's default for the
 *   agent's key).
 * - Status text: the agent's own, else its tab's.
 *
 * An agent's own colour, look and status are facts on its record (task 8.2),
 * keyed by the agent, so they stay with it when Herdr moves its pane to new
 * pane and tab IDs and when World confirms a resume in another terminal.
 * Places' values are the Board's colours, appearance and spawn claims and the
 * profile store; the place records copy them (task 7.2).
 */
import { parseLook, type AgentLook, type AgentProfile } from "./agentProfile";
import {
  appearanceColors,
  appearanceFor,
  avatarLook,
  type AppearanceDocument,
  type AppearanceTarget,
} from "./appearance";
import {
  relationsOf,
  terminalKey,
  withInheritedColors,
  type RelationsDocument,
  type TerminalPlace,
} from "./relations";
import {
  resolveTerminalColorByKeys,
  tabCardKey,
  TERMINAL_COLOR_NAMES,
  workspaceColorKey,
  type TerminalColorName,
} from "./terminalColor";

type Row = Record<string, unknown>;

/** A connection as `world.snapshot` publishes it, as far as this reads it. */
export type AppearanceConnection = {
  connection_id: string;
  state?: string;
  generation: number;
  snapshot_generation?: number | null;
  stale?: boolean;
  actionable?: boolean;
  snapshot: { workspaces: Row[]; tabs: Row[]; panes: Row[] } | null;
};

/** One agent's (terminal's) resolved colour and look. */
export type TerminalAppearance = {
  /** Its tab's colour; outside a room, its profile's colour or none. */
  colour: TerminalColorName | null;
  /** Its avatar's or its profile's look; null: World's default for its key. */
  look: AgentLook | null;
  /** The profile it was launched from, when World knows it. */
  profile_id: string | null;
  /** The avatar chosen for it (`AVATAR_CHOICES`), else null. */
  avatar: string | null;
  /** Its tab's status text, else null. */
  status_text: string | null;
};

export type WorldAppearance = {
  /**
   * Each chosen colour still shown (tabs, rooms and hosts, by colour key)
   * and each spawned tab's inherited one (`~<key>`): the map every view
   * looks a tab's, room's or host's colour up in.
   */
  colours: Record<string, TerminalColorName>;
  /** Every listed terminal's colour and look, by `terminalKey`. */
  terminals: Record<string, TerminalAppearance>;
};

/**
 * An agent's own appearance facts: a present key is one World holds, `null`
 * meaning "none of its own".
 */
type AgentOwnAppearance = {
  colour?: string | null;
  look?: string | null;
  status_text?: string | null;
};

/** What World resolves from: the Board's rows and the profile assignment. */
export type AppearanceInputs = {
  board: AppearanceDocument & { relations?: RelationsDocument };
  /** The own appearance of the agent seated in a terminal, if any. */
  agentOf?(
    connectionId: string,
    terminalId: string,
  ): AgentOwnAppearance | undefined;
  /** The profile a terminal was launched from (World's assignment). */
  profileOf(
    connectionId: string,
    terminalId: string,
    pane: Row,
  ): AgentProfile | null | undefined;
};

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/** A live read of the connection's current runtime, not cached topology. */
const currentAppearanceConnection = (connection: AppearanceConnection) =>
  (connection.state === undefined || connection.state === "ready") &&
  !connection.stale &&
  connection.actionable !== false &&
  connection.snapshot !== null &&
  (connection.snapshot_generation === undefined ||
    connection.snapshot_generation === connection.generation);

/**
 * Every tab and pane a current connection lists, as appearance rows name
 * them: a tab with the terminals it holds (its colour's witness), each pane
 * with its own terminal.
 */
function appearanceTargets(
  connections: readonly AppearanceConnection[],
): AppearanceTarget[] {
  return connections.flatMap((connection) => {
    const snapshot = connection.snapshot;
    if (!snapshot || !currentAppearanceConnection(connection)) return [];
    const id = connection.connection_id;
    const rooms = new Set(
      snapshot.workspaces.flatMap((row) => text(row.workspace_id) ?? []),
    );
    return snapshot.tabs.flatMap((tab): AppearanceTarget[] => {
      const tabId = text(tab.tab_id);
      if (!tabId) return [];
      const panes = snapshot.panes.filter(
        (pane) => pane.tab_id === tabId && text(pane.terminal_id),
      );
      if (!panes.length) return [];
      return [
        {
          connection_id: id,
          kind: "tab",
          native_id: tabId,
          color_key: tabCardKey(id, tabId, rooms),
          witness: panes.map((pane) => pane.terminal_id as string),
        },
        ...panes.flatMap((pane): AppearanceTarget[] => {
          const paneId = text(pane.pane_id);
          return paneId
            ? [
                {
                  connection_id: id,
                  kind: "pane",
                  native_id: paneId,
                  witness: [pane.terminal_id as string],
                },
              ]
            : [];
        }),
      ];
    });
  });
}

/**
 * Each current tab whose terminals all seat agents with one own colour shows
 * it under the tab's key: the agent's colour goes where the agent is.
 */
function agentTabColours(
  inputs: AppearanceInputs,
  connections: readonly AppearanceConnection[],
) {
  const colours: Record<string, TerminalColorName> = {};
  if (!inputs.agentOf) return colours;
  for (const target of appearanceTargets(connections)) {
    if (target.kind !== "tab" || !target.color_key) continue;
    const own = new Set(
      target.witness.map((terminal) =>
        colourName(inputs.agentOf!(target.connection_id, terminal)?.colour),
      ),
    );
    const [colour] = own;
    if (own.size === 1 && colour) colours[target.color_key] = colour;
  }
  return colours;
}

/** The colours shown: chosen ones still bound, plus inherited ones. */
function shownColours(
  inputs: AppearanceInputs,
  connections: readonly AppearanceConnection[],
): Record<string, TerminalColorName> {
  const board = inputs.board;
  const colours = {
    ...(board.appearance
      ? appearanceColors(board, appearanceTargets(connections))
      : { ...board.layout.colors }),
    ...agentTabColours(inputs, connections),
  };
  const relations = relationsOf(
    { spawns: board.relations?.spawns ?? [], groups: [] },
    connections.map((connection) => ({
      connection_id: connection.connection_id,
      generation: connection.generation,
      current: currentAppearanceConnection(connection),
      panes: (connection.snapshot?.panes ?? []).flatMap((pane) => {
        const terminal = text(pane.terminal_id);
        return terminal
          ? [
              {
                pane_id: String(pane.pane_id ?? ""),
                terminal_id: terminal,
                tokens: pane.tokens,
              },
            ]
          : [];
      }),
    })),
  );
  if (!relations.length) return colours;
  const places = new Map<string, TerminalPlace>();
  for (const connection of connections) {
    const snapshot = connection.snapshot;
    if (!snapshot) continue;
    const rooms = new Set(
      snapshot.workspaces.flatMap((row) => text(row.workspace_id) ?? []),
    );
    for (const pane of snapshot.panes) {
      const terminal = text(pane.terminal_id);
      if (terminal)
        places.set(
          terminalKey({
            connection_id: connection.connection_id,
            terminal_id: terminal,
          }),
          {
            connectionId: connection.connection_id,
            workspaceId: String(pane.workspace_id ?? ""),
            tabId: String(pane.tab_id ?? ""),
            paneId: String(pane.pane_id ?? ""),
            workspaceIds: rooms,
          },
        );
    }
  }
  return { ...withInheritedColors(colours, relations, places) };
}

const colourName = (value: unknown) =>
  (TERMINAL_COLOR_NAMES as readonly unknown[]).includes(value)
    ? (value as TerminalColorName)
    : null;

/** World's colours and every listed agent's colour and look. */
export function resolveWorldAppearance(
  inputs: AppearanceInputs,
  connections: readonly AppearanceConnection[],
): WorldAppearance {
  const colours = shownColours(inputs, connections);
  const terminals: WorldAppearance["terminals"] = {};
  for (const connection of connections) {
    const snapshot = connection.snapshot;
    if (!snapshot) continue;
    const id = connection.connection_id;
    const current = currentAppearanceConnection(connection);
    const rooms = new Set(
      snapshot.workspaces.flatMap((row) => text(row.workspace_id) ?? []),
    );
    // A tab's status row is witnessed by the terminals the tab holds now.
    const tabTerminals = new Map<string, string[]>();
    for (const pane of snapshot.panes) {
      const tab = text(pane.tab_id),
        terminal = text(pane.terminal_id);
      if (tab && terminal)
        tabTerminals.set(tab, [...(tabTerminals.get(tab) ?? []), terminal]);
    }
    for (const pane of snapshot.panes) {
      const terminal = text(pane.terminal_id);
      if (!terminal) continue;
      const paneId = text(pane.pane_id);
      // The agent's own values go with it; else the rows bound to its seat.
      const own = current ? inputs.agentOf?.(id, terminal) : undefined;
      // An avatar is bound to the pane's occupant: shown only while a
      // current read still shows it there.
      const avatar =
        own?.look !== undefined
          ? text(own.look)
          : ((current && paneId
              ? appearanceFor(inputs.board.appearance, {
                  connection_id: id,
                  kind: "pane",
                  native_id: paneId,
                  witness: [terminal],
                })?.avatar
              : undefined) ?? null);
      const room = text(pane.workspace_id);
      const tab = text(pane.tab_id);
      // A tab's status is bound to its occupants, like its avatar.
      const status =
        own?.status_text !== undefined
          ? text(own.status_text)
          : ((current && tab
              ? appearanceFor(inputs.board.appearance, {
                  connection_id: id,
                  kind: "tab",
                  native_id: tab,
                  witness: tabTerminals.get(tab) ?? [terminal],
                })?.status
              : undefined) ?? null);
      const profile = inputs.profileOf(id, terminal, pane) ?? null;
      terminals[terminalKey({ connection_id: id, terminal_id: terminal })] = {
        colour:
          colourName(own?.colour) ??
          (room
            ? (resolveTerminalColorByKeys(
                colours,
                tab ? tabCardKey(id, tab, rooms) : "",
                workspaceColorKey(id, room),
              ).color as TerminalColorName)
            : colourName(profile?.color)),
        look: (avatar && avatarLook(avatar)) || profile?.look || null,
        profile_id: profile?.id ?? null,
        avatar,
        status_text: status,
      };
    }
  }
  return { colours, terminals };
}

/** Where a resident's shown look comes from (Apartments). */
type ResidentLookSource = "own" | "profile" | "harness" | "default";

export type ResidentShownLook = {
  /** null: World's default for the resident's key. */
  look: AgentLook | null;
  source: ResidentLookSource;
  /** The profile whose look it shows, for `profile` and `harness`. */
  profile?: string;
};

/**
 * A resident's look: the one it had in Town (its avatar's or its profile's,
 * or, with neither, World's default for its key). When that was not kept (a
 * resident from before World kept looks), the nearest: its profile's look
 * now, else a profile of the same harness, else World's default.
 */
export function residentShownLook(
  resident: {
    harness: string | null;
    appearance: { profile_id: string | null; look: AgentLook | null } | null;
  },
  profiles: readonly AgentProfile[],
): ResidentShownLook {
  const kept = resident.appearance;
  if (kept?.look) return { look: kept.look, source: "own" };
  const profile = kept?.profile_id
    ? profiles.find((item) => item.id === kept.profile_id)
    : undefined;
  if (profile)
    return { look: profile.look, source: "profile", profile: profile.name };
  // Kept, and launched without a profile: Town drew it from its key.
  if (kept && !kept.profile_id) return { look: null, source: "own" };
  const sibling = resident.harness
    ? profiles.find((item) => item.harness === resident.harness)
    : undefined;
  if (sibling)
    return { look: sibling.look, source: "harness", profile: sibling.name };
  return { look: null, source: "default" };
}

const look = (value: unknown) => {
  if (value === null || value === undefined) return null;
  try {
    return parseLook(value);
  } catch {
    return null;
  }
};

const SOURCES: readonly ResidentLookSource[] = [
  "own",
  "profile",
  "harness",
  "default",
];

/** A listed resident's shown look, leniently; absent when it does not read. */
export function parseResidentShownLook(
  value: unknown,
): ResidentShownLook | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const row = value as Record<string, unknown>;
  const source = SOURCES.find((item) => item === row.source);
  if (!source) return undefined;
  const name = typeof row.profile === "string" ? row.profile.slice(0, 64) : "";
  return {
    look: look(row.look),
    source,
    ...(name ? { profile: name } : {}),
  };
}

/**
 * The next publication's appearance, keeping the objects of unchanged parts
 * so views reading the colours or the looks do not render again.
 */
export function keepAppearance(
  before: WorldAppearance | undefined,
  next: WorldAppearance | undefined,
): WorldAppearance | undefined {
  if (!next || !before) return next;
  const same = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);
  const colours = same(next.colours, before.colours)
    ? before.colours
    : next.colours;
  const terminals = same(next.terminals, before.terminals)
    ? before.terminals
    : next.terminals;
  return colours === before.colours && terminals === before.terminals
    ? before
    : { colours, terminals };
}

const LIMIT = 8192;

/** The published `appearance`, leniently: an unknown colour is dropped. */
export function parseWorldAppearance(value: unknown): WorldAppearance | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as { colours?: unknown; terminals?: unknown };
  const object = (item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? (item as Record<string, unknown>)
      : null;
  const colours: WorldAppearance["colours"] = {};
  for (const [key, colour] of Object.entries(object(input.colours) ?? {}).slice(
    0,
    LIMIT,
  )) {
    const name = colourName(colour);
    if (name) colours[key] = name;
  }
  const terminals: WorldAppearance["terminals"] = {};
  for (const [key, entry] of Object.entries(
    object(input.terminals) ?? {},
  ).slice(0, LIMIT)) {
    const row = object(entry);
    if (!row) continue;
    terminals[key] = {
      colour: colourName(row.colour),
      look: look(row.look),
      profile_id: text(row.profile_id),
      avatar: text(row.avatar),
      status_text: text(row.status_text),
    };
  }
  return { colours, terminals };
}
