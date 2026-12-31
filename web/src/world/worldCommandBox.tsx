/**
 * World's part of the one search box (#782, #1329, #1355, #1356): what a
 * search finds in World on every runtime and machine, with the views' own
 * matching (worldSearch.ts), and the views to go to. Every view, Spaces
 * included, lists the same finds from the one World object. Choosing one
 * (Enter or a click) goes to it in the current view, as `/` always did: Town
 * flies to its table and Board pans to its card, each keeping the list open,
 * so choosing it again opens its Inspector; Desk selects it, Spaces shows its
 * terminal. The second
 * action (Shift+Enter, or the row's button) opens its terminal in the current
 * view, as that view opens an agent window: Town, Board, Desk and Code open its
 * Inspector window there (openWorldFindHere), Spaces shows it (openWorldFind).
 * Nothing here changes the view. Where the current view cannot show a find
 * (Code, or a host the Hosts filter hides), choosing opens its window and the
 * row says so. worldFinder.ts holds the search the box shares with a view.
 */

import { binEntryOf } from "./bin/binStore";
import { worldBinStore } from "./bin/useWorldBin";
import { isMobileLayout } from "../layoutPreferences";
import {
  Armchair,
  Building,
  Cpu,
  DoorOpen,
  Landmark,
  MousePointerClick,
  Server,
  SquareTerminal,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import type {
  ActionDefinition,
  ActionGroupDefinition,
  CommandExtension,
} from "../components/CommandCombobox";
import { AgentIcon } from "../components/AgentIcon";
import { AgentMark } from "../components/AgentMark";
import type { QualifiedFocusTarget } from "../store/types";
import type { InspectorView } from "../workspaceResource";
import { AGENT_MARKS, agentMarkKind } from "./agentMarks";
import { hostConnectionSentence } from "./hostConnection";
import { clock } from "../clock";
import {
  TERMINAL_COLOR_HEX,
  type TerminalColor,
  type TerminalColorTarget,
} from "./terminalColor";
import {
  inspectorAdmits,
  type WorldLeafObject,
  type WorldObject,
  type WorldObjectNode,
} from "./worldObject";
import {
  worldAgentResult,
  worldSearchResults,
  type WorldSearchResult,
} from "./worldSearch";
import { shortcutLabel } from "../shortcutPreferences";
import { spatialQueues } from "./spatial/next";
import type { PlaySearch } from "./spatial/play/playSearch";
import type { WorldAsk } from "./worldAsks";
import { WORLD_VIEW_DESTINATIONS } from "./WorldMobileNav";
import type { WorldView } from "./worldViewRouting";

/**
 * Found items the box lists at once; its Next and Previous rows page through
 * the rest, so every match stays reachable however alike they look.
 */
export const WORLD_COMMAND_FINDS = 12;

export const WORLD_COMMAND_PLACEHOLDER =
  "Find an agent, room or table, or an action…";

const KIND_WORDS: Record<WorldSearchResult["kind"], string> = {
  building: "Building",
  room: "Room",
  table: "Table",
  agent: "Agent",
  terminal: "Terminal",
  landmark: "Town",
};

const KIND_ICONS = {
  building: <Building size={15} />,
  room: <DoorOpen size={15} />,
  table: <Armchair size={15} />,
  terminal: <SquareTerminal size={15} />,
  landmark: <Landmark size={15} />,
};

/**
 * Names first, then places, then task summaries, as the views rank them;
 * a name ties with an action whose title has the search.
 */
const RANK_SCORES = [0.95, 0.8, 0.6];
/** Above every action and setting: "idle" means the idle agents. */
const STATE_SCORE = 1.1;
/** How many agents the box opens on, besides those that need you. */
const RECENT_AGENTS = 5;

/**
 * Where opening a found node goes: its connection, that connection's runtime
 * generation and its Herdr workspace and pane. The one place a found agent's
 * identity is made, so World's own agent IDs (#1309) can replace the
 * qualified pane identity here.
 * @internal Exported for its unit tests.
 */
export function worldFoundTarget(
  node: Exclude<WorldObjectNode, { kind: "host" }>,
): QualifiedFocusTarget {
  return node.kind === "space"
    ? {
        connectionId: node.connectionId,
        runtimeGeneration: node.generation,
        workspaceId: node.nativeId,
        paneId: null,
      }
    : {
        connectionId: node.connectionId,
        runtimeGeneration: node.generation,
        workspaceId: node.workspaceId,
        paneId: node.nativeId,
        terminalId: node.terminalId,
      };
}

/**
 * The live herdr-core terminal Spaces shows for a found core node: the agent
 * or terminal itself, or for a core room the one it focuses, else its first
 * agent, else its first terminal. Undefined for a Herdr TUI node, or a core
 * one World does not watch (stale, or watched from another machine).
 */
export function coreSpacesLeaf(
  node: WorldObjectNode,
): WorldLeafObject | undefined {
  const watched = (leaf: WorldLeafObject) =>
    leaf.coreControl === true && !leaf.stale && leaf.watch !== undefined;
  if (node.kind === "agent" || node.kind === "terminal")
    return watched(node) ? node : undefined;
  if (node.kind !== "space" || node.coreControl !== true || node.stale) return;
  const live = node.children.filter(watched);
  return (
    live.find((leaf) => leaf.focused) ??
    live.find((leaf) => leaf.kind === "agent") ??
    live[0]
  );
}

/**
 * A found node on a host that is not connected: the one connection-state
 * sentence (hostConnection.ts, #1869), or the offline line for a stale node.
 */
function hostDownReason(node: WorldObjectNode): string | null {
  if (node.hostState === "reconnecting" || node.hostState === "offline-stale")
    return (
      hostConnectionSentence(node.hostLabel, node.hostAuthority, clock.now()) ??
      `${node.hostLabel} is offline. World shows what it last saw there.`
    );
  if (node.stale)
    return `${node.hostLabel} is offline. World shows what it last saw there.`;
  return null;
}

/**
 * Why Enter cannot open a found node, or null when it can. An offline or
 * reconnecting host's agents stay listed, marked, and opening one says this.
 */
export function worldFindOpenReason(node: WorldObjectNode): string | null {
  const down = hostDownReason(node);
  if (down) return down;
  if (node.kind === "host")
    return node.viewOnly
      ? `${node.hostLabel} runs herdr-core. Find one of its agents or rooms to open it in Spaces.`
      : null;
  if (node.capabilities.openSpaces) return null;
  // Spaces shows a live herdr-core terminal World watches (coreSpacesLeaf).
  if (coreSpacesLeaf(node)) return null;
  if (node.kind === "space")
    return node.coreControl
      ? `${node.label} has no terminal open.`
      : `World can't open ${node.label} here.`;
  return node.viewOnly
    ? "World only watches this herdr-core terminal from another machine, so it can't open it here."
    : `World can't open ${node.label} here.`;
}

/** What opening a found node needs from World's shell. */
export type WorldFindOpenDeps = {
  /** Focus a Herdr target on its own connection, making it Spaces' host. */
  activateSpacesTarget(target: QualifiedFocusTarget): Promise<boolean>;
  /** Make a ready Herdr host Spaces' host. */
  activateHost(node: WorldObjectNode): Promise<void>;
  /**
   * Show a live herdr-core terminal in Spaces, on its own connection and
   * runtime generation; false when World no longer sees it there.
   */
  openCoreInSpaces(leaf: WorldLeafObject): boolean;
  goToSpaces(): void;
  notify(message: string, detail: string): void;
};

/**
 * Open a found node (#1329) chosen in Spaces, on its own connection with its
 * tab and pane focused, whichever host Spaces showed: a Herdr TUI agent,
 * terminal, table or room through Herdr's focus, a herdr-core terminal (or a
 * core room's terminal) through World's watch of it. What cannot open says
 * why. Only Spaces uses it: the other views open a find where they are
 * (openWorldFindHere).
 */
export async function openWorldFind(
  node: WorldObjectNode,
  deps: WorldFindOpenDeps,
): Promise<boolean> {
  const fail = (detail: string) => {
    deps.notify(`Can't open ${node.label}`, detail);
    return false;
  };
  const reason = worldFindOpenReason(node);
  if (reason) return fail(reason);
  const moved = () =>
    fail(`${node.label} is no longer where World last saw it.`);
  try {
    if (node.kind === "host") {
      if (node.capabilities.activateHost) await deps.activateHost(node);
      deps.goToSpaces();
      return true;
    }
    if (node.capabilities.openSpaces) {
      if (!(await deps.activateSpacesTarget(worldFoundTarget(node))))
        return moved();
      deps.goToSpaces();
      return true;
    }
    const leaf = coreSpacesLeaf(node);
    if (!leaf || !deps.openCoreInSpaces(leaf)) return moved();
    deps.goToSpaces();
    return true;
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : String(cause));
  }
}

