import type { IslesWalk } from "./islesWalk";
import type { WorldNeedsYou } from "../worldNeedsYou";
import type { IslesScreenFace } from "./islesScreens";
import type {
  HostGrouping,
  PublishedHostReach,
} from "../../../../shared/hostGrouping";
import type {
  HerdrOfficeProjection,
  OfficeAgent,
  OfficeRoom,
} from "../herdrOfficeProjection";
import {
  type AgentPlace,
  LOUNGE_SPOTS_PER_ROOM,
  placeIslandAgents,
} from "../spatial/agentPlaces";
import {
  type ArchipelagoLayout,
  islandBridges,
  islesDeskUnits,
  publishedHostIslandKey,
} from "../spatial/islands";
import type { TownLook } from "../spatial/look";
import { townRoomColorKey } from "../spatial/placeKeys";
import type {
  PublishedHost,
  PublishedRuntime,
} from "../spatial/publishedHosts";
import { townDeskEnded, townTargetActionable } from "../spatial/press";
import { AGENT_URGENCY_ORDER, agentUrgency } from "../spatial/urgency";
import {
  placeColor,
  TERMINAL_COLOR_HEX,
  type TerminalColors,
} from "../terminalColor";

/**
 * What the World view shows on its islands (world-view design D3, D4): a
 * pure function of World's published facts as the shared rules read them,
 * so the stage only draws. Bridges and gates from the published machines
 * and runtimes; each house's colour, grey and lit windows; each agent's
 * place by the shared placement rules (spatial/agentPlaces.ts) with Town's
 * marks; each island's reception count and overflow. Nothing here keeps
 * state or reads a store.
 */

/** A bridge lane's lamp (D4): lit when ready, dim on its way, dark when down. */
export type IslesLamp = "lit" | "dim" | "dark";

type IslesLane = {
  connectionId: string;
  /** The runtime's kind, as published (`herdr`, `herdr-core`, …). */
  kind: string;
  state: PublishedRuntime["state"];
  lamp: IslesLamp;
  /** A down runtime's published error, for the gate's card. */
  error?: string;
};

/** The gate at a bridge's island end (D4). */
export type IslesGateState = "open" | "half" | "closed" | "empty" | "unknown";

export type IslesBridge = {
  island: string;
  from: string;
  /** Installed runtimes' lanes (absent ones have none), in published order. */
  lanes: IslesLane[];
  /** Runtimes that are not installed, for the gate's card. */
  notInstalled: string[];
  /** Some runtime is not ready: the bridge shows its lanes. */
  disagree: boolean;
  gate: IslesGateState;
  /** The state the gate shows as text: the machine's, or its runtime's. */
  gateText: string;
  /** What an empty machine can install, for its gate's card. */
  installable: { kind: string; label: string }[];
  /**
   * How the bridge stands (owner try 4), from the snapshot: broken, with a
   * gap and its state on it, while the host's reach is unavailable or
   * offline or the machine is unavailable or disconnected; being built
   * while World is still reading its reach; else whole.
   */
  span: IslesSpan;
  /** The state a broken bridge's gap shows: the reach's, else the machine's. */
  spanText: string;
};

type IslesSpan = "whole" | "building" | "broken";

/** A window: its desk's most urgent mark, a working screen, or dark. */
export type IslesWindow =
  | (typeof AGENT_URGENCY_ORDER)[number]
  | "working"
  | null;

export type IslesPlotLook = {
  key: string;
  /** The room's chosen colour (hex), or null for World's default. */
  colour: string | null;
  /** The room is stale: grey, and it offers no action. */
  grey: boolean;
  /** One per presented desk, in published order (pins first). */
  windows: IslesWindow[];
  /** Presented desks that are stale. */
  greyDesks: boolean[];
  /**
   * The desks as drawn: one per terminal (pane) of each tab, in order
   * (spatial/islands.ts `islesDeskUnits`), each lit for its own pane.
   */
  units: IslesUnitLook[];
};

/** One drawn desk: its tab's index, its window's light and whether it is stale. */
type IslesUnitLook = {
  desk: number;
  light: IslesWindow;
  grey: boolean;
  /**
   * Its tab holds no terminal (an empty tab, or one whose terminal ended),
   * by the rule a press on it reads (spatial/press.ts
   * `townDeskEmptyReason`): its screen says so (owner try 5).
   */
  ended: boolean;
};

/** The mark over an agent (Town's): its urgency, unknown, quiet or none. */
export type IslesMark =
  | (typeof AGENT_URGENCY_ORDER)[number]
  | "unknown"
  | "quiet"
  | null;

