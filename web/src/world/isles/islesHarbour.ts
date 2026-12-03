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
import type { ArchipelagoLayout, IslandLayout } from "../spatial/islands";
import { ISLES_HARBOUR_ANGLE, shoreWobble } from "./islesPlaces";

/** Piers the quay holds; more projects fold into its "+N". */
/** @internal */
export const ISLES_PIERS = 6;
/** Ships a pier shows; older releases are in the Shipyard's cards. */
export const ISLES_PIER_SHIPS = 3;
/** Planks a slipway hull shows; its label counts the rest. */
export const ISLES_PIER_PLANKS = 8;
/** The quay: from the beach, this far out before its first pier. */
const QUAY_START = 1.2;
/** Piers stand this far apart along the quay, alternately on each side. */
const PIER_PITCH = 1.8;
const QUAY_END = 0.8;
/** A pier's length from the quay. */
export const ISLES_PIER_LENGTH = 2.2;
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
  return home.radius + shoreWobble(home.key)(angle) - ROOT_INSET;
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
  const rows = Math.max(1, Math.ceil(shown.length / 2));
  const root = out(home, angle, r0);
  const end = out(
    home,
    angle,
    r0 + ROOT_INSET + QUAY_START + (rows - 1) * PIER_PITCH + QUAY_END,
  );
  const piers = shown.map((lane, index): IslesPier => {
    const along =
      r0 + ROOT_INSET + QUAY_START + Math.floor(index / 2) * PIER_PITCH;
    const side = index % 2 ? -1 : 1;
    const pierAngle = angle + (side * Math.PI) / 2;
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
  };
}

/** The island-plot grid's pitch and pad: alleys run between pads (spatial/islands.ts). */
const PLOT = 4;

/**
 * A merged truck's drive from its slot to its pier: out of the yard's
 * front, along the alley between plot rows, out along the alley between
 * plot columns past every plot, then down the quay and onto its pier.
 * The alleys keep it clear of every building on the home island.
 */
export function islesTruckRoute(
  layout: ArchipelagoLayout,
  harbour: IslesHarbour,
  from: Point,
  pier: IslesPier,
): Point[] {
  const home = layout.islands.find((island) => island.home)!;
  // The alley in front of the yard's row, and the one beside its column,
  // on the harbour's side.
  const rowZ = home.z + (Math.round((from.z - home.z) / PLOT) + 0.5) * PLOT;
  const toward = Math.cos(harbour.angle) >= 0 ? 1 : -1;
  const columnX =
    home.x + (Math.round((from.x - home.x) / PLOT) + 0.5 * toward) * PLOT;
  // Past the farthest plot along that column.
  const beyond = Math.max(
    ...home.plots.map((plot) => Math.abs(plot.z) + PLOT / 2),
  );
  const exitZ =
    home.z + Math.sign(Math.sin(harbour.angle) || 1) * (beyond + 0.4);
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