/**
 * Why a found node's window cannot open in the current view (Town, Board,
 * Desk, Code), or null when it can: an agent's or terminal's Terminal, or a
 * room's Inspector. An offline or reconnecting host's agents stay listed,
 * marked, and opening one says this.
 * @internal Exported for its unit tests.
 */
export function worldFindHereReason(node: WorldObjectNode): string | null {
  const down = hostDownReason(node);
  if (down) return down;
  if (node.kind === "host")
    return `${node.hostLabel} is a host, so it has no window. Find one of its agents or rooms to open it.`;
  if (node.kind === "space")
    return inspectorAdmits(node) ? null : `World can't open ${node.label}.`;
  // A Herdr TUI terminal, or a live herdr-core one World watches.
  if (node.capabilities.openTerminal || coreSpacesLeaf(node)) return null;
  return node.viewOnly
    ? "World only watches this herdr-core terminal from another machine, so it can't open it here."
    : `World can't open ${node.label}'s terminal.`;
}

/** What opening a found node in the current view needs from World's shell. */
export type WorldFindHereDeps = {
  /**
   * Open its window in the current view, as the view opens an agent window
   * (the shared Inspector admission), on its own connection and runtime
   * generation: on its terminal, or for a room its Inspector's first view.
   * False when World no longer sees it there.
   */
  openWindow(
    target: QualifiedFocusTarget,
    view: InspectorView | null,
  ): Promise<boolean>;
  notify(message: string, detail: string): void;
};