export type IslesAgent = {
  key: string;
  island: string;
  /** Its room's plot. */
  plot: string;
  /** Its desk's index among the room's presented desks. */
  desk: number;
  /** The drawn desk of its terminal (pane) among the room's units. */
  unit: number;
  /** Its seat at that drawn desk: 0 for the first agent there, and so on. */
  seat: number;
  /**
   * Its place by the shared rules, as Town shows it: the Town master too
   * sits at its desk (a World fact, port-54's ruling).
   */
  place: AgentPlace;
  status: OfficeAgent["semanticStatus"];
  mark: IslesMark;
  /** Stale: grey and read-only. */
  grey: boolean;
  /** A live target the press rules let open (spatial/press.ts). */
  actionable: boolean;
  /**
   * Why this agent can be watched but not driven (World's `viewOnly`, as
   * officeAgent.ts carries it), or null: its peek offers watching only.
   */
  viewOnly: string | null;
  look: TownLook;
};

type IslesReception = {
  /** Agents in the queue. */
  queued: number;
  /** Waiting agents past the queue: the exact count the pavilion shows. */
  overflow: number;
};

export type IslesScene = {
  bridges: IslesBridge[];
  plots: ReadonlyMap<string, IslesPlotLook>;
  agents: IslesAgent[];
  receptions: ReadonlyMap<string, IslesReception>;
  /** Islands every node of which is stale: greyed whole (D3). */
  greyIslands: ReadonlySet<string>;
  /** Lounge spots per island, from its rooms (3 × rooms). */
  loungeSpots: ReadonlyMap<string, number>;
  /**
   * Per island, World's published figures for its connections: agents at
   * work (each host's published status counts, stale rule included) and
   * World's Needs you entries placed on them.
   */
  counts: ReadonlyMap<string, IslesIslandCounts>;
  /** The Apartments' blocks: World's published harnesses with residents, in order. */
  harnesses: readonly string[];
  /**
   * Each agent's desk's screen close up, keyed by desk (islesScreens.ts):
   * its World status and its task.
   */
  screens?: ReadonlyMap<string, IslesScreenFace>;
  /** New agents on their walk from the University to their offices (useIslesArrivals.ts). */
  walks?: readonly IslesWalk[];
};

type IslesIslandCounts = { busy: number; needs: number };

/** World's published per-connection figures the islands sum. */
export type IslesPublishedCounts = {
  working(connectionId: string): number;
  needs(connectionId: string): number;
};

export type IslesSceneInput = {
  /** The presented office of the aggregate (spatial/presentedOffice.ts). */
  office: HerdrOfficeProjection;
  layout: ArchipelagoLayout;
  grouping: HostGrouping | undefined;
  hosts: readonly PublishedHost[];
  colors: TerminalColors;
  /** Agents with an open question placed on them (worldAskTargets.ts). */
  asking: ReadonlySet<string>;
  /** Agents the reception filter keeps at their desks. */
  held: ReadonlySet<string>;
  /** Pinned desks, by desk key (spatial/pinOrder.ts). */
  pinnedDesks: { has(deskKey: string): boolean };
  /** Quiet working agents (spatial/quietWork.ts). */
  quiet: ReadonlySet<string>;
  /** World's published per-connection figures (`islesPublishedCounts`). */
  published: IslesPublishedCounts;
  /** The Apartments' published harnesses with residents, in block order. */
  harnesses?: readonly string[];
  look(agent: OfficeAgent): TownLook;
  /**
   * Whether the presented World has this agent (by node ID), as the
   * pinned-only watch filter leaves it; absent, every agent shows. Islands,
   * houses and bridges stay where they are: an agent the filter leaves out
   * neither stands nor lights its window.
   */
  shown?: (nodeId: string) => boolean;
};

const LANE_LAMPS: Record<PublishedRuntime["state"], IslesLamp | null> = {
  ready: "lit",
  connecting: "dim",
  reconnecting: "dim",
  stopping: "dim",
  disconnected: "dark",
  error: "dark",
  absent: null,
};

const MACHINE_GATES: Record<PublishedHost["state"], IslesGateState> = {
  ready: "open",
  degraded: "half",
  unavailable: "closed",
  disconnected: "closed",
  empty: "empty",
};

const RUNTIME_GATES: Record<PublishedRuntime["state"], IslesGateState> = {
  ready: "open",
  connecting: "half",
  reconnecting: "half",
  stopping: "half",
  disconnected: "closed",
  error: "closed",
  absent: "closed",
};

