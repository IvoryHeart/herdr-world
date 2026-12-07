/**
 * The home island's harbour (world-view design D7, task 5.2): a quay runs
 * out from the home beach, and each project the Shipyard projection lists
 * (shipyard/shipyardLanes.ts, the lanes Town's harbour shows) has a pier off
 * it: a lighthouse at its head for main's checks, a ship at a berth for
 * each published release, and a slipway hull at its root whose planks are
 * the merged pull requests waiting to ship.
 *
 * The quay leaves the beach on the gate's clockwise side, halfway between
 * two first-ring bridge directions, so no bridge, gate, reception or bench
 * stands on it: the beach keeps its landing clear (islesPlaces.ts) and the
 * sea there is clear of every other island (islesHarbour.test.ts).
 *
 * Pure: a function of the published layout and the Shipyard lanes, so two
 * browsers at one revision draw the same harbour.
 */

import {
  shipyardChecks,
  shipyardWaitingLabel,
  type ShipyardBeacon,
} from "../shipyard/shipyardModel";
import type { ShipyardLane } from "../shipyard/shipyardLanes";
import {
  type ArchipelagoLayout,
  ISLES_HOME_STREETS,
  type IslandLayout,
  plotRect,
} from "../spatial/islands";
import { ISLES_HARBOUR_ANGLE, shoreWobble } from "./islesPlaces";

/** Piers the quay holds; more projects fold into its "+N". */
/** @internal */
export const ISLES_PIERS = 6;
/** Ships a pier shows; older releases are in the Shipyard's cards. */
export const ISLES_PIER_SHIPS = 3;
/** Planks a slipway hull shows; its label counts the rest. */
export const ISLES_PIER_PLANKS = 8;
/** The side of the quay every pier leaves from (+1: a quarter turn on). */
const ISLES_PIER_SIDE = 1;
/** The quay: from the beach, this far out before its first pier. */
const QUAY_START = 1.2;
/**
 * Piers stand this far apart along the quay, all off one side, parallel, as
 * the prototype's harbour lays its piers side by side, wide enough that a
 * walked pier's boats stand clear of the next pier.
 */
const PIER_PITCH = 2.2;
const QUAY_END = 0.8;
/** A pier's length from the quay. */
export const ISLES_PIER_LENGTH = 4.6;
/** The quay's root: this far inside the shore, on the beach band. */
const ROOT_INSET = 0.6;

type Point = { x: number; z: number };

export type IslesPier = {
  repo: string;
  color: string;
  /** Its place on the quay, from the beach. */
  index: number;
  /** Where it joins the quay, and its head over the sea. */
  root: Point;
  head: Point;
  /** Its direction from the quay (radians, as Math.atan2(z, x)). */
  angle: number;
  beacon: ShipyardBeacon;
  /** Releases at its berths, newest first (at most ISLES_PIER_SHIPS). */
  ships: { id: number; tag: string }[];
  /** Merged pull requests waiting to ship, drawn as planks. */
  planks: number;
  /** "owner/repo#12" for each waiting pull request, for arriving trucks. */
  waiting: string[];
  name: string;
  detail: string;
};

export type IslesHarbour = {
  /** The quay, from its root on the beach to its end over the sea. */
  root: Point;
  end: Point;
  angle: number;
  piers: IslesPier[];
  /** Projects past ISLES_PIERS, in the quay's "+N". */
  more: number;
  /** Merged pull requests waiting to ship, across every project. */
  waiting: number;
};

/** "widgets" for "example-org/widgets". */
const shortName = (repo: string) => repo.slice(repo.indexOf("/") + 1);

/** A point `along` metres out from the home island's centre at `angle`. */
const out = (home: IslandLayout, angle: number, along: number): Point => ({
  x: home.x + Math.cos(angle) * along,
  z: home.z + Math.sin(angle) * along,
});

/** The quay's root on the home beach. */
function quayRoot(home: IslandLayout) {
  const angle = ISLES_HARBOUR_ANGLE;
  return home.radius + shoreWobble(home)(angle) - ROOT_INSET;
}