/**
 * Open a found node (#1356) in the view the box was opened in, never changing
 * the view: Town, Board, Desk and Code open its Inspector window on its
 * terminal (a room on its Inspector), on its own connection and runtime
 * generation, for Herdr TUI and herdr-core alike. What cannot open says why.
 * `herdr-world open` (#1383) lands here too, and may name the agent window's
 * view (Chat, Terminal or Files) instead of the terminal.
 */
export async function openWorldFindHere(
  node: WorldObjectNode,
  deps: WorldFindHereDeps,
  opens: InspectorView = "terminal",
): Promise<boolean> {
  const fail = (detail: string) => {
    deps.notify(`Can't open ${node.label}`, detail);
    return false;
  };
  const reason = worldFindHereReason(node);
  if (reason || node.kind === "host")
    return fail(reason ?? `${node.label} has no window.`);
  try {
    if (
      await deps.openWindow(
        worldFoundTarget(node),
        node.kind === "space" ? null : opens,
      )
    )
      return true;
    return fail(`${node.label} is no longer where World last saw it.`);
  } catch (cause) {
    return fail(cause instanceof Error ? cause.message : String(cause));
  }
}

/** The tab a leaf sits at, as the views look its colour up. */
export function worldLeafColorTarget(
  world: Pick<WorldObject, "spaces">,
  leaf: WorldLeafObject,
): TerminalColorTarget {
  return {
    connectionId: leaf.connectionId,
    workspaceId: leaf.workspaceId,
    tabId: leaf.tabId,
    workspaceIds: new Set(
      world.spaces
        .filter((space) => space.connectionId === leaf.connectionId)
        .map((space) => space.nativeId),
    ),
  };
}

/** What choosing a find does, and the colour the views give a tab. */
export type WorldFindHandlers = {
  /**
   * Open its terminal in the current view (openWorldFindHere, or in Spaces
   * openWorldFind): the second action, or what choosing does where the
   * current view cannot show it.
   */
  open(node: WorldObjectNode): void;
  /**
   * Whether `open` opens a window in the current view (Town, Board, Desk,
   * Code) rather than Spaces: a room's opens its Inspector, and a host,
   * which has no window, has no second action.
   */
  opensHere?: boolean;
  /**
   * Go to it in the current view (Town, Board, Desk): what choosing does, for
   * what the view shows (a host the Hosts filter hides is opened instead).
   */
  go?: {
    shows?(node: WorldObjectNode): boolean;
    /** The highlight moved to it by key: a map's camera follows. */
    look?(result: WorldSearchResult): void;
    /** Whether choosing it now leaves the box open (a map's first choice). */
    stays?(result: WorldSearchResult): boolean;
    run(result: WorldSearchResult): void;
  };
  /** Said on a row whose choosing opens it rather than going to it. */
  opensNote?: string;
  /** Results only the current view has, such as Town's landmarks. */
  extra?(search: string): readonly WorldSearchResult[];
  /** A leaf's tab colour as every view shows it (useTerminalColors). */
  colorOf?(leaf: WorldLeafObject): TerminalColor | null;
};

