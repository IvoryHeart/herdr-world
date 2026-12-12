import type { ShipyardState } from "./shipyardStore";
import { shipyardLanes } from "./shipyardStore";
import { shipyardView, type ShipyardView } from "./shipyardModel";

/**
 * The harbour's projects, for every view that shows it (Town's harbour,
 * the World view's piers; world-view design D6): one lane per open project
 * with releases, each with its colour and its own pipeline.
 */

/**
 * The project colours, in lane order: Town's shirt palette (townSprites.ts),
 * so ships and flags read as Town's. Eight lanes at most show, one colour
 * each.
 */
/** @internal */
export const PROJECT_COLORS = [
  "#4f7cc9",
  "#d9644a",
  "#59a86b",
  "#e0b33c",
  "#9b6ad6",
  "#3fa7a3",
  "#d65c8e",
  "#6b7a8f",
] as const;

/** Lane `lane`'s colour. */
export const projectColor = (lane: number) =>
  PROJECT_COLORS[lane % PROJECT_COLORS.length]!;

/** One project's lane: its repository, colour and pipeline. */
export type ShipyardLane = {
  repo: string;
  color: string;
  view: ShipyardView;
};

/**
 * The open projects with releases (#1226), in the catalog's order, and a
 * repository typed in the Releases tab while chosen, each with its colour
 * and its own pipeline read from the shared store (#1148). A project gets a
 * lane once a read of its GitHub releases (kept while a later read fails,
 * then shown out of date) lists at least one published release. One not
 * read yet, with no release, or whose GitHub source is off or signed out
 * gets none: it stays in the Releases tab, which says why.
 */
export function shipyardProjectLanes(
  state: ShipyardState,
  now: number,
): ShipyardLane[] {
  if (!state.catalog) return [];
  const lanes: ShipyardLane[] = [];
  for (const repo of shipyardLanes(state.catalog, state.manual)) {
    const snapshot = state.snapshots[repo];
    if (!snapshot) continue;
    // A lane whose own read failed keeps its last answer, out of date.
    const error = state.error ?? state.laneErrors[repo] ?? null;
    const view = shipyardView({ ...state, repo, snapshot, error }, now);
    if (view.status !== "open" || !view.ships.length) continue;
    lanes.push({ repo, color: projectColor(lanes.length), view });
  }
  return lanes;
}
