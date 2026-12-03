/**
 * The Warehouse yard on the home island (world-view design D6, task 5.1):
 * one truck per open pull request World publishes, standing in its bay's
 * lane in front of the Warehouse, in its repository's colour, grey under
 * World's unknown mark, with World's reason as its words. It reads only the
 * shared warehouse model (places/warehouse/model.ts), the projection Town's
 * yard and floor read, so the two views never disagree.
 *
 * Each lane holds three trucks; more fold into a "+N" the lane's label
 * names, as Town's yard folds into a pile. Every truck, shown or folded, is
 * still listed for the keyboard and screen readers.
 *
 * Pure: positions are a function of the published layout and bays, so two
 * browsers at one revision park the same trucks in the same places.
 */

import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
  type PullRequestBay,
} from "../../../../shared/worldSources";
import {
  townWarehouseName,
  type TownWarehouse,
  type TownWarehouseParcel,
} from "../places/warehouse/model";
import type { ArchipelagoLayout } from "../spatial/islands";
import { ISLES_GROUND } from "./islesPlaces";

/** Trucks a lane shows; more fold into its "+N". */
/** @internal */
export const ISLES_YARD_PER_LANE = 3;
/** The yard: the front of the Warehouse's pad, one lane per bay across it. */
const LANE_PITCH = 0.5;
const SLOT_PITCH = 0.46;
/** The first slot's centre, in front of the building's loading dock. */
const FIRST_SLOT = 0.3;
/** Where the Warehouse's building ends and its yard begins (D6). */
const ISLES_YARD_FRONT = 0.15;
/** The yard's surface: the pad's top. */
export const ISLES_YARD_TOP = ISLES_GROUND + 0.12;

export type IslesTruck = {
  /** The work item's key. */
  key: string;
  /** "owner/repo#12": how a merge on the Shipyard finds it. */
  ref: string;
  repo: string;
  name: string;
  bay: PullRequestBay;
  /** World's reason in words: "ready to merge". */
  why: string;
  /** World's unknown mark: grey. */
  unknown: boolean;
  /** Its repository's colour; grey under the unknown mark. */
  color: string | null;
  /** Its lane (bay) and slot in the lane; null when folded into "+N". */
  lane: number;
  slot: number | null;
  /** Where it parks (world metres), facing the building (-z). */
  x: number;
  z: number;
};

type IslesYardLane = {
  bay: PullRequestBay;
  label: string;
  /** Its lane's centre at the yard's front edge. */
  x: number;
  z: number;
  /** Trucks folded into "+N". */
  more: number;
};

export type IslesYard = {
  /** The warehouse's state: only "open" parks trucks. */
  status: TownWarehouse["status"];
  lanes: IslesYardLane[];
  /** Every open pull request: shown ones first in lane order, then folded. */
  trucks: IslesTruck[];
};

/** "owner/repo#12", or the key when GitHub gave no number. */
const islesTruckRef = (parcel: TownWarehouseParcel) =>
  parcel.number === null ? parcel.key : `${parcel.repo}#${parcel.number}`;

const LAST = Number.MAX_SAFE_INTEGER;

/**
 * A lane's order: oldest pull request first, by when it was opened (then
 * its number). Activity never reorders it, so a truck keeps its slot until
 * its bay changes or one ahead of it leaves (design D6, D10); the floor's
 * newest-first order would move every truck on each push or comment.
 */
const bySlot = (a: TownWarehouseParcel, b: TownWarehouseParcel) =>
  (a.createdAt ?? LAST) - (b.createdAt ?? LAST) ||
  (a.number ?? LAST) - (b.number ?? LAST) ||
  a.key.localeCompare(b.key);

/** The Warehouse yard over `layout`: nothing while the warehouse is closed. */
export function islesYard(
  layout: ArchipelagoLayout,
  warehouse: TownWarehouse,
  repoColor: (repo: string) => string,
): IslesYard {
  const home = layout.islands.find((island) => island.home);
  const plot = home?.plots.find((candidate) => candidate.key === "warehouse");
  if (!home || !plot)
    return { status: warehouse.status, lanes: [], trucks: [] };
  const x0 = home.x + plot.x;
  const z0 = home.z + plot.z;
  const left = x0 - ((PULL_REQUEST_BAYS.length - 1) * LANE_PITCH) / 2;
  const parcels = warehouse.status === "open" ? warehouse.parcels : [];
  const shown: IslesTruck[] = [];
  const folded: IslesTruck[] = [];
  const lanes = PULL_REQUEST_BAYS.map((bay, lane): IslesYardLane => {
    const x = left + lane * LANE_PITCH;
    const inLane = parcels.filter((parcel) => parcel.bay === bay).sort(bySlot);
    inLane.forEach((parcel, n) => {
      const slot = n < ISLES_YARD_PER_LANE ? n : null;
      const truck: IslesTruck = {
        key: parcel.key,
        ref: islesTruckRef(parcel),
        repo: parcel.repo,
        name: townWarehouseName(parcel),
        bay,
        why: parcel.why,
        unknown: parcel.unknown,
        color: parcel.unknown ? null : repoColor(parcel.repo),
        lane,
        slot,
        x,
        z: z0 + ISLES_YARD_FRONT + FIRST_SLOT + (slot ?? 0) * SLOT_PITCH,
      };
      (slot === null ? folded : shown).push(truck);
    });
    return {
      bay,
      label: PULL_REQUEST_BAY_LABELS[bay],
      x,
      z: z0 + ISLES_YARD_FRONT,
      more: Math.max(0, inLane.length - ISLES_YARD_PER_LANE),
    };
  });
  return { status: warehouse.status, lanes, trucks: [...shown, ...folded] };
}

/** A truck's words for its label and the list tree: name, lane and reason. */
export function islesTruckWords(truck: IslesTruck) {
  const lane = PULL_REQUEST_BAY_LABELS[truck.bay];
  const why = truck.unknown ? `${truck.why}, unknown` : truck.why;
  return { name: truck.name, detail: `${lane}: ${why}` };
}
