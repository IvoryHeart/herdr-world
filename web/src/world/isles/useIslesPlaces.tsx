import { useCallback, useMemo, useRef } from "react";
import { noteAgentStarted } from "../agentStarts";
import { useMediaQuery } from "../deskMediaQuery";
import { libraryAvailable } from "../memory/memoryTargets";
import { useApartmentCounts } from "../places/apartments/useApartmentBlocks";
import { useApartmentsInPlace } from "../places/apartments/useApartmentsInPlace";
import type { TownWarehouse } from "../places/warehouse/model";
import { useWarehouseInPlace } from "../places/warehouse/useWarehouseInPlace";
import { useShipyardInPlace } from "../places/shipyard/useShipyardInPlace";
import type { ShipyardLane } from "../shipyard/shipyardLanes";
import { shipyardView } from "../shipyard/shipyardModel";
import { useShipyard } from "../shipyard/shipyardStore";
import type { WorldSourcesSnapshot } from "../../../../shared/worldSources";
import type { ArchipelagoLayout } from "../spatial/islands";
import { IN_PLACE_PHONE } from "../spatial/InPlaceChrome";
import type { WorldObject } from "../worldObject";
import {
  ISLES_APARTMENTS_WIDE,
  islesApartmentsFlatsAsked,
  islesApartmentsPlace,
} from "./islesApartments";
import { civicBuilding, islesCivicSpot } from "./islesGeometry";
import {
  useIslesLibrary,
  useIslesObservatory,
  useIslesPost,
  useIslesUniversity,
} from "./useIslesCivic";
import type { IslesHarbour } from "./islesHarbour";
import { ISLES_SHIPYARD_HOLD, islesShipyardPlace } from "./islesShipyard";
import { islesWarehouseFit, islesWarehousePlace } from "./islesWarehouse";
import { type IslesRooms, useIslesOffices } from "./useIslesOffices";
import type { IslesInPlaceController } from "./islesPlaceController";
import { useIslesInPlaceController, useIslesPlace } from "./IslesInPlace";
import type { IslesStageHandle } from "./islesStage";

/**
 * The time a place's words read ("2m ago"): the view's clock, to the minute,
 * so a place's description holds between the view's ticks and redrawing it
 * never loops.
 */
const toMinute = (now: number) => Math.floor(now / 60_000) * 60_000;

/** Apartments opened in place in the World view (task 6.2). */
function useIslesApartments(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  world: WorldObject,
  phone: boolean,
) {
  const spot = useMemo(() => islesCivicSpot(layout, "apartments"), [layout]);
  const flats = useMemo(() => islesApartmentsFlatsAsked(), []);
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
    () =>
      spot
        ? islesApartmentsPlace(shared, spot.at, spot.building, spot.dz, phone)
        : null,
    [shared, spot, phone],
  );
  useIslesPlace(controller, place);
}

/** The Warehouse opened in place in the World view (task 6.2). */
function useIslesWarehouse(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  delivery: { sources: WorldSourcesSnapshot; warehouse: TownWarehouse },
  phone: boolean,
  now: number,
) {
  const spot = useMemo(() => islesCivicSpot(layout, "warehouse"), [layout]);
  const building = spot?.building ?? civicBuilding("warehouse");
  const fit = useMemo(
    () => islesWarehouseFit(building, phone),
    [building.w, building.h, building.d, phone],
  );
  const { place: shared, choose } = useWarehouseInPlace({
    driver: controller,
    snapshot: delivery.sources,
    office: delivery.warehouse,
    now,
    phone,
    fit,
  });
  const place = useMemo(
    () =>
      spot && shared
        ? islesWarehousePlace(shared, spot.at, spot.building, phone, spot.dz)
        : null,
    [shared, spot, phone],
  );
  useIslesPlace(controller, place);
  return place ? choose : null;
}

type IslesDeliveryData = {
  sources: WorldSourcesSnapshot;
  warehouse: TownWarehouse;
  harbour: IslesHarbour | null;
  lanes: readonly ShipyardLane[];
  /** GitHub is off or signed out (useIslesDelivery.ts). */
  closed: boolean;
};

