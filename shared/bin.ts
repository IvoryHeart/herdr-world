/**
 * The agent bin and Town's bus. An agent put in the bin is held: nothing is
 * closed. The bus lives at Apartments. Once someone waits for it, it sets off
 * `BIN_BUS_BOARDING_MS` later (never before it is back from a trip), everyone
 * waiting boards, and it drives the route out past their stops and back at
 * `BIN_BUS_SPEED_KMH`: its trip's length is `binBusTripMs`, so the countdown
 * is when the bus is back at Apartments. The route is one shared measure for
 * the whole trip: the first Town to see exactly those waiting measures the
 * bus's way past all their stops on its roads (world.bin.route), and every
 * view times and draws the bus by that one distance. When the trip ends World records one
 * durable close intent per rider, which the effect runner dispatches under
 * its recovery rules. Until the trip ends, Put back takes an agent out
 * again, even one Town shows aboard, and the bus can be stopped where it is
 * so nothing closes until it is let go. Holding and the trip are reversible
 * staging in the service's memory: a reload keeps them and a service restart
 * drops them without closing anything.
 */

/** The bus's speed along the route, in km/h (36 km/h is 10 m a second). */
export const BIN_BUS_SPEED_KMH = 36;
/** It sets off this long after the first agent starts waiting for it. */
export const BIN_BUS_BOARDING_MS = 60_000;
/** It waits about this long at each stop where someone boards. */
export const BIN_BUS_DWELL_MS = 10_000;
/** Pulling away from a stand and pulling in at the next, per leg of the drive. */
const BIN_BUS_PULL_MS = 2_500;
/**
 * Turning round where it must go back the way it came, and back at
 * Apartments its doors opening and its riders stepping off and walking in.
 */
const BIN_BUS_ARRIVE_MS = 10_000;
/**
 * The next trip's route, Apartments past every waiting agent's stop and
 * back, in metres, until a Town has measured it on its roads
 * (world.bin.route).
 */
export const BIN_BUS_ROUTE_M = 500;
/** The longest route a Town may report, in metres. */
export const BIN_BUS_ROUTE_MAX_M = 50_000;

/**
 * How long the bus's trip lasts, in ms: the route at its speed, a pull away
 * and a pull in for each leg (Apartments to each stop, and back), its wait
 * at each stop, and its riders stepping off at Apartments. The service
 * times the trip by it; Town fits the bus's drive into it.
 */
export function binBusTripMs(route_m: number, stops: number): number {
  const legs = Math.max(1, stops + 1);
  return (
    Math.round((route_m / (BIN_BUS_SPEED_KMH / 3.6)) * 1000) +
    legs * BIN_BUS_PULL_MS +
    Math.max(0, stops) * BIN_BUS_DWELL_MS +
    BIN_BUS_ARRIVE_MS
  );
}

/**
 * Who a route was measured for: the waiting agents' IDs, sorted, one a
 * line. A measure stands only while exactly these agents wait.
 */
export function binRiderKey(ids: readonly string[]): string {
  return [...new Set(ids)].sort().join("\n");
}

/** The view an agent was put in the bin from (reported back with its outcome). */
export type BinView = "board" | "town" | "desk" | "world" | "other";

/** The pane to close, qualified by connection and runtime generation. */
export type BinTarget = {
  connection_id: string;
  connection_generation: number;
  workspace_id: string;
  tab_id: string;
  pane_id: string;
  terminal_id: string;
  /** A herdr-core terminal: closing it is a native kill (M7). */
  runtime?: "herdr-core";
  /**
   * Every terminal that ends with it, as the person confirmed them (core
   * ends a program's children with it). The close refuses if more would.
   */
  confirmation?: BinCoreConfirmation;
};

export type BinCoreConfirmation = {
  core_id: string;
  terminals: Array<{
    address: string;
    pid: number | null;
    /** The program's print: a kept replacement is not what was confirmed. */
    occupant?: string | null;
    remote?: boolean;
  }>;
};

/** The corners of a Town building, where its streets meet its side roads. */
export const BIN_STOP_CORNERS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;

/**
 * The bus stop an agent was dropped on in Town, so it waits there: the stop
 * at one corner of a building. A stop's place on the map moves whenever
 * Town grows or another browser lays it out differently, but a building's
 * corner keeps its stop, so every Town finds it in its own layout. Where
 * that building has no stop at that corner (it is gone, or this browser
 * groups buildings differently), the agent waits at the stop nearest its
 * room, as one put in the bin any other way does.
 */
export type BinStop = {
  /** The building's key in Town. */
  building: string;
  corner: (typeof BIN_STOP_CORNERS)[number];
};

/**
 * An entry's drop stop field, when the stop is well formed; otherwise none,
 * and the agent waits at the stop nearest its room. It only places the agent
 * in Town, so a malformed one is dropped rather than refusing the bin. The
 * service checks what Town sends, and the browser what the service replies,
 * with this one rule.
 */
export function binStopField(value: unknown): { stop?: BinStop } {
  if (!value || typeof value !== "object") return {};
  const { building, corner } = value as Record<string, unknown>;
  if (
    typeof building !== "string" ||
    !building ||
    building.length > 512 ||
    !BIN_STOP_CORNERS.includes(corner as BinStop["corner"])
  )
    return {};
  return { stop: { building, corner: corner as BinStop["corner"] } };
}