function findIcon(
  result: WorldSearchResult,
  node: WorldObjectNode | undefined,
  color: TerminalColor | null,
): ReactNode {
  const leaf =
    node?.kind === "agent" || node?.kind === "terminal" ? node : null;
  if (!leaf) return KIND_ICONS[result.kind as keyof typeof KIND_ICONS];
  return (
    <span
      className="world-find-icon"
      data-color={color ?? undefined}
      style={
        color
          ? ({
              "--world-find-color": TERMINAL_COLOR_HEX[color],
            } as CSSProperties)
          : undefined
      }
    >
      {leaf.kind === "agent" ? (
        <AgentIcon agent={leaf.pane.agent} compact />
      ) : (
        <SquareTerminal size={13} />
      )}
    </span>
  );
}

function findAction(
  result: WorldSearchResult,
  node: WorldObjectNode | undefined,
  handlers: WorldFindHandlers,
  isCore: (connectionId: string) => boolean,
): ActionDefinition {
  const leaf =
    node?.kind === "agent" || node?.kind === "terminal" ? node : null;
  const mark = result.status
    ? agentMarkKind(result.status, { offline: result.stale })
    : null;
  // An agent in World's bin reads so, not as its runtime status (port-71, X34).
  const held =
    leaf?.kind === "agent"
      ? binEntryOf(worldBinStore().get(), {
          connectionId: leaf.connectionId,
          generation: leaf.generation,
          terminalId: leaf.terminalId,
        })
      : null;
  const state = held
    ? held.closing
      ? "Leaving the bin"
      : "In the bin"
    : mark
      ? AGENT_MARKS[mark].word
      : null;
  const excerpt = result.excerpt?.map((part) => part.text).join("");
  const core = node ? isCore(node.connectionId) : false;
  const runtime = core ? "herdr-core" : "Herdr TUI";
  // A view's own result (a landmark) has no node: the view always shows it.
  const goes = Boolean(
    handlers.go && (!node || (handlers.go.shows?.(node) ?? true)),
  );
  const open = node
    ? {
        label: leaf
          ? "Open terminal"
          : handlers.opensHere
            ? "Open Inspector"
            : "Open in Spaces",
        run: () => handlers.open(node),
      }
    : null;
  // A host has no window to open beside the view.
  const second = handlers.opensHere && node?.kind === "host" ? null : open;
  return {
    key: `world-find-${result.id}`,
    icon: findIcon(
      result,
      node,
      leaf ? (handlers.colorOf?.(leaf) ?? null) : null,
    ),
    title: result.label,
    detail: [
      KIND_WORDS[result.kind],
      state,
      result.stale && !mark ? "stale" : null,
      result.place.join(" › ") || null,
      excerpt ?? null,
      !goes ? (handlers.opensNote ?? null) : null,
    ]
      .filter(Boolean)
      .join(" · "),
    trailing: node ? (
      <>
        <span
          className="world-find-runtime"
          role="img"
          aria-label={runtime}
          title={runtime}
        >
          {core ? <Cpu size={13} /> : <Server size={13} />}
        </span>
        {mark ? <AgentMark kind={mark} /> : null}
      </>
    ) : undefined,
    score: result.state ? STATE_SCORE : (RANK_SCORES[result.rank] ?? 0.5),
    ...(goes && handlers.go!.look
      ? { look: () => handlers.go!.look!(result) }
      : {}),
    run: () => {
      if (goes) handlers.go!.run(result);
      else open?.run();
    },
    ...(goes && second ? { secondary: second } : {}),
    ...(goes && handlers.go!.stays
      ? { stay: () => handlers.go!.stays!(result) }
      : {}),
  };
}

/**
 * A page of the found items for a search, from the `from`th, or null when it
 * finds nothing. The box pages through the rest (ActionGroupDefinition.page).
 */