/** The harbour opened in place in the World view (task 6.2). */
function useIslesShipyard(
  controller: IslesInPlaceController,
  delivery: IslesDeliveryData,
  open: (plot: string) => boolean,
  connect: () => void,
  phone: boolean,
  now: number,
) {
  const state = useShipyard();
  const piers = delivery.harbour?.piers.length ?? 0;
  const { lanes, warehouse } = delivery;
  const drawn = useMemo(() => lanes.slice(0, piers), [lanes, piers]);
  const rest = useMemo(() => lanes.slice(piers), [lanes, piers]);
  const chosen = useMemo(() => shipyardView(state, now), [state, now]);
  const shared = useShipyardInPlace({
    driver: controller,
    drawn,
    rest,
    chosen,
    catalog: state.catalog,
    now,
    warehouse,
    hold: ISLES_SHIPYARD_HOLD,
    connect,
    openWarehouse: () => open("warehouse"),
  });
  // With GitHub closed the quay stands empty and opens Integrations instead.
  const harbour = delivery.closed ? null : delivery.harbour;
  const place = useMemo(
    () =>
      harbour
        ? islesShipyardPlace(
            shared.place,
            harbour,
            shared.grown,
            shared.art,
            drawn.length,
            phone,
          )
        : null,
    [shared.place, harbour, shared.grown, shared.art, drawn.length, phone],
  );
  useIslesPlace(controller, place);
  return place !== null;
}

/**
 * The World view's places (world-view design D6, D7; tasks 6.1, 6.2): those
 * adopted open in place, the rest open what Town opens (the Library, the
 * Post office's Needs you, and Town's own observatory, which World shows
 * Town for; the Warehouse opens in place once GitHub has answered). Every
 * room opens on its floor of desks (useIslesOffices.tsx). Returns
 * the opener by plot key (false: nothing to open) and the controller.
 */
export function useIslesPlaces(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
  world: WorldObject,
  delivery: IslesDeliveryData,
  connect: () => void,
  /** The view's clock (IslesView's tick), read to the minute. */
  viewNow: number,
  /** The rooms as the view draws them: each opens on its floor of desks. */
  rooms?: IslesRooms,
) {
  const now = toMinute(viewNow);
  const controller = useIslesInPlaceController(stage);
  const phone = useMediaQuery(IN_PLACE_PHONE);
  const office = useIslesOffices(controller, layout, rooms);
  useIslesApartments(controller, layout, world, phone);
  const library = useIslesLibrary(controller, layout, phone);
  const post = useIslesPost(controller, layout, world, phone, now);
  const university = useIslesUniversity(controller, layout, world, phone);
  const observatory = useIslesObservatory(
    controller,
    layout,
    world,
    phone,
    now,
  );
  const warehouse = useIslesWarehouse(controller, layout, delivery, phone, now);
  const opener = useRef<(plot: string) => boolean>(() => false);
  const harbour = useIslesShipyard(
    controller,
    delivery,
    (plot) => opener.current(plot),
    connect,
    phone,
    now,
  );
  const open = useCallback(
    (plot: string) => {
      switch (plot) {
        case "shipyard":
          return harbour && controller.enter("shipyard", { from: "sign" });
        case "apartments":
          return controller.enter("apartments", { from: "building" });
        case "warehouse":
          if (!warehouse) return false;
          warehouse(null);
          return controller.enter("warehouse", { from: "building" });
        case "library":
          // In place once a host's shelves are known (useIslesCivic.tsx).
          return library && controller.enter("library", { from: "building" });
        case "post-office":
          return post && controller.enter("post-office", { from: "building" });
        case "university":
          return (
            university && controller.enter("university", { from: "building" })
          );
        case "observatory":
          return (
            observatory && controller.enter("observatory", { from: "building" })
          );
        default:
          return office(plot);
      }
    },
    [
      controller,
      warehouse,
      harbour,
      library,
      post,
      observatory,
      university,
      office,
    ],
  );
  opener.current = open;
  /** Whether pressing `plot` opens something now (the center's Buildings). */
  const opens = (plot: string) =>
    plot === "warehouse"
      ? Boolean(warehouse)
      : plot === "library"
        ? libraryAvailable(world)
        : plot === "shipyard"
          ? Boolean(harbour)
          : ["apartments", "post-office", "observatory"].includes(plot);
  /** Walks a project's pier, as pressing it in the harbour does. */
  const walk = (repo: string) =>
    harbour &&
    controller.enter("shipyard", { from: "building", level: 2, target: repo });
  return {
    controller,
    open,
    opens,
    walk,
  };
}