/**
 * Who put an agent in the bin: the browser World saw ask, as the service
 * names it from its own socket (never from what the page says). `client`
 * is the page's number in this service run ("c7"), `device` what its
 * browser reports itself as ("Android phone, Chrome").
 */
export type BinActor = { client: string; device: string };

const ACTOR_TEXT = 100;

/**
 * An entry's actor field, when it is well formed; otherwise none (an older
 * service, or a page's own state). The service and the browser read it with
 * this one rule.
 */
/** The room an agent was in, as World named it when it went in the bin. */
export function binRoomField(value: unknown): { room?: string } {
  return typeof value === "string" && value && value.length <= 120
    ? { room: value }
    : {};
}

export function binActorField(value: unknown): { by?: BinActor } {
  if (!value || typeof value !== "object") return {};
  const { client, device } = value as Record<string, unknown>;
  if (
    typeof client !== "string" ||
    typeof device !== "string" ||
    !client ||
    !device ||
    client.length > ACTOR_TEXT ||
    device.length > ACTOR_TEXT
  )
    return {};
  return { by: { client, device } };
}

/** "Android phone, Chrome (c7)": how the bin, its windows and History name who did it. */
export function binActorLabel(by: BinActor) {
  // Its kind of device and browser; the page's number in the service run
  // stays in the record but tells a reader nothing (port-71, X34).
  return by.device;
}

export type BinEntry = BinTarget & {
  id: string;
  /** The agent's name, for the bin, the bus and the receipt. */
  label: string;
  view: BinView;
  /**
   * The bus out on its trip takes it: it closes when the trip ends, unless it
   * is put back first. Town shows it boarding as the bus halts at its stop.
   */
  riding: boolean;
  /** Its tab is pinned: the close never takes the tab's last pane. */
  preserve_tab: boolean;
  /** The bus stop it was dropped on in Town; absent: the stop nearest its room. */
  stop?: BinStop;
  /** Who put it in the bin. */
  by?: BinActor;
  /** The room it was in, as World named it then (owner try 6, item 16). */
  room?: string;
};

export type BinOutcome = {
  id: string;
  label: string;
  view: BinView;
  /**
   * closed: Herdr closed it. gone: it had already closed, moved or its host
   * restarted, so nothing was sent. refused: World or Herdr refused the close.
   * uncertain: the close may have happened; World will not resend it.
   */
  result: "closed" | "gone" | "refused" | "uncertain";
  /** Its tab or workspace closed with it (it was the last pane). */
  closed_tab: boolean;
  detail?: string;
  /** Who put it in the bin. */
  by?: BinActor;
  /** The room it was in, and when it left the bin (wall clock, ms). */
  room?: string;
  at?: number;
};

/** The bus, as it stood when the state was read. */
export type BinBus = {
  /** Its speed along the route, in km/h. */
  speed_kmh: number;
  /**
   * The bus on the map: its route past every rider's stop and back, in
   * metres (0 at home). Every Town draws its drive to this distance.
   */
  route_m: number;
  /** Its trip's length (binBusTripMs), or 0 while it is at home. */
  trip_ms: number;
  /** How long the bus has been out on its trip, or null when none is out. */
  elapsed_ms: number | null;
  /** The bus out on its trip was stopped: it stands, and nothing closes, until it goes. */
  stopped: boolean;
  /** The trip on the map, counted from 1 in this service run, or null. */
  trip: number | null;
  /**
   * Until the next bus sets off for those waiting, or null when nobody waits
   * for one or the bus out is stopped.
   */
  next_ms: number | null;
  /** The next bus's route and trip, for those waiting now (0 with nobody). */
  next_route_m: number;
  next_trip_ms: number;
  /**
   * A Town has measured the next route for exactly those waiting now; until
   * then it is `BIN_BUS_ROUTE_M` and every waiting agent counts as a stop.
   */
  next_measured: boolean;
};

export type BinState = {
  /**
   * The service run. A restart starts revisions and IDs again, so a browser
   * takes a new run's state whatever its revision, and no stale ID can name
   * an agent added after the restart.
   */
  epoch: string;
  revision: number;
  /** Agents held in the bin, waiting at a stop or riding the bus. */
  entries: BinEntry[];
  /** Agents whose bus has left and whose close is being carried out. */
  closing: BinEntry[];
  /** The most recent results, newest last, so every open World can show them. */
  outcomes: BinOutcome[];
  bus: BinBus;
};

export const EMPTY_BIN: BinState = {
  epoch: "",
  revision: 0,
  entries: [],
  closing: [],
  outcomes: [],
  bus: {
    speed_kmh: BIN_BUS_SPEED_KMH,
    route_m: 0,
    trip_ms: 0,
    elapsed_ms: null,
    stopped: false,
    trip: null,
    next_ms: null,
    next_route_m: 0,
    next_trip_ms: 0,
    next_measured: false,
  },
};

/**
 * The pinned-tab rule: closing `target` would leave its tab without a pane
 * that is not itself held in the bin. `tabPanes` are every pane of its tab.
 */
export function binEmptiesTab(
  target: Pick<BinTarget, "pane_id">,
  tabPanes: readonly { pane_id: string }[],
  held: (paneId: string) => boolean,
): boolean {
  return !tabPanes.some(
    (pane) => pane.pane_id !== target.pane_id && !held(pane.pane_id),
  );
}
