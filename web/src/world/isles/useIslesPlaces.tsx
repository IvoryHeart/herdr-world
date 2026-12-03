import { useCallback, useMemo } from "react";
import { noteAgentStarted } from "../agentStarts";
import { useMediaQuery } from "../deskMediaQuery";
import { openMemoryLibrary } from "../memory/memoryEvents";
import { openNeedsYou } from "../needsYou";
import { useApartmentCounts } from "../places/apartments/useApartmentBlocks";
import { useApartmentsInPlace } from "../places/apartments/useApartmentsInPlace";
import type { TownWarehouse } from "../places/warehouse/model";
import { useWarehouseInPlace } from "../places/warehouse/useWarehouseInPlace";
import { clock } from "../../clock";
import type { WorldSourcesSnapshot } from "../../../../shared/worldSources";
import type { ArchipelagoLayout } from "../spatial/islands";
import { IN_PLACE_PHONE } from "../spatial/InPlaceChrome";
import { useTownUsage } from "../spatial/TownUsageLens";
import type { WorldObject } from "../worldObject";
import {
  ISLES_APARTMENTS_WIDE,
  islesApartmentsFlatsAsked,
  islesApartmentsPlace,
} from "./islesApartments";
import { civicBuilding } from "./islesGeometry";
import { islesWarehouseFit, islesWarehousePlace } from "./islesWarehouse";
import type { IslesInPlaceController } from "./islesPlaceController";
import { useIslesInPlaceController, useIslesPlace } from "./IslesInPlace";
import type { IslesStageHandle } from "./islesStage";

/** Where a civic place's building stands: its floor's centre and size. */
function civicSpot(layout: ArchipelagoLayout, key: string) {
  const home = layout.islands.find((island) => island.home);
  const plot = home?.plots.find((one) => one.key === key);
  if (!home || !plot) return null;
  const building = civicBuilding(key);
  return {
    at: {
      x: home.x + plot.x,
      y: building.y,
      z: home.z + plot.z + building.dz,
    },
    building: { w: building.w, h: building.h, d: building.d },
  };
}

/** Apartments opened in place in the World view (task 6.2). */
function useIslesApartments(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  world: WorldObject,
  phone: boolean,
) {
  const spot = useMemo(() => civicSpot(layout, "apartments"), [layout]);
  const flats = useMemo(
    () =>
      islesApartmentsFlatsAsked(spot?.building ?? { w: 2.8, h: 2.2, d: 2.8 }),
    [spot],
  );
  const shared = useApartmentsInPlace({
    driver: controller,
    world,
    counts: useApartmentCounts(),
    wide: phone ? 1 : ISLES_APARTMENTS_WIDE,
    flats,
    phone,
    // A resumed resident is handed on at once: its desk's arrival shows it.
    onResumed: (_resident, started) =>
      noteAgentStarted({ ...started, from: "elsewhere" }),
  });
  const place = useMemo(
    () => (spot ? islesApartmentsPlace(shared, spot.at, spot.building) : null),
    [shared, spot],
  );
  useIslesPlace(controller, place);
}

/** The Warehouse opened in place in the World view (task 6.2). */
function useIslesWarehouse(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  delivery: { sources: WorldSourcesSnapshot; warehouse: TownWarehouse },
  phone: boolean,
) {
  const spot = useMemo(() => civicSpot(layout, "warehouse"), [layout]);
  const building = spot?.building ?? civicBuilding("warehouse");
  const fit = useMemo(
    () => islesWarehouseFit(building, phone),
    [building.w, building.h, building.d, phone],
  );
  const { place: shared, choose } = useWarehouseInPlace({
    driver: controller,
    snapshot: delivery.sources,
    office: delivery.warehouse,
    now: clock.now(),
    phone,
    fit,
  });
  const place = useMemo(
    () =>
      spot && shared
        ? islesWarehousePlace(shared, spot.at, spot.building, phone)
        : null,
    [shared, spot, phone],
  );
  useIslesPlace(controller, place);
  return place ? choose : null;
}

/**
 * The World view's places (world-view design D6, D7; tasks 6.1, 6.2): those
 * adopted open in place, the rest open what Town opens (the Library, the
 * Post office's Needs you and the Observatory's Usage; the Warehouse opens
 * in place once GitHub has answered). Returns the opener
 * by plot key (false: nothing to open), the controller and the Usage
 * window while open.
 */
export function useIslesPlaces(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
  world: WorldObject,
  delivery: { sources: WorldSourcesSnapshot; warehouse: TownWarehouse },
) {
  const controller = useIslesInPlaceController(stage);
  const phone = useMediaQuery(IN_PLACE_PHONE);
  useIslesApartments(controller, layout, world, phone);
  const warehouse = useIslesWarehouse(controller, layout, delivery, phone);
  const usage = useTownUsage(world);
  const open = useCallback(
    (plot: string) => {
      switch (plot) {
        case "apartments":
          return controller.enter("apartments", { from: "building" });
        case "warehouse":
          if (!warehouse) return false;
          warehouse(null);
          return controller.enter("warehouse", { from: "building" });
        case "library":
          openMemoryLibrary();
          return true;
        case "post-office":
          openNeedsYou(undefined, { window: true });
          return true;
        case "observatory":
          usage.open("budget");
          return true;
        default:
          return false;
      }
    },
    [controller, usage.open, warehouse],
  );
  return { controller, open, openUsage: usage.open, usageLens: usage.lens };
}