/** A pier's words: its project, main's checks naming failing runs, and its waiting changes. */
function pierWords(lane: ShipyardLane, beacon: ShipyardBeacon) {
  if (lane.view.status !== "open")
    return { name: shortName(lane.repo), detail: "" };
  const view = lane.view;
  const failing = shipyardChecks(view)
    .filter((check) => check.tone === "fail")
    .map((check) => check.run.name);
  const checks =
    beacon === "fail" && failing.length
      ? `main failing: ${failing.join(", ")}`
      : view.main.words;
  const waiting = shipyardWaitingLabel(view).line;
  return {
    name: shortName(lane.repo),
    detail: [checks, waiting].join(" · "),
  };
}

/** The harbour over `layout` for the Shipyard's `lanes`; null without a home island. */
export function islesHarbour(
  layout: ArchipelagoLayout,
  lanes: readonly ShipyardLane[],
): IslesHarbour | null {
  const home = layout.islands.find((island) => island.home);
  if (!home) return null;
  const angle = ISLES_HARBOUR_ANGLE;
  const r0 = quayRoot(home);
  const shown = lanes.slice(0, ISLES_PIERS);
  const rows = Math.max(1, shown.length);
  const root = out(home, angle, r0);
  const end = out(
    home,
    angle,
    r0 + ROOT_INSET + QUAY_START + (rows - 1) * PIER_PITCH + QUAY_END,
  );
  const piers = shown.map((lane, index): IslesPier => {
    const along = r0 + ROOT_INSET + QUAY_START + index * PIER_PITCH;
    const pierAngle = angle + ISLES_PIER_SIDE * (Math.PI / 2);
    const at = out(home, angle, along);
    const head = {
      x: at.x + Math.cos(pierAngle) * ISLES_PIER_LENGTH,
      z: at.z + Math.sin(pierAngle) * ISLES_PIER_LENGTH,
    };
    const view = lane.view.status === "open" ? lane.view : null;
    const beacon = view ? view.main.beacon : "unknown";
    const waiting = view
      ? view.cargo.pullRequests.map((pull) => `${lane.repo}#${pull.number}`)
      : [];
    return {
      repo: lane.repo,
      color: lane.color,
      index,
      root: at,
      head,
      angle: pierAngle,
      beacon,
      ships: view
        ? view.ships
            .slice(0, ISLES_PIER_SHIPS)
            .map((ship) => ({ id: ship.release.id, tag: ship.release.tag }))
        : [],
      planks: Math.min(ISLES_PIER_PLANKS, waiting.length),
      waiting,
      ...pierWords(lane, beacon),
    };
  });
  return {
    root,
    end,
    angle,
    piers,
    more: Math.max(0, lanes.length - ISLES_PIERS),
    waiting: lanes.reduce(
      (sum, lane) =>
        sum +
        (lane.view.status === "open" ? lane.view.cargo.pullRequests.length : 0),
      0,
    ),
  };
}

/**
 * A merged truck's drive from its slot to its pier: out of the yard down
 * its apron to the home town's avenue (spatial/islands.ts
 * `ISLES_HOME_STREETS`), along it to the town's edge on the harbour's
 * side, out past every plot, then down the quay and onto its pier. The
 * streets keep it clear of every building on the home island.
 */
export function islesTruckRoute(
  layout: ArchipelagoLayout,
  harbour: IslesHarbour,
  from: Point,
  pier: IslesPier,
): Point[] {
  const home = layout.islands.find((island) => island.home)!;
  const [avenue] = ISLES_HOME_STREETS;
  const rowZ = home.z + avenue![1];
  const toward = Math.cos(harbour.angle) >= 0 ? 1 : -1;
  const columnX = home.x + toward * Math.max(avenue![0], avenue![2]);
  // Past the farthest plot on the harbour's side.
  const side = Math.sign(Math.sin(harbour.angle) || 1);
  const beyond = Math.max(
    ...home.plots.map((plot) => side * plotRect(plot)[side > 0 ? "z1" : "z0"]),
  );
  const exitZ = home.z + side * (beyond + 0.4);
  return [
    from,
    { x: from.x, z: rowZ },
    { x: columnX, z: rowZ },
    { x: columnX, z: exitZ },
    harbour.root,
    pier.root,
    {
      x: (pier.root.x + pier.head.x) / 2,
      z: (pier.root.z + pier.head.z) / 2,
    },
  ];
}