function lanesOf(runtimes: readonly PublishedRuntime[]) {
  const lanes: IslesLane[] = [];
  const notInstalled: string[] = [];
  for (const runtime of runtimes) {
    const lamp = LANE_LAMPS[runtime.state];
    if (!lamp || !runtime.installed) {
      notInstalled.push(runtime.kind);
      continue;
    }
    lanes.push({
      connectionId: runtime.connection_id,
      kind: runtime.kind,
      state: runtime.state,
      lamp,
      ...(runtime.error ? { error: runtime.error } : {}),
    });
  }
  return { lanes, notInstalled };
}

/** Each island's connections, as the office's buildings name them. */
function islandConnections(office: HerdrOfficeProjection) {
  const byIsland = new Map<string, Set<string>>();
  for (const host of office.hosts) {
    const key = host.buildingKey ?? host.key;
    const set = byIsland.get(key) ?? new Set<string>();
    set.add(host.connectionId);
    if (host.placeConnectionId) set.add(host.placeConnectionId);
    byIsland.set(key, set);
  }
  return byIsland;
}

/**
 * A bridge's span from the published facts: its building's reach (World's
 * host grouping, `shared/hostGrouping.ts`) and its machine's state.
 */
function spanOf(
  reach: PublishedHostReach["state"] | undefined,
  machine: PublishedHost["state"] | undefined,
): Pick<IslesBridge, "span" | "spanText"> {
  if (reach === "unavailable" || reach === "offline")
    return { span: "broken", spanText: reach };
  if (machine === "unavailable" || machine === "disconnected")
    return { span: "broken", spanText: machine };
  if (reach === "reading") return { span: "building", spanText: reach };
  return { span: "whole", spanText: reach ?? machine ?? "unknown" };
}

/** The reach World publishes for an island's building, if any. */
function reachOf(
  grouping: HostGrouping | undefined,
  island: string,
  connections: ReadonlySet<string>,
) {
  const building =
    grouping?.groups.find((group) => group.key === island) ??
    grouping?.groups.find((group) =>
      group.members.some((member) => connections.has(member.connection_id)),
    );
  return building?.reach?.state;
}

function bridgeOf(
  island: string,
  from: string,
  connections: ReadonlySet<string>,
  hosts: readonly PublishedHost[],
  perRuntime: boolean,
  reach: PublishedHostReach["state"] | undefined,
): IslesBridge {
  const ownHost = hosts.find(
    (host) => publishedHostIslandKey(host.host_id) === island,
  );
  const host =
    ownHost ??
    hosts.find(
      (candidate) =>
        candidate.runtimes.some((runtime) =>
          connections.has(runtime.connection_id),
        ) || candidate.connection_ids.some((id) => connections.has(id)),
    );
  const base = {
    island,
    from,
    installable: host?.installable ?? [],
    ...spanOf(reach, host?.state),
  };
  if (!host)
    return {
      ...base,
      lanes: [],
      notInstalled: [],
      disagree: false,
      gate: "unknown",
      gateText: "unknown",
    };
  if (perRuntime && !ownHost) {
    // A per-runtime island: its own runtime's state, never the machine's.
    const runtime = host.runtimes.find((candidate) =>
      connections.has(candidate.connection_id),
    );
    if (!runtime)
      return {
        ...base,
        lanes: [],
        notInstalled: [],
        disagree: false,
        gate: "unknown",
        gateText: "unknown",
      };
    const { lanes, notInstalled } = lanesOf([runtime]);
    return {
      ...base,
      lanes,
      notInstalled,
      disagree: runtime.state !== "ready",
      gate: RUNTIME_GATES[runtime.state],
      gateText: runtime.state,
    };
  }
  const { lanes, notInstalled } = lanesOf(host.runtimes);
  return {
    ...base,
    lanes,
    notInstalled,
    disagree: lanes.some((lane) => lane.state !== "ready"),
    gate: MACHINE_GATES[host.state],
    gateText: host.state,
  };
}

const URGENCY_RANK = new Map<string, number>(
  AGENT_URGENCY_ORDER.map((mark, index) => [mark, index]),
);

function urgencyOf(agent: OfficeAgent, asking: ReadonlySet<string>) {
  // The presented office makes checked finishes idle: a done agent is unseen.
  return agentUrgency({
    status: agent.semanticStatus,
    asking: asking.has(agent.key),
    seen: false,
    fuel: Boolean(agent.usageStop),
  });
}

function windowOf(
  agents: readonly OfficeAgent[],
  asking: ReadonlySet<string>,
): IslesWindow {
  let best: IslesWindow = null;
  let rank = Infinity;
  for (const agent of agents) {
    const mark = urgencyOf(agent, asking);
    if (mark && URGENCY_RANK.get(mark)! < rank) {
      best = mark;
      rank = URGENCY_RANK.get(mark)!;
    } else if (!best && agent.semanticStatus === "working") best = "working";
  }
  return best;
}

