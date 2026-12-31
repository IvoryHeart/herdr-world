/**
 * How the one search box finds and goes to things over the view it is opened
 * in: the finds as it is typed, and what it opens on (worldCommandBox.tsx
 * makes the rows). Over a map (Town, the World view) the camera follows the
 * highlight, and choosing selects the thing and closes the list, so the
 * selection's keys work at once (spatial/play/playSearch.ts).
 */

import type { ActionGroupDefinition } from "../components/CommandCombobox";
import { currentFoundationWorld } from "./foundationWorld";
import { playSearch } from "./spatial/play/playSearch";
import { terminalColor, type TerminalColors } from "./terminalColor";
import {
  spatialFinderExtra,
  townSectionResult,
  townSectionResultChosen,
} from "./town/townSectionSearch";
import { townSectionsNow, townSectionsShown } from "./town/townSections";
import { sharedAsksStore } from "./worldAsks";
import {
  type WorldFindHandlers,
  worldFindGroup,
  worldLeafColorTarget,
  worldOpeningGroups,
  worldSelectionGroup,
} from "./worldCommandBox";
import { finderKeepsList, worldFinder } from "./worldFinder";
import type { WorldObject, WorldObjectNode } from "./worldObject";
import type { WorldSearchResult } from "./worldSearch";
import type { WorldView } from "./worldViewRouting";

export function worldFinderBox({
  view,
  spatial,
  lights,
  mobile,
  hostIds,
  terminalColors,
  openFound,
  showNode,
}: {
  view: WorldView;
  /** A map: Town or the World view. */
  spatial: boolean;
  /** The view lights finds as they are typed (the maps and Board). */
  lights: boolean;
  mobile: boolean;
  /** The hosts the Hosts filter shows; null for all. */
  hostIds: Parameters<typeof currentFoundationWorld>[0];
  terminalColors: TerminalColors;
  openFound(node: WorldObjectNode): unknown;
  /** The view's own select for a node, where it has one. */
  showNode?: (nodeId: string) => void;
}) {
  const chosenAgain = (result: WorldSearchResult) => {
    const running = worldFinder.get();
    return running?.view === view && running.chosen?.result.id === result.id;
  };
  const shows = (nodeId: string) =>
    currentFoundationWorld(hostIds).shown.nodeById.has(nodeId);
  /** The map, when it can select the result itself. */
  const map = (result: WorldSearchResult) => {
    const finder = spatial ? playSearch.get() : null;
    return finder?.takes(result) ? finder : null;
  };
  // A find reads the World current when it runs: every connected host's
  // (searched whatever Hosts shows) and the hosts Hosts shows.
  const handlers = (
    fullWorld: WorldObject,
    search: string,
  ): WorldFindHandlers => {
    // The per-host buildings' sections the Hosts filter shows (2.7).
    const sections = townSectionsShown(townSectionsNow(), hostIds);
    return {
      open: (node) => void openFound(node),
      opensHere: view !== "spaces",
      ...(showNode
        ? {
            go: {
              shows: (node) => shows(node.id),
              look: (result) => map(result)?.look(result),
              // A map selects at once. Where it can't (a building, an empty
              // table) and on Board the first choice keeps the list open;
              // choosing the same find again closes it and opens its
              // Inspector. Desk has no map and opens at once. A phone's
              // list covers its map, so there the first choice closes it
              // (worldFinder.ts).
              stays: finderKeepsList(lights, mobile)
                ? (result) =>
                    !map(result) &&
                    !townSectionResult(result) &&
                    !(chosenAgain(result) && shows(result.nodeId))
                : undefined,
              run: (result) => {
                const finder = map(result);
                if (finder) return finder.choose(result);
                // A section's result opens its building on that host.
                if (townSectionResultChosen(result, sections)) return;
                const again = chosenAgain(result);
                if (lights) worldFinder.choose(view, search, result);
                // Town flies to it on its map (useTownSearch), Board pans
                // to its card (useBoardSearch), and each selects it when it
                // is chosen again, as `/` did; Desk selects it at once. A
                // landmark has no node to select.
                if ((!lights || again) && shows(result.nodeId))
                  showNode(result.nodeId);
              },
            },
          }
        : {}),
      ...(view === "spaces" ? {} : { opensNote: "Opens its window here" }),
      ...(spatial ? { extra: spatialFinderExtra(sections) } : {}),
      colorOf: (leaf) =>
        terminalColor(terminalColors, worldLeafColorTarget(fullWorld, leaf)),
    };
  };
  return {
    find(search: string, from: number) {
      const { full } = currentFoundationWorld(hostIds);
      return worldFindGroup(full, search, handlers(full, search), from);
    },
    /** What the selection can do; before anything is typed, whom to go to. */
    opening(search: string): ActionGroupDefinition[] {
      const { full, shown } = currentFoundationWorld(hostIds);
      const selected = worldSelectionGroup(
        spatial ? (playSearch.get()?.selected() ?? null) : null,
      );
      return [
        ...(search.trim()
          ? []
          : worldOpeningGroups(
              shown,
              sharedAsksStore().get(),
              handlers(full, ""),
            )),
        ...(selected ? [selected] : []),
      ];
    },
  };
}
