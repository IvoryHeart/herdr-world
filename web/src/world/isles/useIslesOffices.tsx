import { useCallback, useEffect, useRef } from "react";
import type {
  ArchipelagoLayout,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";
import { ISLES_CAMPUS_WALL, islesCampusSpot } from "./islesCampus";
import type { IslesPlotLook } from "./islesModel";
import { islesOfficeDrawing } from "./islesOffice";
import { ISLES_GROUND, islesOfficePlan } from "./islesPlaces";
import type {
  IslesCampusPlace,
  IslesInPlaceController,
} from "./islesPlaceController";

/** What the World view knows of its rooms: their looks, stale islands, names. */
export type IslesRooms = {
  looks: ReadonlyMap<string, IslesPlotLook>;
  grey: ReadonlySet<string>;
  /** A room's name as every view shows it. */
  name(room: string): string;
};

/**
 * A room opened in place (world-view design D7): its floor of desks in
 * Town's rows, its name on the back wall. Its agents, screens and plates
 * are the World view's own, standing where the floor puts them
 * (spatial/play/shownAt.ts), so they peek, open and carry as anywhere.
 *
 * @internal Exported for its tests.
 */
export function islesOfficePlace(
  island: IslandLayout,
  plot: IslandPlot,
  look: IslesPlotLook | undefined,
  grey: boolean,
  name: string,
): IslesCampusPlace {
  const campus = islesOfficeDrawing(island, plot, look, grey);
  const { w, d, floor } = islesOfficePlan(plot);
  const labels = [
    {
      id: "name",
      look: "office-name",
      rect: {
        ...islesCampusSpot(campus.opening)(0, -floor.d / 2),
        y: ISLES_GROUND + ISLES_CAMPUS_WALL + 0.55,
        w: Math.min(4.6, floor.w),
        h: 0.6,
        facing: true as const,
      },
      content: <span className="isles-office-name">{name}</span>,
    },
  ];
  return {
    key: plot.key,
    name,
    hasUpper: false,
    steps: () => [],
    controls: () => [],
    labels: () => labels,
    campus,
    ground: () => ({ x: 0, z: GATE / 2, w, d: d + GATE }),
  };
}

/** Framed before an office's gate, in metres: its + New stands there. */
const GATE = 1.7;

/** Finds a room in the layout: its plot, on its island. */
function roomOf(layout: ArchipelagoLayout, key: string) {
  for (const island of layout.islands) {
    const plot = island.plots.find(
      (one) => one.key === key && one.kind !== "civic",
    );
    if (plot) return { island, plot };
  }
  return null;
}

/**
 * Opens rooms in place: the returned function opens the one with `key`,
 * false when there is no such room. A room opened stays described while the
 * view lasts, so it changes with World as it stands open, and one that is
 * closed in World closes here.
 */
export function useIslesOffices(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  rooms: IslesRooms | undefined,
) {
  const opened = useRef(new Set<string>());
  const describe = useCallback(
    (key: string) => {
      const at = rooms && roomOf(layout, key);
      if (!at) return false;
      controller.define(
        islesOfficePlace(
          at.island,
          at.plot,
          rooms.looks.get(key),
          rooms.grey.has(at.island.key),
          rooms.name(key),
        ),
      );
      return true;
    },
    [controller, layout, rooms],
  );
  useEffect(() => {
    for (const key of opened.current)
      if (!describe(key)) {
        opened.current.delete(key);
        controller.forget(key);
      }
  }, [controller, describe]);
  return useCallback(
    (key: string) => {
      if (!describe(key)) return false;
      opened.current.add(key);
      return controller.enter(key, { from: "building" });
    },
    [controller, describe],
  );
}
