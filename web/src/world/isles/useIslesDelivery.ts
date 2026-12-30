import { useEffect, useMemo } from "react";
import { clock } from "../../clock";
import { useTownWarehouseSources } from "../places/warehouse/fixture";
import {
  townWarehouse,
  warehouseRepoColors,
  type TownWarehouse,
} from "../places/warehouse/model";
import { shipyardProjectLanes } from "../shipyard/shipyardLanes";
import { useShipyard } from "../shipyard/shipyardStore";
import type { ArchipelagoLayout } from "../spatial/islands";
import { islesHarbour } from "./islesHarbour";
import type { IslesScene } from "./islesModel";
import type { IslesStageHandle } from "./islesStage";
import { islesYard } from "./islesYard";
import { useIslesRobots } from "./useIslesRobots";

/**
 * The World view's delivery (tasks 5.1, 5.2): the Warehouse yard from the
 * shared warehouse model and the harbour from the Shipyard's lanes, the
 * projections Town's yard and harbour read, handed to the stage with the
 * robots beside them (useIslesRobots.ts). Returns them, for the labels, the
 * list tree and the cards. `scene` is where the ticks' handlers are; without
 * one only the checkers are drawn.
 */
export function useIslesDelivery(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
  scene: Pick<IslesScene, "agents" | "bridges"> | null = null,
) {
  const sources = useTownWarehouseSources();
  const warehouse = useMemo(() => townWarehouse(sources), [sources]);
  const yard = useMemo(
    () => islesYard(layout, warehouse, warehouseRepoColors(sources)),
    [layout, warehouse, sources],
  );
  const shipyard = useShipyard();
  const lanes = useMemo(
    () => shipyardProjectLanes(shipyard, clock.now()),
    [shipyard],
  );
  // GitHub off or signed out: no trucks and no piers (design D15); the
  // quay still stands, empty, its sign saying how to connect GitHub.
  const closed = islesGitHubClosed(warehouse);
  const harbour = useMemo(
    () => islesHarbour(layout, closed ? [] : lanes),
    [layout, lanes, closed],
  );
  const { robots, checkers, machines } = useIslesRobots(
    layout,
    warehouse,
    yard,
    scene,
  );
  useEffect(() => {
    stage?.setDelivery({ layout, yard, harbour, robots });
  }, [stage, layout, yard, harbour, robots]);
  return {
    sources,
    warehouse,
    yard,
    harbour,
    lanes,
    closed,
    checkers,
    machines,
  };
}

/** GitHub is off or signed out: the Warehouse and the quay are closed. */
const islesGitHubClosed = (warehouse: TownWarehouse) =>
  warehouse.status === "off" || warehouse.status === "closed";