export function worldFindGroup(
  world: WorldObject,
  search: string,
  handlers: WorldFindHandlers,
  from = 0,
): ActionGroupDefinition | null {
  const extra = handlers.extra?.(search) ?? [];
  // A stable sort keeps the view's own results first within a rank.
  const results = [...extra, ...worldSearchResults(world, search)].sort(
    (a, b) => a.rank - b.rank,
  );
  if (!results.length) return null;
  const isCore = (connectionId: string) =>
    world.hosts.find((host) => host.connectionId === connectionId)?.connection
      .runtime === "herdr-core";
  // A page World emptied as it changed shows its last page instead.
  const lastPage =
    Math.floor((results.length - 1) / WORLD_COMMAND_FINDS) *
    WORLD_COMMAND_FINDS;
  const start = Math.min(
    Math.max(0, Math.floor(from / WORLD_COMMAND_FINDS) * WORLD_COMMAND_FINDS),
    lastPage,
  );
  const actions = results
    .slice(start, start + WORLD_COMMAND_FINDS)
    .map((result) =>
      findAction(result, world.nodeById.get(result.nodeId), handlers, isCore),
    );
  return {
    heading: "In World",
    actions,
    page: { from: start, size: WORLD_COMMAND_FINDS, total: results.length },
  };
}

/**
 * What the box opens on before anything is typed: who needs you, in Needs
 * you's order, then the agents active last. Choosing one is choosing a find.
 */
export function worldOpeningGroups(
  world: WorldObject,
  asks: readonly WorldAsk[],
  handlers: WorldFindHandlers,
): ActionGroupDefinition[] {
  const isCore = (connectionId: string) =>
    world.hosts.find((host) => host.connectionId === connectionId)?.connection
      .runtime === "herdr-core";
  const rows = (leaves: readonly WorldLeafObject[]) =>
    leaves.map((leaf) =>
      findAction(worldAgentResult(leaf), leaf, handlers, isCore),
    );
  const waiting = new Map(
    spatialQueues(world, asks, worldBinStore().get()).needs.flatMap(
      ({ leafId }) => {
        const node = leafId ? world.nodeById.get(leafId) : undefined;
        return node?.kind === "agent" ? [[node.id, node] as const] : [];
      },
    ),
  );
  const recent = world.leaves
    .filter(
      (leaf) => leaf.kind === "agent" && !leaf.stale && !waiting.has(leaf.id),
    )
    .sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))
    .slice(0, RECENT_AGENTS);
  return [
    { heading: "Needs you", actions: rows([...waiting.values()]) },
    { heading: "Recent agents", actions: rows(recent) },
  ].filter(({ actions }) => actions.length > 0);
}

/** What the thing selected on the map can do, each with its own key. */
export function worldSelectionGroup(
  selected: ReturnType<PlaySearch["selected"]>,
): ActionGroupDefinition | null {
  return selected
    ? {
        heading: "Selected",
        actions: selected.actions.map(({ id, label, shortcut, why, run }) => ({
          key: `selected-${id}`,
          icon: <MousePointerClick size={15} />,
          title: `${label.replace("…", "")}: ${selected.name}`,
          shortcut: shortcutLabel(shortcut),
          disabledReason: why,
          run,
        })),
      }
    : null;
}

/** Going to each view but the current one. */
export function worldViewGroup(
  view: WorldView,
  onSelect: (view: WorldView) => void,
  phone = isMobileLayout(),
): ActionGroupDefinition {
  return {
    heading: "Views",
    // A view left out of the phone's navigation (a feature's `phone: false`)
    // is not offered by its command box either.
    actions: WORLD_VIEW_DESTINATIONS.filter(
      (destination) =>
        destination.view !== view && (destination.phone || !phone),
    ).map(({ view: destination, label, Icon }) => ({
      key: `world-view-${destination}`,
      icon: <Icon size={15} />,
      title: `Go to ${label}`,
      keywords: ["view", "switch", "open", destination],
      run: () => onSelect(destination),
    })),
  };
}

/** The visual views' actions with the views to go to after them. */
export function withWorldViews(
  extension: CommandExtension,
  view: WorldView,
  onSelect: (view: WorldView) => void,
): CommandExtension {
  // Before a view's actions are ready, the box keeps its own.
  if (!extension.groups.length) return extension;
  return {
    ...extension,
    groups: [...extension.groups, worldViewGroup(view, onSelect)],
  };
}