/** The scene for the published facts; the same input gives the same scene. */
/**
 * World's published per-connection figures: each host's published status
 * counts (`WorldHostObject.coverage.status`) and World's Needs you set by
 * connection (`WorldNeedsYou.byConnection`).
 */
export function islesPublishedCounts(
  hosts: readonly {
    connection: { connectionId: string };
    coverage: { status: { working: number } };
  }[],
  needsYou: Pick<WorldNeedsYou, "byConnection">,
): IslesPublishedCounts {
  const working = new Map(
    hosts.map((host) => [
      host.connection.connectionId,
      host.coverage.status.working,
    ]),
  );
  return {
    working: (id) => working.get(id) ?? 0,
    needs: (id) => {
      const counts = needsYou.byConnection[id];
      return (counts?.asks ?? 0) + (counts?.blocked ?? 0);
    },
  };
}

/** Each island's published figures: the sum over its connections. */
function islandCounts(
  layout: ArchipelagoLayout,
  connections: ReadonlyMap<string, ReadonlySet<string>>,
  published: IslesPublishedCounts,
) {
  const counts = new Map<string, IslesIslandCounts>();
  for (const island of layout.islands) {
    let busy = 0;
    let needs = 0;
    for (const id of connections.get(island.key) ?? []) {
      busy += published.working(id);
      needs += published.needs(id);
    }
    counts.set(island.key, { busy, needs });
  }
  return counts;
}

