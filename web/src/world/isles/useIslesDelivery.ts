import { useEffect, useMemo } from "react";
import { clock } from "../../clock";
import { useTownWarehouseSources } from "../places/warehouse/fixture";
import { townWarehouse, warehouseRepoColors } from "../places/warehouse/model";
import { shipyardProjectLanes } from "../shipyard/shipyardLanes";
import { useShipyard } from "../shipyard/shipyardStore";
import type { ArchipelagoLayout } from "../spatial/islands";
import { islesHarbour } from "./islesHarbour";
import type { IslesStageHandle } from "./islesStage";
import { islesYard } from "./islesYard";

/**
 * The World view's delivery (tasks 5.1, 5.2): the Warehouse yard from the
 * shared warehouse model and the harbour from the Shipyard's lanes, the
 * projections Town's yard and harbour read, handed to the stage. Returns
 * them, for the labels, the list tree and the cards.
 */
export function useIslesDelivery(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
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
  // GitHub off or signed out: no trucks and no piers (design D15).
  const harbour = useMemo(
    () =>
      warehouse.status === "off" || warehouse.status === "closed"
        ? null
        : islesHarbour(layout, lanes),
    [layout, lanes, warehouse.status],
  );
  useEffect(() => {
    stage?.setDelivery({ layout, yard, harbour });
  }, [stage, layout, yard, harbour]);
  return { sources, warehouse, yard, harbour, lanes };
}