export function islesScene(input: IslesSceneInput): IslesScene {
  const { office, layout, asking } = input;
  const connections = islandConnections(office);
  const perRuntime = input.grouping?.grouping === "runtime";
  const bridges = islandBridges(layout).map(({ island, from }) =>
    bridgeOf(
      island,
      from,
      connections.get(island) ?? new Set(),
      input.hosts,
      perRuntime,
      reachOf(input.grouping, island, connections.get(island) ?? new Set()),
    ),
  );
  const roomByKey = new Map<string, OfficeRoom>(
    office.rooms.map((room) => [room.key, room]),
  );
  const islandOfPlot = new Map<string, string>();
  const loungeSpots = new Map<string, number>();
  for (const island of layout.islands) {
    let rooms = 0;
    for (const plot of island.plots)
      if (plot.kind !== "civic") {
        islandOfPlot.set(plot.key, island.key);
        rooms++;
      }
    loungeSpots.set(island.key, rooms * LOUNGE_SPOTS_PER_ROOM);
  }
  const shown = input.shown ?? (() => true);
  const deskAgents = new Map<string, OfficeAgent[]>();
  for (const { agent } of office.roster)
    if (agent.deskKey && shown(agent.nodeId)) {
      const list = deskAgents.get(agent.deskKey) ?? [];
      list.push(agent);
      deskAgents.set(agent.deskKey, list);
    }
  const plots = new Map<string, IslesPlotLook>();
  // Each agent's drawn desk: its own pane's, else its tab's first.
  const unitOf = new Map<string, number>();
  for (const [key] of islandOfPlot) {
    const room = roomByKey.get(key);
    if (!room) continue;
    const units = islesDeskUnits(room);
    const firsts = new Map<number, number>();
    units.forEach((unit, index) => {
      if (!firsts.has(unit.desk)) firsts.set(unit.desk, index);
      if (unit.pane?.agentKey) unitOf.set(unit.pane.agentKey, index);
    });
    const unitAgents = units.map(() => [] as OfficeAgent[]);
    room.desks.forEach((desk, index) => {
      for (const agent of deskAgents.get(desk.key) ?? []) {
        if (!unitOf.has(agent.key)) unitOf.set(agent.key, firsts.get(index)!);
        unitAgents[unitOf.get(agent.key)!]!.push(agent);
      }
    });
    const colour = placeColor(input.colors, townRoomColorKey(room));
    plots.set(key, {
      key,
      colour: colour ? TERMINAL_COLOR_HEX[colour] : null,
      grey: room.stale,
      windows: room.desks.map((desk) =>
        windowOf(deskAgents.get(desk.key) ?? [], asking),
      ),
      greyDesks: room.desks.map((desk) => desk.stale),
      units: units.map((unit, index) => ({
        desk: unit.desk,
        light: windowOf(unitAgents[index]!, asking),
        grey: room.desks[unit.desk]!.stale,
        ended:
          unit.pane === null &&
          townDeskEnded(office, room.desks[unit.desk]!.key),
      })),
    });
  }
  // Agents on a presented desk of a drawn room, in roster order.
  type Drawn = {
    agent: OfficeAgent;
    island: string;
    desk: number;
    unit: number;
    seat: number;
  };
  const drawn: Drawn[] = [];
  const seats = new Map<string, number>();
  for (const { agent } of office.roster) {
    const room = roomByKey.get(agent.roomKey);
    const island = islandOfPlot.get(agent.roomKey);
    if (!room || !island || !agent.deskKey || !shown(agent.nodeId)) continue;
    const desk = room.desks.findIndex(({ key }) => key === agent.deskKey);
    const unit = unitOf.get(agent.key);
    if (desk < 0 || unit === undefined) continue;
    const at = `${agent.roomKey}\n${unit}`;
    const seat = seats.get(at) ?? 0;
    seats.set(at, seat + 1);
    drawn.push({ agent, island, desk, unit, seat });
  }
  const placed = placeIslandAgents(
    drawn.map(({ agent, island }) => ({
      key: agent.key,
      island,
      status: agent.semanticStatus,
      asking: asking.has(agent.key),
      outOfFuel: Boolean(agent.usageStop),
      pinnedDesk:
        agent.deskKey !== null && input.pinnedDesks.has(agent.deskKey),
      stale: agent.stale,
      ...(agent.receptionOrder === undefined
        ? {}
        : { receptionOrder: agent.receptionOrder }),
    })),
    {
      held: input.held,
      loungeSpots: (island) => loungeSpots.get(island) ?? 0,
    },
  );
  const receptions = new Map<string, IslesReception>();
  const agents = drawn.map(
    ({ agent, island, desk, unit, seat }): IslesAgent => {
      const shared = placed.byAgent.get(agent.key)!;
      const place = shared;
      if (place.kind === "queue") {
        const reception = receptions.get(island) ?? { queued: 0, overflow: 0 };
        reception.queued++;
        receptions.set(island, reception);
      }
      const urgency = urgencyOf(agent, asking);
      return {
        key: agent.key,
        island,
        plot: agent.roomKey,
        desk,
        unit,
        seat,
        place,
        status: agent.semanticStatus,
        mark:
          urgency ??
          (agent.semanticStatus === "unknown"
            ? "unknown"
            : input.quiet.has(agent.key)
              ? "quiet"
              : null),
        grey: agent.stale,
        actionable: townTargetActionable(office, agent.key),
        viewOnly: agent.viewOnly?.message ?? null,
        look: input.look(agent),
      };
    },
  );
  for (const [island, overflow] of placed.overflow) {
    const reception = receptions.get(island) ?? { queued: 0, overflow: 0 };
    reception.overflow = overflow;
    receptions.set(island, reception);
  }
  // An island greys whole only when every node on it is stale.
  const greyIslands = new Set<string>();
  for (const island of layout.islands) {
    if (!island.group) continue;
    const rooms = island.plots.flatMap((plot) =>
      plot.kind === "civic" ? [] : [roomByKey.get(plot.key)],
    );
    const islandAgents = agents.filter((agent) => agent.island === island.key);
    if (
      rooms.length > 0 &&
      rooms.every((room) => !room || room.stale) &&
      islandAgents.every((agent) => agent.grey)
    )
      greyIslands.add(island.key);
  }
  return {
    bridges,
    plots,
    agents,
    receptions,
    greyIslands,
    loungeSpots,
    counts: islandCounts(layout, connections, input.published),
    harnesses: input.harnesses ?? [],
  };
}

/**
 * What the stage draws from a scene, and what its peek and press read, as
 * one string: the view hands the stage a new scene only when this changes,
 * so the same facts never redraw it and any changed fact always does.
 */
export function islesSceneKey(scene: IslesScene) {
  return JSON.stringify([
    scene.bridges,
    [...scene.plots.values()],
    scene.agents.map((agent) => [
      agent.key,
      agent.island,
      agent.plot,
      agent.desk,
      agent.unit,
      agent.seat,
      agent.place,
      agent.status,
      agent.mark,
      agent.grey,
      agent.actionable,
      agent.viewOnly,
      agent.look,
    ]),
    [...scene.greyIslands],
    [...scene.loungeSpots],
    [...scene.counts],
    scene.harnesses,
    [...(scene.screens ?? [])],
    // A new agent's walk (useIslesArrivals.ts): a scene that differs only
    // in it is a new scene, or the stage never sees the walk (port-66).
    (scene.walks ?? []).map((walk) => [
      walk.key,
      walk.begin,
      walk.end,
      walk.path,
    ]),
  ]);
}
